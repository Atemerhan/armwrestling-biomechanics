"""Offline assignment from candidate landmarks and a visible competing-hand pair."""
import math
from itertools import combinations
from statistics import median

TORSO = ("nose", "leftShoulder", "rightShoulder", "leftHip", "rightHip")


def distance(a, b, aspect):
    return math.hypot(a["x"] - b["x"], (a["y"] - b["y"]) / aspect)


def pair_anchor(people, wrist, aspect):
    """Require competing wrists between separated shoulder centres, with an unambiguous pair."""
    available = []
    for i, pose in enumerate(people):
        if all(key in pose for key in ("leftShoulder", "rightShoulder", wrist)):
            cx = (pose["leftShoulder"]["x"] + pose["rightShoulder"]["x"]) / 2
            available.append((cx, i))
    pairs = []
    for (left, a), (right, b) in combinations(sorted(available), 2):
        span = right - left
        if span < 0.09:
            continue
        wa, wb = people[a][wrist], people[b][wrist]
        midpoint = (wa["x"] + wb["x"]) / 2
        separation = distance(wa, wb, aspect) / span
        if left < midpoint < right and separation < 0.35:
            pairs.append((separation, a, b))
    pairs.sort()
    if not pairs or (len(pairs) > 1 and pairs[1][0] - pairs[0][0] < 0.12):
        return {}
    return dict(zip(("A", "B"), pairs[0][1:]))


def walk(poses, pts, anchors, colors, aspect, indices):
    result = [{} for _ in pts]
    history = {}
    reference = {}
    for i in indices:
        people = poses[i]
        match = anchors[i].copy()
        if match:
            reference = {who: colors[i][j] for who, j in match.items()}
        else:
            costs = []
            for actor, (previous, stamp) in history.items():
                dt = abs(pts[i] - stamp)
                if dt > 0.65:
                    continue
                for j, pose in enumerate(people):
                    shirt, initial = colors[i][j], reference.get(actor)
                    if shirt is None or initial is None or math.dist(shirt, initial) > 75:
                        continue
                    shared = [key for key in TORSO if key in previous and key in pose]
                    if len(shared) < 2:
                        continue
                    error = median(distance(previous[k], pose[k], aspect) for k in shared)
                    if error < min(0.13, 0.043 + 0.28 * dt):
                        costs.append((actor, j, error))
            for actor, j, error in costs:
                rivals = [d for a, k, d in costs if (a == actor) != (k == j)]
                if not rivals or error + 0.018 < min(rivals):
                    match[actor] = j
        for actor, j in match.items():
            history[actor] = (people[j], pts[i])
        result[i] = match
    return result


def assign_sequence(poses, pts, colors, hand, aspect):
    anchors = [pair_anchor(p, hand + "Wrist", aspect) for p in poses]
    return follow_anchors(poses, pts, colors, anchors, aspect)


def follow_anchors(poses, pts, colors, anchors, aspect):
    forward = walk(poses, pts, anchors, colors, aspect, range(len(pts)))
    backward = walk(poses, pts, anchors, colors, aspect, reversed(range(len(pts))))
    assignments = []
    for fwd, bwd in zip(forward, backward):
        match = {}
        for who, other in (("A", "B"), ("B", "A")):
            choices = {m[who] for m in (fwd, bwd) if who in m}
            if len(choices) == 1:
                idx = choices.pop()
                if all(m.get(other) != idx for m in (fwd, bwd)):
                    match[who] = idx
        assignments.append(match)
    return assignments


def shirt_color(rgb, pose):
    """Median RGB over an inset upper-torso patch. Missing shoulders give no descriptor."""
    import numpy as np
    if not all(k in pose for k in ("leftShoulder", "rightShoulder")):
        return None
    h, w = rgb.shape[:2]
    def pixel(k):
        return np.array((pose[k]["x"] * w, pose[k]["y"] * h))
    left, right = pixel("leftShoulder"), pixel("rightShoulder")
    middle = (left + right) / 2
    if all(k in pose for k in ("leftHip", "rightHip")):
        down = (pixel("leftHip") + pixel("rightHip")) / 2 - middle
    else:
        down = np.array((0, 1.4 * np.linalg.norm(left - right)))
    coords = [middle + u * (left - right) + v * down
              for u in (-0.25, -0.12, 0, 0.12, 0.25) for v in (0.10, 0.19, 0.28, 0.37)]
    samples = [rgb[int(y), int(x)] for x, y in coords if 0 <= x < w and 0 <= y < h]
    if len(samples) < 8:
        return None
    return np.median(samples, axis=0).tolist()


def opposed_pair(people, hand, aspect):
    """Require two distinct elbows and forearms directed toward a common grip."""
    pool = []
    for i, p in enumerate(people):
        if not all(k in p for k in ("leftShoulder", "rightShoulder", hand+"Elbow", hand+"Wrist")):
            continue
        center = (p["leftShoulder"]["x"] + p["rightShoulder"]["x"]) / 2
        pool.append((center, i, p[hand+"Elbow"], p[hand+"Wrist"]))
    pairs = []
    for (left, a, elbow, wrist), (right, b, other_elbow, other_wrist) in combinations(sorted(pool), 2):
        span = right - left
        grip = (wrist["x"] + other_wrist["x"]) / 2
        if (span < .09 or not left < grip < right or other_elbow["x"] - elbow["x"] < .055
                or wrist["x"] <= elbow["x"] + .006 or other_wrist["x"] >= other_elbow["x"] - .006
                or abs(elbow["y"] - other_elbow["y"]) / aspect > .55 * span):
            continue
        gap = distance(wrist, other_wrist, aspect) / span
        if gap < .38:
            pairs.append((gap, a, b))
    pairs.sort()
    if not pairs or (len(pairs) > 1 and pairs[1][0] - pairs[0][0] < .12):
        return {}
    return dict(zip(("A", "B"), pairs[0][1:]))


def assign_shots(poses, pts, colors, hand, aspect, cuts):
    # Screen order is local to a shot. Require consistent clothing evidence before
    # carrying athlete names across a cut, including reverse-angle broadcasts.
    result = [{} for _ in pts]
    reference = None
    for start, end in zip([0, *cuts], [*cuts, len(pts)]):
        rows, shirts = poses[start:end], colors[start:end]
        anchors = [opposed_pair(p, hand, aspect) for p in rows]
        samples = [[], []]
        for pair, palette in zip(anchors, shirts):
            if pair and all(palette[j] is not None for j in pair.values()):
                for group, who in zip(samples, ("A", "B")):
                    rgb = palette[pair[who]]
                    group.append([c / max(1, sum(rgb)) for c in rgb])
        if min(map(len, samples)) < 3:
            continue
        signature = [[median(channel) for channel in zip(*group)] for group in samples]
        swap = False
        if reference is None:
            reference = signature
        else:
            direct, reverse = [sum(math.dist(a, b) for a, b in zip(reference, order))
                               for order in (signature, signature[::-1])]
            if abs(direct - reverse) < .12 or min(direct, reverse) > .55:
                continue
            swap = reverse < direct
        if swap:
            anchors = [{"A": p["B"], "B": p["A"]} if p else {} for p in anchors]
        result[start:end] = follow_anchors(rows, pts[start:end], shirts, anchors, aspect)
    return result
