"""Download pinned MediaPipe artifacts; no package installation or upload."""
import hashlib
import io
import json
from pathlib import Path
import tarfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1] / "frontend/vendor/mediapipe"
NPM = "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.14.tgz"
GOOGLE = "https://storage.googleapis.com/mediapipe-models/"
ARTIFACTS = [
    ("models/pose_landmarker_lite.task", GOOGLE + "pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
     "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"),
    ("models/hand_landmarker.task", GOOGLE + "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
     "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"),
]


def fetch(url, digest):
    with urlopen(url, timeout=120) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected SHA256: {url}")
    return data


def save(name, data):
    path = ROOT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".partial")
    temp.write_bytes(data)
    temp.replace(path)


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    (ROOT / "runtime.json").unlink(missing_ok=True)
    runtime = fetch(NPM, "3122ba7a70d414ffbb3a1bd194c370594a1bf1c90e467c375a5b8bd25be2c004")
    files = ["vision_bundle.mjs", "wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm",
             "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm"]
    with tarfile.open(fileobj=io.BytesIO(runtime), mode="r:gz") as tar:
        for name in files:
            save(name, tar.extractfile("package/" + name).read())
    for name, url, sha in ARTIFACTS:
        save(name, fetch(url, sha))
    save("runtime.json", json.dumps({"version": "0.10.14"}).encode())
    print(f"Prepared MediaPipe 0.10.14 in {ROOT}")
