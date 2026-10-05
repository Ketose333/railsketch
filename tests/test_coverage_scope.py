import math
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import coverage_scope as scope

class CoverageScopeTest(unittest.TestCase):
    def test_national_extent_matches_source_boundary_and_tile_envelope(self):
        self.assertTrue(scope.extent().equals(scope.SOURCE_EXTENT))
        self.assertEqual(scope.SCOPE['mode'], 'national')
        self.assertTrue(all(scope.BBOX[0] <= x <= scope.BBOX[2] and scope.BBOX[1] <= y <= scope.BBOX[3] for rings in scope.SOURCE_BOUNDARY['geometry']['coordinates'] for ring in rings for x, y in ring))

    def test_source_limits_include_the_whole_country(self):
        self.assertTrue(scope.inside([126.7915, 35.1377]))
        self.assertTrue(scope.inside([126.7179, 35.0144]))
        self.assertTrue(scope.inside([126.385, 34.791]))
        self.assertTrue(scope.inside([129.04, 35.11]))
        self.assertTrue(scope.inside([126.53, 33.5]))
        self.assertFalse(scope.inside([126.58, 38.15]))

    def test_projection_uses_radial_distance(self):
        for coordinate in [[126.7915, 35.1377], [129.343, 36.071], list(scope.CENTER)]:
            self.assertAlmostEqual(math.hypot(*scope.project(*coordinate)), scope.distance(coordinate), places=4)

if __name__ == '__main__':
    unittest.main()
