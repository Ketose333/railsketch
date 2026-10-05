import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from shapely.geometry import LineString, Polygon

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import build_obstacles


class ObstacleCoverageTest(unittest.TestCase):
    def test_building_and_waterway_use_their_configured_grids(self):
        polygon = Polygon([(126.97, 37.56), (126.971, 37.56), (126.971, 37.561), (126.97, 37.561)])
        for kind in ('building', 'waterway'):
            with self.subTest(kind=kind):
                tile = build_obstacles.SCOPE['obstacleTileSizes'][kind]
                tiles = build_obstacles.build_tiles(kind, [('w1', polygon)])
                self.assertTrue(tiles)
                point_cell = (int((126.9705 - build_obstacles.ORIGIN[0]) // tile), int((37.5605 - build_obstacles.ORIGIN[1]) // tile))
                self.assertIn(point_cell, tiles)

    def test_source_outside_features_never_become_indexed_empty_tiles(self):
        outside = LineString([(127, 39), (127.01, 39)])
        self.assertEqual(build_obstacles.build_tiles('waterway', [('w1', outside)]), {})
        with tempfile.TemporaryDirectory() as folder, patch.object(build_obstacles, 'DATA', Path(folder)):
            result = build_obstacles.write_set('waterway', {})
            index = json.loads((Path(folder) / 'obstacles/waterway/index.json').read_text(encoding='utf-8'))
            self.assertEqual(result['files'], 0)
            self.assertEqual(index['tiles'], {})
            self.assertEqual(index['coverageMode'], 'observed-features-only')

    def test_cleanup_refuses_unowned_files_in_generated_target(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(build_obstacles, 'DATA', Path(folder)):
            root = Path(folder) / 'obstacles/waterway'
            root.mkdir(parents=True)
            keep = root / 'keep.txt'
            keep.write_text('preserve')
            with self.assertRaises(ValueError):
                build_obstacles.write_set('waterway', {})
            self.assertEqual(keep.read_text(), 'preserve')

    def test_invalid_kind_cannot_escape_generated_target(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(build_obstacles, 'DATA', Path(folder)):
            with self.assertRaises(ValueError):
                build_obstacles.write_set('../preserve', {})


if __name__ == '__main__':
    unittest.main()
