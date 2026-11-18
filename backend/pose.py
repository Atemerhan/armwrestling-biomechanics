"""Two-person identity association and optional MediaPipe Tasks backend."""
from contextlib import ExitStack
import importlib.metadata
import itertools
import math
import os
from pathlib import Path

from .media import sha256

MODEL_DIR = Path(__file__).parent / "models"
INDEX = {0: "nose", 11: "leftShoulder", 12: "rightShoulder", 13: "leftElbow",
         14: "rightElbow", 15: "leftWrist", 16: "rightWrist", 17: "leftPinky",
         18: "rightPinky", 19: "leftIndex", 20: "rightIndex", 21: "leftThumb",
         22: "rightThumb", 23: "leftHip", 24: "rightHip", 25: "leftKnee",
         26: "rightKnee", 27: "leftAnkle", 28: "rightAnkle"}
TRUNK = ("leftShoulder", "rightShoulder", "leftHip", "rightHip")


def anchor(points):
    visible = [points[k] for k in TRUNK if k in points]
    if len(visible) < 2:
        return None
    return tuple(sum(p[k] for p in visible) / len(visible) for k in ("x", "y"))


class Association:
    """A starts on screen left. Referees / occlusion can require operator correction."""
    def __init__(self):
        self.history = {}
        self.initialized = False

    def assign(self, candidates, t):
        candidates = [(p, anchor(p)) for p in candidates if anchor(p) is not None]
        if not self.initialized:
            def area(candidate):
                coords=list(candidate[0].values())
                return (max(p["x"] for p in coords)-min(p["x"] for p in coords))*(max(p["y"] for p in coords)-min(p["y"] for p in coords))
            candidates.sort(key=area, reverse=True)
            if len(candidates)>2 and area(candidates[2])>=.88*area(candidates[1]):
                return {}
            candidates=candidates[:2]
            if len(candidates) != 2:
                return {}
            ranked = sorted(candidates, key=lambda c: c[1][0])
            if ranked[1][1][0] - ranked[0][1][0] < .045:
                return {}
            match = dict(zip(("A", "B"), ranked))
            self.initialized = True
        else:
            viable = []
            for identity, (pos, when) in self.history.items():
                for index, (_, pt) in enumerate(candidates):
                    dist = math.dist(pos, pt)
                    # A stale identity must be manually re-established after a long gap.
                    if t - when <= 2.0 and dist <= min(.24, .065 + .5 * (t - when)):
                        viable.append((identity, index, dist))
            # Conservative one-to-one matching with a margin on both axes.
            match = {}
            for identity, idx, dist in viable:
                alternatives = [d for a, b, d in viable if (a == identity) != (b == idx)]
                if not alternatives or dist + .025 < min(alternatives):
                    match[identity] = candidates[idx]
        for identity, (_, pos) in match.items():
            self.history[identity] = (pos, t)
        return {identity: {"points": pts, "hands": {}} for identity, (pts, _) in match.items()}


def match_hands(athletes, hand_results, aspect):
    """Match wrist locations to visible tracked wrists, with ambiguity rejection."""
    costs = []
    for identity, athlete in athletes.items():
        for side in ("left", "right"):
            wrist = athlete["points"].get(side + "Wrist")
            if wrist is None:
                continue
            for i, hand in enumerate(hand_results):
                root = hand[0]
                d = math.hypot(root.x - wrist["x"], (root.y - wrist["y"]) / aspect)
                if d < .09:
                    costs.append((identity, side, i, d))
    for identity, side, i, dist in costs:
        others = [d for a, s, j, d in costs if ((identity, side) == (a, s)) != (i == j)]
        if others and dist + .015 >= min(others):
            continue
        # Hand z is wrist-relative, separate from hip-relative Pose z.
        athletes[identity]["hands"][side] = [
            {"x": float(p.x), "y": float(p.y), "z": float(p.z), "source": "model_hand"}
            for p in hand_results[i]
        ]


class Detector:
    def __init__(self, stack: ExitStack):
        pose_file = Path(os.getenv("ARM_POSE_MODEL", MODEL_DIR / "pose_landmarker_lite.task"))
        hand_file = Path(os.getenv("ARM_HAND_MODEL", MODEL_DIR / "hand_landmarker.task"))
        if not pose_file.is_file():
            raise FileNotFoundError("未安装姿态权重 pose_landmarker_lite.task")
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        self.mp = mp
        # IMAGE mode avoids carrying temporal predictions across cuts. All PTS are retained.
        self.pose = stack.enter_context(vision.PoseLandmarker.create_from_options(
            vision.PoseLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(pose_file)),
                                         num_poses=3, running_mode=vision.RunningMode.IMAGE)))
        self.hand = None
        self.hand_error = None
        if hand_file.is_file():
            try:
                self.hand = stack.enter_context(vision.HandLandmarker.create_from_options(
                    vision.HandLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(hand_file)),
                                                 num_hands=4, running_mode=vision.RunningMode.IMAGE)))
            except (ValueError, RuntimeError, OSError) as exc:
                self.hand_error = str(exc)
        self.provenance = {"name": "MediaPipe Tasks", "package": importlib.metadata.version("mediapipe"),
                           "poseSHA256": sha256(pose_file), "handSHA256": sha256(hand_file) if self.hand else None,
                           "handStatus": "ready" if self.hand else (self.hand_error or "missing")}
        self.association = Association()

    def run(self, rgb, t):
        image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb)
        poses = self.pose.detect(image).pose_landmarks
        candidates = []
        for landmarks in poses:
            pts = {}
            for idx, name in INDEX.items():
                p = landmarks[idx]
                # In MediaPipe Tasks, optional protobuf scores can be absent.
                scores = [v for v in (p.visibility, p.presence) if v is not None]
                if not scores or min(scores) < .55 or not (0 <= p.x <= 1 and 0 <= p.y <= 1):
                    continue
                pts[name] = {"x": p.x, "y": p.y, "z": p.z, "score": min(scores), "source": "model"}
            candidates.append(pts)
        athletes = self.association.assign(candidates, t)
        if self.hand and athletes:
            match_hands(athletes, self.hand.detect(image).hand_landmarks, rgb.shape[1] / rgb.shape[0])
        return athletes
