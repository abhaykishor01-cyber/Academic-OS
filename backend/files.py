import io, zipfile, subprocess, shutil, threading, logging
from concurrent.futures import ThreadPoolExecutor
import pymupdf as pdf
from PIL import Image, ImageOps
from docx import Document
from . import ai
from .db import *

pool = ThreadPoolExecutor(1)
lock = threading.Lock()


def open_file(content: bytes, ext: str):
    if ext == "pdf":
        obj = pdf.open(stream=content, filetype="pdf")
        if not obj.is_pdf or obj.needs_pass or not 0 < len(obj) <= 1500:
            raise ValueError()
        return obj
    if ext in ("png", "jpg", "jpeg"):
        im = Image.open(io.BytesIO(content))
        if im.format not in ("JPEG", "PNG") or im.width * im.height > 40000000:
            raise ValueError()
        im.load()
        return [ImageOps.exif_transpose(im).convert("RGB")]
    if ext == "docx":
        if (
            sum(x.file_size for x in zipfile.ZipFile(io.BytesIO(content)).infolist())
            > 60000000
        ):
            raise ValueError()
        obj = Document(io.BytesIO(content))
        text = "\n".join(
            [p.text for p in obj.paragraphs]
            + [
                " | ".join(c.text for c in row.cells)
                for t in obj.tables
                for row in t.rows
            ]
        )
    elif ext == "txt":
        text = content.decode("utf-8-sig")
    else:
        raise ValueError()
    if not text.strip() or len(text) > 4000000 or "\x00" in text:
        raise ValueError()
    return [text[k : k + 4000] for k in range(0, len(text), 4000)]


def render(page):
    if isinstance(page, pdf.Page):
        size = max(page.rect.width, page.rect.height)
        return page.get_pixmap(matrix=pdf.Matrix(1700 / size, 1700 / size)).tobytes(
            "png"
        )
    page.thumbnail((1700, 1700))
    b = io.BytesIO()
    page.save(b, "PNG")
    return b.getvalue()


def image(doc, n):
    with lock:
        return render(open_file(storage(doc["id"]), doc["ext"])[n - 1])


def extract(page):
    if isinstance(page, str):
        return page, 0
    if isinstance(page, pdf.Page):
        text = page.get_text()
        if len(text.strip()) > 30:
            return text, int(
                bool(page.get_images() or page.get_drawings() or "�" in text)
            )
    picture = render(page)
    if enabled_vision():
        return ai.call("Vision", {"task": "Read this page"}, picture)[0], 1
    if shutil.which("tesseract"):
        r = subprocess.run(
            ["tesseract", "stdin", "stdout"],
            input=picture,
            capture_output=True,
            timeout=60,
            check=True,
        )
        return r.stdout.decode(errors="replace"), 1
    return "", 1


def enabled_vision():
    return ai.enabled and env("AUTO_VISION") == "1"


def process(doc):
    id = doc["id"]
    try:
        with lock:
            pages = open_file(storage(id), doc["ext"])
        for n in range(1, doc["total"] + 1):
            with db() as d:
                if not d.one(
                    "select id from documents where id=? and status='Processing'", id
                ):
                    return
                if d.one("select n from pages where doc=? and n=?", id, n):
                    continue
            with lock:
                body, flag = extract(pages[n - 1])
            lines = [s.strip() for s in body.splitlines() if s.strip()]
            titles = [
                s
                for s in lines
                if len(s) < 100
                and (
                    s.isupper()
                    or s.startswith(("#", "Unit ", "Chapter "))
                    or s[:1].isdigit()
                    and ". " in s[:6]
                )
            ]
            outline = "\n".join(titles[:20]) or (lines or ["Page " + str(n)])[0][:90]
            with db() as d:
                d.run(
                    "insert into pages(doc,n,body,outline,uncertain,annotation,stage) values(?,?,?,?,?,?,?) on conflict do nothing",
                    id,
                    n,
                    body,
                    outline,
                    flag,
                    "",
                    "Extracted",
                )
            ai.index(id, n, body)
        result, error = "Ready", ""
    except Exception as e:
        logging.warning("Extraction stopped: %s", type(e).__name__)
        result, error = "Failed", "Check the source, OCR or vision settings and retry."
    with db() as d:
        d.run(
            "update documents set status=?,error=? where id=? and status='Processing'",
            result,
            error,
            id,
        )
        d.run(
            "update jobs set status=? where doc=? and status='Processing'", result, id
        )
