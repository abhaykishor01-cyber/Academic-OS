import secrets, sys, subprocess, logging, threading
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request, Response, UploadFile, Form
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field
from . import ai, files
from .db import *


@asynccontextmanager
async def lifespan(app):
    with db() as d:
        for stmt in (root / "database/001.sql").read_text().split(";"):
            if stmt.strip():
                d.run(stmt)
        tasks = d.all("select * from documents where status='Processing'")
    for task in tasks:
        files.pool.submit(files.process, task)
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=env("HOSTS", "localhost,127.0.0.1,testserver").split(","),
)


def check(ok, message="Invalid input", status=400):
    if not ok:
        raise HTTPException(status, message)


limits = defaultdict(deque)


def auth(request):
    with db() as d:
        return d.one(
            "select expiry from sessions where token=? and expiry>?",
            digest(request.cookies.get("sid", "").encode()),
            now(),
        )


@app.middleware("http")
async def guard(r: Request, next):
    p = r.url.path
    if p.startswith("/api/"):
        if r.method != "GET" and r.headers.get("x-os") != "1":
            return Response(status_code=403)
        if int(r.headers.get("content-length", 0)) > (
            32500000 if p == "/api/upload" else 1500000
        ):
            return Response(status_code=413)
        q = limits[
            r.client.host, p if p in ["/api/login", "/api/ask", "/api/math"] else "all"
        ]
        while q and q[0] < time.time() - 60:
            q.popleft()
        if len(q) >= (
            10 if p == "/api/login" else 20 if p in ["/api/ask", "/api/math"] else 450
        ):
            return Response(status_code=429)
        q.append(time.time())
        if p not in ("/api/login", "/api/status"):
            from starlette.concurrency import run_in_threadpool

            if not await run_in_threadpool(auth, r):
                return Response(status_code=401)
    response = await next(r)
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        }
    )
    return response


@app.get("/health")
def health():
    with db() as d:
        return d.one("select 1 as ok")


@app.get("/api/status")
def status(request: Request):
    with db() as d:
        return dict(
            first=not (cloud or d.one("select id from owner")),
            logged=bool(auth(request)),
            cloud=bool(cloud),
        )


class Login(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    name: str = "Student"
    email: str = ""
    setup: bool = False


mutex = threading.Lock()


@app.post("/api/login")
def login(b: Login, response: Response):
    with mutex, db() as d:
        owner = d.one("select * from owner")
        salt = owner.get("salt") or secrets.token_hex(16)
        secret = ""
        if cloud:
            check(
                b.email.lower() == env("OWNER_EMAIL").lower(),
                "Invalid credentials",
                401,
            )
            r = httpx.post(
                cloud + "/auth/v1/token?grant_type=password",
                headers={"apikey": env("SUPABASE_KEY")},
                json={"email": b.email, "password": b.password},
                timeout=20,
            )
            check(r.is_success, "Invalid credentials", 401)
        else:
            check(bool(owner) != b.setup, "Refresh the page to sign in.", 409)
            check(owner or len(b.password) >= 10, "Use 10 or more characters")
            secret = hashlib.scrypt(
                b.password.encode(),
                salt=salt.encode(),
                n=32768,
                r=8,
                p=2,
                maxmem=100000000,
            ).hex()
            check(
                not owner or secrets.compare_digest(secret, owner["secret"]),
                "Incorrect password",
                401,
            )
        if not owner:
            d.run(
                "insert into owner values(1,?,?,?)",
                salt,
                secret,
                json.dumps(
                    dict(
                        name=b.name.strip()[:60] or "Student",
                        semester="Semester 1",
                        depth="Detailed",
                    )
                ),
            )
        token = secrets.token_urlsafe(32)
        d.run("delete from sessions where expiry<=?", now())
        d.run(
            "insert into sessions values(?,?)",
            digest(token.encode()),
            now() + 604800000,
        )
        response.set_cookie(
            "sid",
            token,
            httponly=True,
            samesite="strict",
            secure=bool(cloud) or env("HTTPS") == "1",
            max_age=604800,
        )
    return True


@app.post("/api/logout")
def logout(request: Request, response: Response):
    with db() as d:
        d.run(
            "delete from sessions where token=?",
            digest(request.cookies["sid"].encode()),
        )
    response.delete_cookie("sid")


@app.get("/api/state")
def state():
    with db() as d:
        return dict(
            prefs=json.loads(d.one("select preferences from owner")["preferences"]),
            ai=ai.enabled,
            ocr=bool(files.shutil.which("tesseract")),
            semantic=ai.semantic,
            cloud=bool(cloud),
            courses=[
                dict(c, details=json.loads(c["details"]))
                for c in d.all("select * from courses order by updated desc")
            ],
            docs=d.all(
                """select d.*,(select count(*) from pages where doc=d.id) as done,(select count(*) from pages where doc=d.id and uncertain=1) as flagged from documents d order by updated desc"""
            ),
            entries=d.all(
                "select id,course,doc,n,mode,substr(question,1,160) as question,thread,created from entries order by created desc limit 500"
            ),
        )


@app.post("/api/preferences")
def prefs(b: dict):
    check(len(json.dumps(b)) < 300000)
    with db() as d:
        d.run("update owner set preferences=?", json.dumps(b))


class Course(BaseModel):
    id: str = Field(default="", pattern="^([0-9a-f]{32})?$")
    name: str = Field(min_length=1, max_length=140)
    details: dict[str, str]


@app.post("/api/course")
def course(b: Course):
    check(b.name.strip() and len(json.dumps(b.details)) < 150000)
    id = b.id or uid()
    with db() as d:
        d.run(
            "insert into courses values(?,?,?,?) on conflict(id) do update set name=excluded.name,details=excluded.details,updated=excluded.updated",
            id,
            b.name,
            json.dumps(b.details),
            now(),
        )
    return id


@app.post("/api/dropcourse/{id}")
def drop_course(id: str):
    with db() as d:
        check(
            d.run(
                "delete from courses where id=? and not exists(select 1 from documents where course=?) and not exists(select 1 from entries where course=?)",
                id,
                id,
                id,
            ).rowcount,
            "Only empty courses can be removed",
        )


@app.get("/api/text/{id}/{n}")
def original_text(id: str, n: int):
    with db() as d:
        doc = document(d, id)
    check(doc["ext"] in ("txt", "docx") and 1 <= n <= doc["total"])
    return files.open_file(storage(id), doc["ext"])[n - 1]


@app.post("/api/upload")
def upload(
    file: UploadFile,
    course: str = Form(),
    kind: str = Form(),
    unit: str = Form(""),
    professor: str = Form(""),
):
    content = file.file.read(32000001)
    check(0 < len(content) <= 32000000, "Choose a nonempty file up to 32 MB")
    ext = file.filename.split(".")[-1].lower()
    try:
        with files.lock:
            total = len(files.open_file(content, ext))
    except Exception:
        raise HTTPException(
            400,
            "Unreadable or unsupported file. Use an unlocked PDF, PNG, JPEG, DOCX or UTF-8 TXT.",
        )
    id = uid()
    with mutex, db() as d:
        check(d.one("select id from courses where id=?", course), "Select a course")
        check(
            not d.one(
                "select id from documents where course=? and digest=?",
                course,
                digest(content),
            ),
            "Already in this course",
            409,
        )
        d.run(
            "insert into documents values(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            id,
            course,
            file.filename[:200],
            kind,
            unit,
            professor,
            digest(content),
            ext,
            "Processing",
            total,
            "",
            now(),
            now(),
        )
        d.run("insert into jobs values(?,?,?,?)", uid(), id, "Processing", now())
        task = d.one("select * from documents where id=?", id)
        storage(id, "POST", content)
    files.pool.submit(files.process, task)
    return id


def document(d, id):
    doc = d.one("select * from documents where id=?", id)
    check(doc, "Document missing", 404)
    return doc


@app.post("/api/doc/{id}/{op}")
def action(id: str, op: str):
    with db() as d:
        doc = document(d, id)
        if op == "delete":
            d.run(
                "delete from entries where thread in (select thread from entries where doc=? or id in (select entry from sources where doc=?))",
                id,
                id,
            )
            d.run("delete from documents where id=?", id)
            storage(id, "DELETE")
        elif op == "cancel":
            d.run(
                "update documents set status='Paused' where id=? and status='Processing'",
                id,
            )
            d.run(
                "update jobs set status='Paused' where doc=? and status='Processing'",
                id,
            )
        else:
            check(op == "retry" and doc["status"] in ["Failed", "Paused"])
            d.run("update documents set status='Processing',error='' where id=?", id)
            d.run("insert into jobs values(?,?,?,?)", uid(), id, "Processing", now())
    if op == "retry":
        files.pool.submit(files.process, doc)


@app.get("/api/doc/{id}")
def outline(id: str):
    with db() as d:
        d.run("update documents set updated=? where id=?", now(), id)
        return d.all(
            """select n,outline,mapping,stage,uncertain,exists(select 1 from entries where entries.doc=pages.doc and entries.n=pages.n and mode='Explain') as explained from pages where doc=? order by n""",
            id,
        )


@app.get("/api/original/{id}")
def original(id: str):
    with db() as d:
        document(d, id)
    return Response(
        storage(id),
        media_type="application/octet-stream",
        headers={"Content-Disposition": "attachment"},
    )


@app.get("/api/image/{id}/{n}")
def image(id: str, n: int):
    with db() as d:
        doc = document(d, id)
    check(1 <= n <= doc["total"] and doc["ext"] not in ["txt", "docx"])
    return Response(files.image(doc, n), media_type="image/png")


@app.get("/api/page/{id}/{n}")
def page(id: str, n: int):
    with db() as d:
        p = d.one("select * from pages where doc=? and n=?", id, n)
        check(p, "Page not yet processed", 404)
        return p


class Page(BaseModel):
    body: str
    mapping: str = ""
    annotation: str
    stage: str
    outline: str
    uncertain: int


@app.post("/api/page/{id}/{n}")
def edit(id: str, n: int, b: Page):
    with db() as d:
        d.run(
            "update pages set body=?,mapping=?,annotation=?,stage=?,outline=?,uncertain=? where doc=? and n=?",
            b.body,
            b.mapping,
            b.annotation,
            b.stage,
            b.outline,
            b.uncertain,
            id,
            n,
        )
        if url:
            d.run("delete from embeddings where doc=? and n=?", id, n)
    files.pool.submit(ai.index, id, n, b.body)


class Ask(BaseModel):
    course: str
    mode: str
    question: str = Field(min_length=1, max_length=30000)
    doc: str | None = None
    n: int = 1
    thread: str = ""
    options: str = ""
    note: str = ""


@app.post("/api/ask")
def ask(b: Ask):
    if b.mode == "Vision":
        check(b.doc, "Choose a PDF page or image for vision.")
    if not ai.enabled and b.mode != "Notebook":
        raise HTTPException(503, "Configure Claude in .env and restart.")
    id = uid()
    thread = b.thread or id
    with db() as d:
        c = d.one("select * from courses where id=?", b.course)
        check(c, "Select a course")
        if b.doc:
            doc = document(d, b.doc)
            check(doc["course"] == b.course and 1 <= b.n <= doc["total"])
        check(b.mode in ai.prompts or b.mode == "Notebook")
        refs = (
            []
            if b.mode == "Notebook"
            else ai.retrieve(d, b.course, b.doc, b.n, b.question)
        )
        history = d.all(
            "select question,answer from entries where thread=? and course=? order by created desc limit 6",
            thread,
            b.course,
        )
        for h in history:
            h["answer"] = h["answer"][-4500:]
            h["question"] = h["question"][:2000]
    if b.mode == "Notebook":
        check(b.note.strip(), "Write a note first")
        answer, meta = b.note, {}
    else:
        pic = None
        if b.mode == "Vision":
            check(doc["ext"] not in ("txt", "docx"), "Vision needs a PDF or image")
        if b.doc and doc["ext"] not in ["txt", "docx"]:
            pic = files.image(doc, b.n)
        payload = dict(
            course=c["name"],
            profile=json.loads(c["details"]),
            preferences=b.options,
            history=history[::-1],
            sources={f"S{i+1}": p for i, p in enumerate(refs)},
            question=b.question,
        )
        answer, meta = ai.call(b.mode, payload, pic)
    if b.mode != "Notebook":
        invalid = [
            k
            for k in ai.re.findall(r"\[S(\d+)\]", answer)
            if not 1 <= int(k) <= len(refs)
        ]
        if invalid:
            answer = (
                "**Review required. Some citation numbers do not match the supplied sources.**\n\n"
                + answer
            )
    meta.update(
        options=b.options,
        sources=[dict(doc=p["doc"], n=p["n"], name=p["name"]) for p in refs],
    )
    with db() as d:
        d.run(
            "insert into entries values(?,?,?,?,?,?,?,?,?,?)",
            id,
            b.course,
            b.doc,
            b.n,
            b.mode,
            b.question,
            answer,
            thread,
            json.dumps(meta),
            now(),
        )
        for p in refs:
            d.run(
                "insert into sources values(?,?,?) on conflict do nothing",
                id,
                p["doc"],
                p["n"],
            )
        d.run("update courses set updated=? where id=?", now(), b.course)
    return id


@app.get("/api/entry/{id}")
def entry(id: str):
    with db() as d:
        return d.all(
            "select * from entries where thread=(select thread from entries where id=?) order by created",
            id,
        )


@app.post("/api/remove/{id}")
def remove(id: str):
    with db() as d:
        d.run("delete from entries where id=?", id)


@app.get("/api/search")
def search(q: str = "", course: str = ""):
    term = "%" + q.lower() + "%"
    with db() as d:
        return dict(
            pages=d.all(
                """select doc,n,outline,body,annotation from pages join documents on id=doc where (course=? or ?='') and lower(body||' '||outline||' '||annotation) like ? limit 100""",
                course,
                course,
                term,
            ),
            entries=d.all(
                """select id,course,question,mode,created from entries where (course=? or ?='') and lower(question||' '||answer) like ? order by created desc limit 100""",
                course,
                course,
                term,
            ),
        )


from .calculator import calculate

app.post("/api/math")(calculate)
app.mount("/", StaticFiles(directory=root / "public", html=True))
