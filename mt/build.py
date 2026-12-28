"""Builds static/index.html from src/. Run: python build.py   (--watch rebuilds on every save)"""
import re, sys, time
from pathlib import Path
ROOT = Path(__file__).parent
SRC, OUT = ROOT / "src", ROOT / "static" / "index.html"
read = lambda p: p.read_text(encoding="utf-8")

def build():
    html = re.sub(r"/\*@include ([\w./-]+)\*/", lambda m: read(SRC / m[1]), read(SRC / "index.html"))
    OUT.write_text(html, encoding="utf-8", newline="\n")
    print("Built", OUT.name)

build()
if "--watch" in sys.argv:
    stamp = lambda: max(p.stat().st_mtime for p in SRC.rglob("*") if p.is_file())
    last = stamp()
    while True:
        time.sleep(1)
        if stamp() != last:
            last = stamp()
            try: build()
            except OSError as e: print("Build failed:", e)
