"""Sparse, bidirectionally checked patch tracking of human-selected pixels."""
import contextlib
import math
import shutil
import tempfile
from pathlib import Path

import numpy as np
from scipy.signal import correlate

from .media import decoded, decode_size
from .pose import INDEX


def _windowsum(a, side):
    summed = np.pad(a, ((1, 0), (1, 0))).cumsum(axis=0).cumsum(axis=1)
    return summed[side:, side:] - summed[:-side, side:] - summed[side:, :-side] + summed[:-side, :-side]


def _peak(corr, y, x):
    offsets = []
    for a, b in (((y, x-1), (y, x+1)), ((y-1, x), (y+1, x))):
        if min(*a, *b) < 0 or max(a[0], b[0]) >= corr.shape[0] or max(a[1], b[1]) >= corr.shape[1]:
            offsets.append(0.)
            continue
        center, lo, hi = corr[y, x], corr[a], corr[b]
        denom = 2 * (2*center - lo - hi)
        offsets.append(float(np.clip((hi-lo)/denom, -.5, .5)) if denom > 1e-8 else 0.)
    return offsets


def _locate(source, target, point, radius=7, reach=16):
    """Normalized cross-correlation; output is a pixel match, not an anatomical detection."""
    x, y = (round(point[0]), round(point[1]))
    h, w = source.shape
    if min(x, y, w-1-x, h-1-y) < radius:
        return None
    side = radius*2 + 1
    template = source[y-radius:y+radius+1, x-radius:x+radius+1].astype(float)
    template -= template.mean()
    norm = np.linalg.norm(template)
    if norm < 3.0 * side:
        return None
    x0, x1 = max(0, x-radius-reach), min(w, x+radius+reach+1)
    y0, y1 = max(0, y-radius-reach), min(h, y+radius+reach+1)
    crop = target[y0:y1, x0:x1].astype(float)
    local_var = _windowsum(crop**2, side) - _windowsum(crop, side)**2 / side**2
    ncc = correlate(crop, template, mode="valid", method="fft") / (np.sqrt(np.maximum(local_var, 1e-8)) * norm)
    iy, ix = np.unravel_index(ncc.argmax(), ncc.shape)
    best = float(ncc[iy, ix])
    if best < .73:
        return None
    rivals = ncc.copy()
    rivals[max(0, iy-3):iy+4, max(0, ix-3):ix+4] = -1.
    if best - rivals.max() < .025:
        return None
    dx, dy = _peak(ncc, iy, ix)
    return (x0 + ix + radius + dx + point[0] - x, y0 + iy + radius + dy + point[1] - y), min(best, 1.)


def step(previous, current, point):
    hit = _locate(previous, current, point)
    if hit is None:
        return None
    back = _locate(current, previous, hit[0])
    if back is None or math.dist(back[0], point) > 1.5:
        return None
    return hit[0], min(hit[1], back[1])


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


def _walk(images, pts, seeds, backward, progress):
    h, w = images.shape[1:]
    tracks = [{} for _ in images]
    seq = range(len(images)-1, -1, -1) if backward else range(len(images))
    previous = None
    active = {}
    for done, i in enumerate(seq):
        if previous is not None:
            updated = {}
            for key, (xy, start) in active.items():
                if abs(pts[i] - pts[start]) > 1.1:
                    continue
                hit = step(images[previous], images[i], xy)
                if hit:
                    updated[key] = (hit[0], start)
                    tracks[i][key] = (hit[0][0]/w, hit[0][1]/h, hit[1], start)
            active = updated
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
    x, y, score, seed = min(options, key=lambda item: abs(i-item[3]))
    return dict(x=round(x, 7), y=round(y, 7), z=None, score=round(score, 5),
                source="tracked", seedFrame=seed)


def track(path, analysis, seeds, progress=lambda done, total: None):
    meta, frames = analysis["metadata"], analysis["frames"]
    n = len(frames)
    normalized = norm_seeds(seeds, n)
    w, h = decode_size(meta, 640)
    for frame in frames:
        for athlete in frame["athletes"].values():
            for key in list(athlete["points"]):
                if athlete["points"][key]["source"] in ("manual", "tracked"):
                    del athlete["points"][key]
    with tempfile.TemporaryDirectory() as scratch:
        if shutil.disk_usage(scratch).free < w*h*n + 2_000_000:
            raise ValueError("跟踪缓存空间不足，可先剪辑视频")
        images = np.memmap(Path(scratch)/"pixels.raw", dtype="uint8", mode="w+", shape=(n, h, w))
        try:
            with decoded(path, meta, grey=True, max_width=640) as source:
                for i, img in enumerate(source):
                    images[i] = img
                    progress(i+1, 3*n)
            fwd = _walk(images, meta["pts"], normalized, False, lambda d: progress(n+d, 3*n))
            bwd = _walk(images, meta["pts"], normalized, True, lambda d: progress(2*n+d, 3*n))
        finally:
            del images
    for i, frame in enumerate(frames):
        manual = normalized.get(i, {})
        for key in (fwd[i].keys() | bwd[i].keys() | manual.keys()):
            point = _merge_point(fwd[i].get(key), bwd[i].get(key), manual.get(key), i, w, h)
            if point:
                actor, joint = key
                athlete = frame["athletes"].setdefault(actor, {"points": {}, "hands": {}})
                if joint not in athlete["points"] or point["source"] == "manual":
                    athlete["points"][joint] = point
        frame["athletes"] = {k:v for k,v in frame["athletes"].items() if v["points"]}
    return analysis
