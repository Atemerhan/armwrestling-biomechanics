"""Display-oriented decoding and presentation times, never frame-number / nominal FPS."""
from contextlib import contextmanager
from fractions import Fraction
import hashlib
import json
import math
from pathlib import Path
import subprocess

import numpy as np


def sha256(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _demux(path):
    ext = Path(path).suffix.lower()
    if ext in (".mp4", ".mov"):
        return "mov"
    if ext == ".webm":
        return "matroska"
    raise ValueError("不支持的视频容器")


def probe(path):
    command = [
        "ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe", "-f", _demux(path), "-select_streams", "v:0", "-show_entries",
        "format=duration,start_time:stream=width,height,avg_frame_rate,start_time,sample_aspect_ratio:stream_side_data=rotation:"
        "frame=best_effort_timestamp_time,pkt_duration_time,duration_time",
        "-of", "json", str(path),
    ]
    data = json.loads(subprocess.check_output(command))
    if not data.get("streams") or not data.get("frames"):
        raise ValueError("未找到带显示时间戳的视频帧")
    stream, frames = data["streams"][0], data["frames"]
    stamps = [float(f["best_effort_timestamp_time"]) for f in frames]
    if not all(math.isfinite(t) for t in stamps) or any(b <= a for a, b in zip(stamps, stamps[1:])):
        raise ValueError("缺失或重复的显示时间戳，无法逐帧配准")
    # The media timeline starts at the earliest stream; a video track may start after audio.
    start = float(data.get("format", {}).get("start_time", stamps[0]))
    pts = [round(t - start, 8) for t in stamps]
    last_dt = frames[-1].get("duration_time", frames[-1].get("pkt_duration_time"))
    if not last_dt and len(pts) >= 2:
        last_dt = pts[-1] - pts[-2]
    video_end = pts[-1] + float(last_dt or 0)
    duration = max(video_end, float(data.get("format", {}).get("duration", 0)))
    width, height = stream["width"], stream["height"]
    rotation = next((s["rotation"] for s in stream.get("side_data_list", []) if "rotation" in s), 0)
    if int(rotation) % 90:
        raise ValueError("目前仅支持直角旋转元数据")
    if int(rotation) % 180:
        width, height = height, width
    sar = stream.get("sample_aspect_ratio", "1:1")
    if sar not in ("1:1", "N/A", "0:1"):
        raise ValueError("当前仅支持方形像素视频，请先转码为 SAR=1")
    deltas = np.diff(pts)
    fps = None
    if len(deltas):
        fps = round((len(pts) - 1) / (pts[-1] - pts[0]), 6)
    elif stream["avg_frame_rate"] not in ("0/0", "0/1"):
        fps = float(Fraction(stream["avg_frame_rate"]))
    return dict(width=width, height=height, duration=duration, videoEnd=video_end,
                fps=fps, pts=pts, rotation=rotation, frameCount=len(pts),
                variableFrameRate=bool(len(deltas) and np.ptp(deltas) > 0.0011),
                sha256=sha256(path), timestampSource="ffprobe.best_effort_timestamp_time")


def decode_size(meta, max_width=960):
    factor = min(1, max_width / max(meta["width"], meta["height"]))
    return max(1, round(meta["width"] * factor)), max(1, round(meta["height"] * factor))


@contextmanager
def decoded(path, meta, grey=False, max_width=960):
    w, h = decode_size(meta, max_width)
    pix = "gray" if grey else "rgb24"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", "file,pipe", "-f", _demux(path), "-i", str(path),
           "-map", "0:v:0", "-vf", f"scale={w}:{h}", "-threads", "1", "-fps_mode", "passthrough",
           "-f", "rawvideo", "-pix_fmt", pix, "pipe:1"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    shape = (h, w) if grey else (h, w, 3)
    size = int(np.prod(shape))

    def images():
        for i in range(meta["frameCount"]):
            chunk = proc.stdout.read(size)
            if len(chunk) != size:
                raise ValueError(f"第 {i} 帧解码失败，FFprobe 与解码序列不符")
            yield np.frombuffer(chunk, dtype=np.uint8).reshape(shape)
        if proc.stdout.read(1) or proc.wait() != 0:
            raise ValueError("FFmpeg 解码帧数与原时间戳数不符")
    try:
        yield images()
    finally:
        proc.stdout.close()
        if proc.poll() is None:
            proc.kill()
        proc.wait()
