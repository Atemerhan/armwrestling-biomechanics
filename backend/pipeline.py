"""CLI and service use identical source data, chronology and tracking code."""
from contextlib import ExitStack
import argparse
import json
from pathlib import Path

import cv2

from .media import decoded, probe
from .association import assign_sequence, assign_shots, shirt_color
from .pose import Detector, match_hands
from .tracking import fill_model_gaps, track


def summarize(analysis):
    frames, hand = analysis["frames"], analysis["hand"]
    sources = {}
    complete = direct = 0
    arm = [hand + k for k in ("Shoulder", "Elbow", "Wrist")]
    valid = dual = fingers = key_count = 0
    for frame in frames:
        points = [frame["athletes"].get(actor, {}).get("points", {}) for actor in ("A", "B")]
        if all(k in p for k in arm for p in points):
            complete += 1
            direct += all(p[k]["source"] == "model" for k in arm for p in points)
        dual += len(frame["athletes"]) == 2
        for athlete in frame["athletes"].values():
            fingers += sum(len(h) for h in athlete["hands"].values())
            for name, p in athlete["points"].items():
                valid += 1
                sources[p["source"]] = sources.get(p["source"], 0) + 1
                key_count += name in arm
    analysis["quality"] = dict(frameCount=len(frames), twoAthleteFrames=dual, pointCount=valid,
        sourceCounts=sources, fingerPoints=fingers, competingArmCovered=key_count,
        competingArmPossible=len(frames)*6, competingArmCoverage=key_count/(len(frames)*6),
        completeDualArmFrames=complete, directDualArmFrames=direct,
        reprojectionErrorPx=None, calibration=None, forceMeasurement=None)
    return analysis


def analyze(path, hand="right", progress=lambda *args: None, use_model=True):
    if hand not in ("left", "right"):
        raise ValueError("无效比赛用手")
    meta = probe(path)
    frames = []
    result = {"schema": 1, "hand": hand, "metadata": meta, "frames": frames, "warnings": [],
              "model": None, "seeds": [], "table": None}
    with ExitStack() as stack:
        detector = None
        if use_model:
            try:
                detector = Detector(stack)
                result["model"] = detector.provenance
            except (ImportError, OSError, RuntimeError, ValueError) as exc:
                result["warnings"].append("自动姿态模型不可用：" + str(exc))
        else:
            result["warnings"].append("此次操作已关闭自动姿态推理")
        poses, hands, colors = [], [], []
        cuts, previous = [], None
        progress(0, meta["frameCount"])
        with decoded(path, meta, grey=detector is None, max_width=960 if detector else 160) as images:
            for i, image in enumerate(images):
                t = meta["pts"][i]
                if detector:
                    if detector.multi:
                        small = cv2.resize(image, (32, 18), interpolation=cv2.INTER_AREA)
                        if previous is not None and cv2.absdiff(previous, small).mean() > 38:
                            cuts.append(i)
                        previous = small
                    candidates, fingers = detector.detect(image)
                    poses.append(candidates)
                    colors.append([shirt_color(image, p) for p in candidates])
                    hands.append(fingers)
                frames.append(dict(i=i, t=t, athletes={}))
                progress(i+1, meta["frameCount"])
    if detector:
        aspect = meta["width"] / meta["height"]
        if detector.multi:
            result["shotCuts"] = cuts
            matches = assign_shots(poses, meta["pts"], colors, hand, aspect, cuts)
        else:
            matches = assign_sequence(poses, meta["pts"], colors, hand, aspect)
        for frame, candidates, fingers, match in zip(frames, poses, hands, matches):
            athletes = {actor: {"points": candidates[j], "hands": {}} for actor, j in match.items()}
            match_hands(athletes, fingers, aspect)
            frame["athletes"] = athletes
        fill_model_gaps(path, result)
        result["model"]["association"] = ("opposed-forearms/shot-color-v2" if detector.multi
                                           else "competing-wrist-pair/bidirectional-v1")
    if detector and not any(f["athletes"] for f in frames):
        result["warnings"].append("未取得可关联的双人姿态。请确认视角并人工标注")
    return summarize(result)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video", type=Path)
    ap.add_argument("--output", required=True, type=Path)
    ap.add_argument("--seeds", type=Path)
    ap.add_argument("--no-model", action="store_true")
    ap.add_argument("--hand", choices=["left", "right"], default="right")
    a = ap.parse_args()
    result = analyze(a.video, a.hand, use_model=not a.no_model)
    if a.seeds:
        result["seeds"] = json.loads(a.seeds.read_text())
        summarize(track(a.video, result, result["seeds"]))
    a.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":"), allow_nan=False))
    print(json.dumps(result["quality"], ensure_ascii=False))


if __name__ == "__main__":
    main()
