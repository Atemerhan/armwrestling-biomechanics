"""Assemble the static client, preserving its relative module and asset URLs."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
DIST.mkdir(exist_ok=True)
for group in ("frontend", "anatomy", "datasets"):
    for src in (ROOT / group).rglob("*"):
        if src.is_file() and src.suffix.lower() in {".html", ".js", ".mjs", ".css", ".json", ".mp4", ".jpg", ".webp", ".bin", ".wasm", ".task", ".svg", ".txt"} and not any(s in {"tests","__pycache__"} for s in src.parts):
            dst = DIST / src.relative_to(ROOT)
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src,dst)
shutil.copyfile(ROOT / "index.html",DIST / "index.html")
print(f"Built {DIST}")
