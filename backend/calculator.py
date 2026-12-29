from pydantic import BaseModel, Field
from fastapi import HTTPException
import sys, subprocess
from .db import root, json


class Math(BaseModel):
    mode: str
    q: str = Field(max_length=320)
    v: str = "x"


def calculate(b: Math):
    try:
        out = subprocess.run(
            [sys.executable, str(root / "backend/math_worker.py")],
            input=json.dumps([b.mode, b.q, b.v]),
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        return json.loads(out.stdout)
    except Exception:
        raise HTTPException(
            400,
            "Check syntax, units, variable or complexity. Use * for multiplication.",
        )
