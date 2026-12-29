"""Local launcher for Academic OS."""

from pathlib import Path
import os, sys, subprocess, webbrowser, venv, threading

base = Path(__file__).resolve().parent
os.chdir(base)
if sys.version_info < (3, 11):
    sys.exit("Please install Python 3.12 and reopen the launcher.")
folder = base / ".venv"
python = folder / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
marker = folder / "installed.txt"
deps = Path("requirements.txt").read_text()
if not python.exists() or not marker.exists() or marker.read_text() != deps:
    print(
        "Installing Academic OS dependencies. First setup requires internet.",
        flush=True,
    )
    venv.create(folder, with_pip=True)
    subprocess.check_call(
        [str(python), "-m", "pip", "install", "-r", "requirements.txt"]
    )
    marker.write_text(deps)
print("Open http://127.0.0.1:8000 · Press Ctrl+C to stop.", flush=True)
threading.Timer(2, lambda: webbrowser.open("http://127.0.0.1:8000")).start()
try:
    subprocess.run(
        [
            str(python),
            "-m",
            "uvicorn",
            "backend.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
            "--no-access-log",
        ],
        check=True,
    )
except KeyboardInterrupt:
    pass
