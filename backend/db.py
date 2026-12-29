import os, sqlite3, time, uuid, json, hashlib, httpx
from contextlib import contextmanager, closing
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()
env = os.getenv
root = Path(__file__).resolve().parents[1]
data = Path(env("DATA_DIR", root / "data"))
data.mkdir(exist_ok=True, parents=True)
url = env("DATABASE_URL")
cloud = env("SUPABASE_URL", "").rstrip("/")
if url or cloud:
    assert (
        url and cloud and env("OWNER_EMAIL") and env("SUPABASE_KEY")
    ), "Complete cloud configuration required"
    import psycopg
    from psycopg.rows import dict_row


def uid() -> str:
    return uuid.uuid4().hex


def now() -> int:
    return int(time.time() * 1000)


def digest(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


class DB:
    def __init__(self, c):
        self.c = c

    def run(self, q: str, *args):
        return self.c.execute(q.replace("?", "%s") if url else q, args)

    def all(self, q: str, *args) -> list:
        return [dict(r) for r in self.run(q, *args).fetchall()]

    def one(self, q: str, *args) -> dict:
        return next(iter(self.all(q, *args)), {})


@contextmanager
def db():
    with closing(
        psycopg.connect(url, row_factory=dict_row, prepare_threshold=None)
        if url
        else sqlite3.connect(data / "os.db", timeout=15)
    ) as c:
        if not url:
            c.row_factory = sqlite3.Row
            c.execute("PRAGMA foreign_keys=ON")
        with c:
            yield DB(c)


def storage(key: str, op="GET", content=None):
    if cloud:
        secret = env("SUPABASE_KEY")
        r = httpx.request(
            op,
            cloud + "/storage/v1/object/academic/" + key,
            headers={
                "apikey": secret,
                "Authorization": "Bearer " + secret,
                "Content-Type": "application/octet-stream",
            },
            content=content,
            timeout=90,
        )
        r.raise_for_status()
        return r.content
    path = data / key
    if op == "GET":
        return path.read_bytes()
    if op == "DELETE":
        return path.unlink(missing_ok=True)
    path.write_bytes(content)
