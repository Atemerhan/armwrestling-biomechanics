"""Propagate labelled pixels over short intervals with checked pyramidal optical flow."""
import math
import shutil
import tempfile
from pathlib import Path

import cv2
import numpy as np

from .media import decoded, decode_size
from .pose import INDEX


def flow_step(previous, current, active):
    """Reject lost texture, photometric mismatch, large round trips and points outside the image."""
    if not active:
        return {}
    h, w = current.shape
    keys = list(active)
    xy = np.float32([active[k][0] for k in keys]).reshape(-1, 1, 2)
    options = dict(winSize=(21, 21), maxLevel=3,
                   criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))
    dst, ok, residual = cv2.calcOpticalFlowPyrLK(previous, current, xy, None, **options)
    back, reverse_ok, _ = cv2.calcOpticalFlowPyrLK(current, previous, dst, None, **options)
    accepted = {}
    for i, key in enumerate(keys):
        x, y = map(float, dst[i, 0])
        error = float(np.linalg.norm(back[i, 0] - xy[i, 0]))
        if (ok[i, 0] and reverse_ok[i, 0] and residual[i, 0] < 22 and error <= 1.5
                and 0 <= x < w and 0 <= y < h):
            accepted[key] = ((x, y), active[key][1], error)
    return accepted


def norm_seeds(seeds, count):
    normalized = {}
    for seed in seeds:
        index = seed["frame"]
        if type(index) is not int or not (0 <= index < count):
            raise ValueError("人工种子帧索引超出范围")
        athletes = seed["athletes"]
        if not isinstance(athletes, dict):
            raise ValueError("无效运动员数据")
        for name, athlete in athletes.items():
            if name not in ("A", "B"):
                raise ValueError("运动员必须为 A 或 B")
            for key, p in athlete["points"].items():
                if key not in INDEX.values():
                    raise ValueError(f"未知关节名 {key}")
                xy = tuple(float(p[axis]) for axis in ("x", "y"))
                if any(not (0 <= value <= 1) for value in xy):
                    raise ValueError("坐标必须在 [0,1] 内")
                normalized.setdefault(index, {})[name, key] = xy
    if not normalized:
        raise ValueError("至少需要一个人工关键点")
    return normalized


def _walk(images, pts, seeds, backward, progress, limit, cuts):
    h, w = images.shape[1:]
    tracks = [{} for _ in images]
    seq = range(len(images)-1, -1, -1) if backward else range(len(images))
    previous = None
    active = {}
    for done, i in enumerate(seq):
        if previous is not None and max(previous, i) in cuts:
            active = {}
        if previous is not None:
            active = {k: v for k, v in active.items() if abs(pts[i] - pts[v[1]]) <= limit}
            active = flow_step(images[previous], images[i], active)
            for key, ((x, y), start, error) in active.items():
                tracks[i][key] = (x/w, y/h, error, start)
        for key, (x, y) in seeds.get(i, {}).items():
            active[key] = ((x*w, y*h), i)
        previous = i
        progress(done+1)
    return tracks


def _merge_point(fwd, bwd, manual, i, w, h):
    if manual is not None:
        return dict(x=manual[0], y=manual[1], z=None, score=None, source="manual")
    if fwd and bwd and math.hypot((fwd[0]-bwd[0])*w, (fwd[1]-bwd[1])*h) > 8:
        return None
    options = [item for item in (fwd, bwd) if item is not None]
    if not options:
        return None
    x, y, error, seed = min(options, key=lambda item: abs(i-item[3]))
    return dict(x=round(x, 7), y=round(y, 7), z=None, score=None, flowRoundTripPx=round(error, 3),
                source="tracked", seedFrame=seed)


def _propagate(path, meta, normalized, limit, progress, cuts):
    w, h = decode_size(meta, 640)
    n = len(meta["pts"])
    with tempfile.TemporaryDirectory() as scratch:
        if shutil.disk_usage(scratch).free < w*h*n + 2_000_000:
            raise ValueError("跟踪缓存空间不足，可先剪辑视频")
        images = np.memmap(Path(scratch)/"pixels.raw", dtype="uint8", mode="w+", shape=(n, h, w))
        try:
            with decoded(path, meta, grey=True, max_width=640) as source:
                for i, img in enumerate(source):
                    images[i] = img
                    progress(i+1, 3*n)
            fwd = _walk(images, meta["pts"], normalized, False, lambda d: progress(n+d, 3*n), limit, cuts)
            bwd = _walk(images, meta["pts"], normalized, True, lambda d: progress(2*n+d, 3*n), limit, cuts)
        finally:
            del images
    return fwd, bwd, w, h


def fill_model_gaps(path, analysis):
    """Only use actual visible model landmarks to start short tracks. Preserve unknown depth."""
    seeds = {}
    for frame in analysis["frames"]:
        for actor, person in frame["athletes"].items():
            for joint, p in person["points"].items():
                if p["score"] >= 0.75:
                    seeds.setdefault(frame["i"], {})[actor, joint] = (p["x"], p["y"])
    if seeds:
        _apply_flow(path, analysis, seeds, manual=False)


def track(path, analysis, seeds, progress=lambda done, total: None):
    normalized = norm_seeds(seeds, len(analysis["frames"]))
    _apply_flow(path, analysis, normalized, manual=True, progress=progress)
    return analysis


def _apply_flow(path, analysis, seeds, manual, progress=lambda done, total: None):
    meta = analysis["metadata"]
    fwd, bwd, w, h = _propagate(path, meta, seeds, 1.1 if manual else 0.4, progress, set(analysis.get("shotCuts", [])))
    for i, frame in enumerate(analysis["frames"]):
        for key in sorted(fwd[i].keys() | bwd[i].keys() | seeds.get(i, {}).keys()):
            actor, joint = key
            athlete = frame["athletes"].get(actor)
            if not manual and athlete and joint in athlete["points"]:
                continue
            seed = seeds.get(i, {}).get(key) if manual else None
            point = _merge_point(fwd[i].get(key), bwd[i].get(key), seed, i, w, h)
            if point is None:
                continue
            if point["source"] == "tracked":
                point["seedSource"] = "manual" if manual else "model"
            if athlete is None:
                athlete = frame["athletes"][actor] = {"points": {}, "hands": {}}
            # Once the operator moves a wrist, old finger geometry may belong to a different hand.
            if joint.endswith("Wrist") and joint[:-5] in athlete["hands"]:
                root = athlete["hands"][joint[:-5]][0]
                if math.hypot((point["x"]-root["x"])*w, (point["y"]-root["y"])*h) > 0.04*w:
                    del athlete["hands"][joint[:-5]]
            athlete["points"][joint] = point
