import os, tempfile, unittest, time, io
from pathlib import Path
from unittest.mock import patch

tmp = tempfile.TemporaryDirectory()
os.environ.update(
    DATA_DIR=tmp.name,
    DATABASE_URL="",
    SUPABASE_URL="",
    HOSTS="testserver",
    ANTHROPIC_API_KEY="",
    HTTPS="0",
)
from fastapi.testclient import TestClient
from backend.main import app, ai
from backend.files import open_file
import pymupdf as pdf
from docx import Document
from PIL import Image, ImageDraw, ImageFont


class Local(unittest.TestCase):
    def test_workspace(self):
        with TestClient(app, headers={"x-os": "1"}) as c:
            self.assertEqual(c.get("/api/state").status_code, 401)

            def post(path, **kw):
                r = c.post("/api/" + path, json=kw)
                self.assertEqual(r.status_code, 200, r.text)
                return r.json()

            def get(path):
                r = c.get("/api/" + path)
                self.assertEqual(r.status_code, 200, r.text)
                return r.json()

            password = "temporary test only"
            post("login", password=password, setup=True)
            course = post("course", name="Heat Transfer", details={"semester": "1"})
            post("course", id=course, name="Heat Transfer II", details={})
            pdfdoc = pdf.open()
            for i in range(2):
                p = pdfdoc.new_page()
                p.insert_text(
                    (72, 72), "CONVECTION\nNewton cooling law and heat flux\nQ = h A dT"
                )
                p.draw_rect([70, 120, 150, 180])
            raw = pdfdoc.tobytes()

            def upload(name, data, status=200):
                r = c.post(
                    "/api/upload",
                    files={"file": (name, data)},
                    data={"course": course, "kind": "Lecture notes"},
                )
                self.assertEqual(r.status_code, status, r.text)
                if status != 200:
                    return
                for i in range(150):
                    d = next(x for x in get("state")["docs"] if x["id"] == r.json())
                    if d["status"] != "Processing":
                        break
                    time.sleep(0.1)
                self.assertEqual(d["status"], "Ready")
                return r.json()

            doc = upload("lecture.pdf", raw)
            upload("duplicate.pdf", raw, 409)
            upload("broken.pdf", b"not PDF", 400)
            self.assertEqual(len(get("doc/" + doc)), 2)
            self.assertEqual(c.get("/api/original/" + doc).content, raw)
            self.assertTrue(
                c.get("/api/image/" + doc + "/1").content.startswith(b"\x89PNG")
            )
            page = "page/" + doc + "/1"
            post(
                page,
                **dict(
                    get(page),
                    mapping="Unit 2",
                    annotation="test annotation",
                    stage="Studied",
                )
            )
            self.assertEqual(get(page)["stage"], "Studied")
            self.assertEqual(len(get("search?q=convection")["pages"]), 2)
            self.assertEqual(get("search?q=annotation")["pages"][0]["doc"], doc)
            args = dict(
                course=course, doc=doc, question="Explain convection", mode="Explain"
            )
            self.assertEqual(c.post("/api/ask", json=args).status_code, 503)
            with patch.object(ai, "enabled", True), patch.object(
                ai, "call", return_value=("test fixture", {})
            ) as spy:
                lesson = post("ask", **args)
                self.assertEqual(spy.call_args.args[1]["sources"]["S1"]["doc"], doc)
            entry = post(
                "ask",
                mode="Notebook",
                course=course,
                question="Observation",
                note="Saved!",
            )
            post("logout")
            self.assertEqual(c.get("/api/original/" + doc).status_code, 401)
            self.assertEqual(
                c.post("/api/login", json={"password": "bad"}).status_code, 401
            )
            post("login", password=password)
            self.assertEqual(get("entry/" + entry)[0]["answer"], "Saved!")
            post("doc/" + doc + "/delete")
            self.assertFalse(get("entry/" + lesson))
            self.assertFalse(Path(tmp.name, doc).exists())
            b = io.BytesIO()
            word = Document()
            word.add_paragraph("Mechanics")
            word.save(b)
            upload("text.docx", b.getvalue())
            text = upload("text.txt", b"Matrix notes")
            self.assertEqual(get("text/" + text + "/1"), "Matrix notes")
            im = Image.new("RGB", (850, 190), "white")
            ImageDraw.Draw(im).text(
                (30, 30),
                "MATH TEST 12345",
                fill="black",
                font=ImageFont.load_default(size=55),
            )
            b = io.BytesIO()
            im.save(b, "PNG")
            image = upload("scan.png", b.getvalue())
            self.assertEqual(get("page/" + image + "/1")["uncertain"], 1)
            scanned = pdf.open()
            p = scanned.new_page(width=850, height=190)
            p.insert_image(p.rect, stream=b.getvalue())
            scan = upload("scan.pdf", scanned.tobytes())
            if get("state")["ocr"]:
                self.assertTrue(get("page/" + scan + "/1")["body"].strip())
            for mode, q, expected in [
                ("Solve", "x^2=4", "-2"),
                ("Differentiate", "x^3", "3 x"),
                ("Integrate", "2*x", "+ C"),
                ("Determinant", "[[1,2],[3,4]]", "-2"),
                ("Convert", "5 km to m", "5000"),
                ("Simplify", "x+x", "2 x"),
            ]:
                self.assertIn(expected, post("math", mode=mode, q=q))
            self.assertEqual(len(post("math", mode="Plot", q="sin(x)")), 201)
            self.assertEqual(
                c.post(
                    "/api/math", json={"mode": "Simplify", "q": "unknown(x)"}
                ).status_code,
                400,
            )

    def test_claude_tool_contract(self):
        fixture = [
            {
                "content": [
                    dict(
                        type="tool_use",
                        id="call1",
                        name="calculator",
                        input={"mode": "Differentiate", "q": "x^3"},
                    )
                ]
            },
            {"content": [dict(type="text", text="test fixture")]},
        ]
        with patch.object(ai, "enabled", True), patch.object(
            ai, "request_claude", side_effect=fixture
        ):
            _, meta = ai.call("Complete solution", {"question": "test"})
            self.assertIn("3 x", meta["checks"][0]["result"])
