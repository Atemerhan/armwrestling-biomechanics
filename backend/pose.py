"""Two-person identity association and optional MediaPipe Tasks backend."""
from contextlib import ExitStack
import importlib.metadata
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
        multi_file = Path(os.getenv("ARM_MULTI_MODEL", MODEL_DIR / "rtmo-s.onnx"))
        self.multi = None
        if multi_file.is_file() and (os.getenv("ARM_MULTI_MODEL") or not os.getenv("ARM_POSE_MODEL")):
            from .multipose import MultiPose
            self.multi = MultiPose(multi_file)
        if not self.multi and not pose_file.is_file():
            raise FileNotFoundError("请运行 python -m backend.fetch_models 下载本地姿态权重")
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        self.mp = mp
        if not self.multi:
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
        self.provenance = {"name": "RTMO-S / ONNX Runtime" if self.multi else "MediaPipe Tasks",
                           "package": importlib.metadata.version("onnxruntime" if self.multi else "mediapipe"),
                           "poseSHA256": sha256(multi_file if self.multi else pose_file), "handSHA256": sha256(hand_file) if self.hand else None,
                           "handStatus": "ready" if self.hand else (self.hand_error or "missing")}


    def detect(self, rgb):
        image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb)
        if self.multi:
            candidates = self.multi.detect(rgb)
            hands = self.hand.detect(image).hand_landmarks if self.hand and candidates else []
            return candidates, hands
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
        hands = self.hand.detect(image).hand_landmarks if self.hand and candidates else []
        return candidates, hands
