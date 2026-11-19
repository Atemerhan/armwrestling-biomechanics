"""CPU inference for the pinned RTMO-S export, using its COCO keypoint order."""
from statistics import median

import cv2
import numpy as np

from .association import distance

NAMES = ("nose", None, None, None, None, "leftShoulder", "rightShoulder",
         "leftElbow", "rightElbow", "leftWrist", "rightWrist", "leftHip",
         "rightHip", "leftKnee", "rightKnee", "leftAnkle", "rightAnkle")
TORSO_ARM = ("nose", "leftShoulder", "rightShoulder", "leftHip", "rightHip",
            "leftElbow", "rightElbow")


def duplicate(first, second, aspect):
    shared = [k for k in TORSO_ARM if k in first and k in second]
    return len(shared) >= 3 and median(distance(first[k], second[k], aspect)
                                       for k in shared) < .035


class MultiPose:
    def __init__(self, path):
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name

    def detect(self, rgb):
        h, w = rgb.shape[:2]
        scale = 640 / max(h, w)
        width, height = max(1, int(w * scale)), max(1, int(h * scale))
        image = np.full((640, 640, 3), 114, dtype=np.float32)
        image[:height, :width] = cv2.resize(rgb[:, :, ::-1], (width, height))
        tensor = np.ascontiguousarray(image.transpose(2, 0, 1)[None])
        boxes, poses = self.session.run(["dets", "keypoints"], {self.input_name: tensor})
        people = []
        for idx in np.argsort(-boxes[0, :, 4]):
            if boxes[0, idx, 4] < .35:
                break
            points = {}
            for name, (x, y, score) in zip(NAMES, poses[0, idx]):
                if name and score >= .45 and 0 <= x < width and 0 <= y < height:
                    points[name] = dict(x=float(x / width), y=float(y / height), z=None,
                                        score=float(score), source="model")
            if points and not any(duplicate(points, p, w / h) for p in people):
                people.append(points)
        return people
