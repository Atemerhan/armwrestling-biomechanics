"""Regression checks for multi-person competition-arm association."""
import unittest
from backend.association import assign_shots, opposed_pair


def athlete(x, inward):
    def joint(dx, y):
        return {"x": x + inward * dx, "y": y}
    return {"leftShoulder": joint(-.02, .3), "rightShoulder": joint(.02, .3),
            "rightElbow": joint(.08, .65), "rightWrist": joint(.19, .5)}


class ShotAssociationTests(unittest.TestCase):
    def setUp(self):
        self.rows = [[athlete(.3, 1), athlete(.7, -1)] for _ in range(6)]
        self.pts = [i / 30 for i in range(6)]
        self.colors = [[(160, 20, 30), (30, 90, 140)]] * 3

    def test_reverse_angle_preserves_roles(self):
        colors = self.colors + [row[::-1] for row in self.colors]
        matches = assign_shots(self.rows, self.pts, colors, "right", 1.77, [3])
        self.assertEqual(matches, [{"A": 0, "B": 1}] * 3 + [{"A": 1, "B": 0}] * 3)

    def test_ambiguous_reverse_angle_is_unknown(self):
        colors = self.colors + [[(80, 80, 80)] * 2] * 3
        matches = assign_shots(self.rows, self.pts, colors, "right", 1.77, [3])
        self.assertEqual(matches[3:], [{}, {}, {}])

    def test_outward_forearm_is_not_an_anchor(self):
        people = [athlete(.30, -1), athlete(.70, -1)]
        self.assertEqual(opposed_pair(people, "right", 1.77), {})
