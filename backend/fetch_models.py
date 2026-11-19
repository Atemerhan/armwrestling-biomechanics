"""Download versioned weights into the optional local model directory."""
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


RTMO_URL = ("https://huggingface.co/pesi/rtmo/resolve/"
            "a9584a88d3398a76118f5c2e940e545d986e8088/rtmo-s.onnx")
RTMO_HASH = "b8230d778ed547499b29a292d918bc2ee7164c2298934e48de43a2d879b79d21"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--directory", type=Path, default=Path(__file__).parent/"models")
    ap.add_argument("--lite", action="store_true", help="Download the smaller MediaPipe pose weights")
    args = ap.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    models = {"hand_landmarker.task": URLS["hand_landmarker"]}
    if args.lite:
        models["pose_landmarker_lite.task"] = URLS["pose_landmarker_lite"]
    else:
        models["rtmo-s.onnx"] = RTMO_URL
    for name, url in models.items():
        path = args.directory / name
        if name == "rtmo-s.onnx" and path.is_file() and sha256(path) == RTMO_HASH:
            continue
        with tempfile.NamedTemporaryFile(dir=args.directory, delete=False) as tmp:
            tmpname = tmp.name
        try:
            with urlopen(url, timeout=90) as response, open(tmpname,"wb") as stream:
                copyfileobj(response, stream)
            if name == "rtmo-s.onnx":
                if sha256(tmpname) != RTMO_HASH:
                    raise ValueError("RTMO-S checksum mismatch")
            else:
                with ZipFile(tmpname) as bundle:
                    if bundle.testzip() or not any(f.endswith(".tflite") for f in bundle.namelist()):
                        raise ValueError("Invalid model archive")
            os.replace(tmpname, path)
            print(f"{name}  {sha256(path)}  {url}")
        finally:
            Path(tmpname).unlink(missing_ok=True)


if __name__ == "__main__":
    main()
