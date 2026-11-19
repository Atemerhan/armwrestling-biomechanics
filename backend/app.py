"""Single-process local FastAPI service. Persistent state lives outside the checkout."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from threading import Lock
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException, UploadFile, File, Query
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .pipeline import analyze, summarize
from .tracking import norm_seeds, track

ROOT = Path(os.getenv("ARMSTUDIO_DATA", Path.home()/".armstudio"/"jobs"))
POOL = ThreadPoolExecutor(max_workers=1, thread_name_prefix="video-analysis")
MUTEX = Lock()
FORMATS = {".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm"}


def write_json(path, obj):
    tmp = path.with_suffix("." + uuid4().hex + ".tmp")
    try:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")))
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def read(path):
    return json.loads(path.read_text())


def state(folder, status, **info):
    record = {"id": folder.name, "status": status, **info}
    write_json(folder/"status.json", record)
    return record


@asynccontextmanager
async def lifespan(app):
    ROOT.mkdir(parents=True, exist_ok=True)
    for status in ROOT.glob("*/status.json"):
        current = read(status)
        if current["status"] in ("processing", "queued"):
            fallback = "partial" if (status.parent/"analysis.json").exists() else "failed"
            state(status.parent, fallback, error="上次任务中断，请重新分析或重新提交校正")
    yield


app = FastAPI(title="Armwrestling Biomechanics Analysis Platform", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


def folder_for(job_id):
    try:
        ident = str(UUID(job_id))
    except ValueError:
        raise HTTPException(404, "无此项目")
    folder = ROOT / ident
    if not (folder/"status.json").is_file():
        raise HTTPException(404, "无此项目")
    return folder


def video_path(folder):
    return folder / ("source" + read(folder/"input.json")["extension"])


def run(folder, seeds=None):
    def progress(done, total):
        if done in (0, total) or done % 15 == 0:
            state(folder, "processing", done=done, total=total)
    try:
        # Each propagation starts with the original automatic result. Retrying or removing
        # a seed must restore all model landmarks and hand geometry it previously replaced.
        base = folder / "automatic.json"
        if seeds is None or not base.exists():
            result = analyze(video_path(folder), read(folder/"input.json")["hand"], progress)
            write_json(base, result)
        else:
            result = read(base)
        if seeds:
            result["seeds"] = seeds
            summarize(track(video_path(folder), result, seeds, progress))
        result["metadata"]["filename"] = read(folder/"input.json")["name"]
        write_json(folder/"analysis.json", result)
        q = result["quality"]
        status = "ready" if result["model"] and q.get("completeDualArmFrames", q["twoAthleteFrames"]) else "partial"
        state(folder, status, done=q["frameCount"], total=q["frameCount"], warnings=result["warnings"],
              metadata={k:v for k,v in result["metadata"].items() if k != "pts"})
    except Exception as exc:
        # An unsuccessful correction does not invalidate the last completed analysis.
        fallback = "partial" if (folder/"analysis.json").is_file() else "failed"
        state(folder, fallback, error=str(exc))


@app.post("/api/jobs", status_code=202)
async def create_job(file: UploadFile = File(...), hand: str = Query("right", pattern="^(left|right)$")):
    name = (file.filename or "").replace("\\", "/").rsplit("/",1)[-1]
    ext = Path(name).suffix.lower()
    if ext not in FORMATS:
        raise HTTPException(415, "支持 MP4、MOV、WebM")
    folder = ROOT / str(uuid4())
    folder.mkdir(parents=True)
    try:
        with (folder/("source"+ext)).open("wb") as out:
            while chunk := await file.read(1024*1024):
                out.write(chunk)
        write_json(folder/"input.json", dict(extension=ext, name=name, hand=hand))
        record = state(folder, "queued", done=0, total=None)
        POOL.submit(run, folder)
        return record
    except Exception:
        import shutil
        shutil.rmtree(folder, ignore_errors=True)
        raise
    finally:
        await file.close()


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    return read(folder_for(job_id)/"status.json")


@app.get("/api/jobs/{job_id}/video")
def job_video(job_id: str):
    path = video_path(folder_for(job_id))
    return FileResponse(path, media_type=FORMATS[path.suffix])


@app.get("/api/jobs/{job_id}/analysis")
def job_analysis(job_id: str):
    path = folder_for(job_id) / "analysis.json"
    if not path.exists():
        raise HTTPException(409, "分析尚未完成")
    return FileResponse(path, media_type="application/json")


class Seed(BaseModel):
    frame: int
    athletes: dict


def queue_tracking(job_id, submitted, append):
    folder = folder_for(job_id)
    with MUTEX:
        current = read(folder/"status.json")
        if current["status"] not in ("ready", "partial") or not (folder/"analysis.json").is_file():
            raise HTTPException(409, "请等待当前分析结束")
        result = read(folder/"analysis.json")
        seeds = result.get("seeds", []) + submitted if append else submitted
        try:
            if seeds:
                norm_seeds(seeds, len(result["frames"]))
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError) as exc:
            raise HTTPException(422, str(exc))
        record = state(folder, "queued", done=0, total=None)
        POOL.submit(run, folder, seeds)
        return record


@app.post("/api/jobs/{job_id}/track", status_code=202)
def job_track(job_id: str, seed: Seed):
    return queue_tracking(job_id, [seed.model_dump()], append=True)


@app.post("/api/jobs/{job_id}/seeds", status_code=202)
def replace_seeds(job_id: str, seeds: list[Seed]):
    return queue_tracking(job_id, [seed.model_dump() for seed in seeds], append=False)


@app.get("/api/health")
def health():
    return {"status": "ok", "schema": 1}
