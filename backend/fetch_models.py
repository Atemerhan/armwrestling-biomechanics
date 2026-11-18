"""Download official versioned assets into the optional local model directory."""
import argparse
import os
from pathlib import Path
import tempfile
from urllib.request import urlopen
from shutil import copyfileobj
from zipfile import ZipFile

from .media import sha256

BASE = "https://storage.googleapis.com/mediapipe-models/"
URLS = {"pose_landmarker_lite": BASE+"pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
        "hand_landmarker": BASE+"hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--directory", type=Path, default=Path(__file__).parent/"models")
    args = ap.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    for name, url in URLS.items():
        path = args.directory/(name+".task")
        with tempfile.NamedTemporaryFile(dir=args.directory, delete=False) as tmp:
            tmpname = tmp.name
        try:
            with urlopen(url, timeout=90) as response, open(tmpname,"wb") as stream:
                copyfileobj(response, stream)
            with ZipFile(tmpname) as bundle:
                if bundle.testzip() or not any(f.endswith(".tflite") for f in bundle.namelist()):
                    raise ValueError("Invalid model archive")
            os.replace(tmpname, path)
            print(f"{name}  {sha256(path)}  {url}")
        finally:
            Path(tmpname).unlink(missing_ok=True)


if __name__ == "__main__":
    main()
