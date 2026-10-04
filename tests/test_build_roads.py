import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_roads  # noqa: E402

BBOX = (127.0, 37.0, 127.1, 37.1)
TILE = 0.02

# 노드 좌표는 (id, lon, lat). 127.02 경도선이 타일 경계다(origin 126.0, 0.02° 격자).
NODES = [
    (1, 127.010, 37.050), (2, 127.015, 37.050), (3, 127.030, 37.050),  # A: primary 1-2-3 (타일 경계 통과)
    (4, 127.015, 37.040), (5, 127.015, 37.060),                         # B: secondary 4-2-5 (노드 2 공유)
    (6, 127.025, 37.040), (7, 127.025, 37.060),                         # C: 다리, A 와 평면 교차하지만 노드 공유 없음
    (8, 127.040, 37.050), (9, 127.050, 37.050),                         # D: motorway (제외)
    (10, 127.040, 37.070), (11, 127.050, 37.070),                       # E: residential (제외)
    (12, 128.000, 38.000), (13, 128.010, 38.000),                       # F: bbox 밖 (제외)
    (14, 127.095, 37.080), (15, 127.110, 37.080),                       # G: bbox 경계를 넘는 tertiary_link
    (16, 127.060, 37.030), (17, 127.070, 37.030),                       # H: trunk (제외)
]
WAYS = [
    (100, [1, 2, 3], {"highway": "primary"}),
    (200, [4, 2, 5], {"highway": "secondary", "tunnel": "yes", "layer": "-1"}),
    (300, [6, 7], {"highway": "tertiary", "bridge": "yes", "layer": "1"}),
    (400, [8, 9], {"highway": "motorway"}),
    (500, [10, 11], {"highway": "residential"}),
    (600, [12, 13], {"highway": "primary"}),
    (700, [14, 15], {"highway": "tertiary_link"}),
    (800, [16, 17], {"highway": "trunk"}),
]


def fixture_osm(path: Path) -> None:
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<osm version="0.6" generator="fixture">']
    for node_id, lon, lat in NODES:
        lines.append(f'<node id="{node_id}" version="1" lat="{lat}" lon="{lon}"/>')
    for way_id, refs, tags in WAYS:
        lines.append(f'<way id="{way_id}" version="1">')
        lines += [f'<nd ref="{ref}"/>' for ref in refs]
        lines += [f'<tag k="{key}" v="{value}"/>' for key, value in tags.items()]
        lines.append("</way>")
    lines.append("</osm>")
    path.write_text("\n".join(lines), encoding="utf-8")


class BuildRoadsFixtureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        base = Path(cls.temp.name)
        cls.osm = base / "fixture.osm"
        fixture_osm(cls.osm)
        cls.sha = hashlib.sha256(cls.osm.read_bytes()).hexdigest()
        cls.out = base / "roads"
        cls.stats = build_roads.build(cls.osm, cls.out, cls.sha, bbox=BBOX, tile=TILE, source_date="2026-09-28")
        cls.index = json.loads((cls.out / "index.json").read_text(encoding="utf-8"))
        cls.tiles = {key: json.loads((cls.out / f"{key}.json").read_text(encoding="utf-8")) for key in cls.index["tiles"]}

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def edges(self):
        return {(row[0], row[1]): row for tile in self.tiles.values() for row in tile["edges"]}

    def test_rejects_unpinned_source(self):
        with self.assertRaises(ValueError):
            build_roads.build(self.osm, Path(self.temp.name) / "bad", "0" * 64, bbox=BBOX, tile=TILE)

    def test_keeps_only_major_road_kinds_inside_bbox(self):
        ways = {key[0] for key in self.edges()}
        self.assertEqual(ways, {100, 200, 300, 700})
        self.assertEqual(self.index["roadKinds"], build_roads.KINDS)
        self.assertEqual(self.stats["ways"], 4)

    def test_connects_only_through_shared_osm_nodes(self):
        edges = self.edges()
        # A 와 B 는 노드 2 에서 나뉘고 이어진다.
        self.assertEqual({key for key in edges if key[0] == 100}, {(100, 0), (100, 1)})
        self.assertEqual(edges[(100, 0)][2:4], [1, 2])
        self.assertEqual(edges[(100, 1)][2:4], [2, 3])
        self.assertEqual(edges[(200, 0)][2:4], [4, 2])
        # 다리 C 는 A 와 좌표상 교차하지만 공유 노드가 없어 연결되지 않고 grade 태그를 보존한다.
        self.assertEqual(edges[(300, 0)][2:4], [6, 7])
        self.assertEqual(edges[(300, 0)][5:8], [1, 0, 1])
        self.assertEqual(edges[(200, 0)][5:8], [0, 1, -1])
        a_nodes = {node for key, row in edges.items() if key[0] == 100 for node in row[2:4]}
        self.assertFalse(a_nodes & {6, 7})

    def test_duplicates_boundary_edges_by_id_across_tiles(self):
        holders = [key for key, tile in self.tiles.items() if any(row[0] == 100 and row[1] == 1 for row in tile["edges"])]
        self.assertGreaterEqual(len(holders), 2)
        rows = [row for key in holders for row in self.tiles[key]["edges"] if row[0] == 100 and row[1] == 1]
        self.assertTrue(all(row == rows[0] for row in rows))
        self.assertEqual(self.stats["storedEdges"], len(self.edges()))

    def test_keeps_original_nodes_across_bbox_boundary(self):
        nodes = {node[0]: node for tile in self.tiles.values() for node in tile["nodes"]}
        self.assertEqual(nodes[15][1:], [127110000, 37080000])
        self.assertEqual(self.edges()[(700, 0)][2:4], [14, 15])

    def test_index_records_source_and_tile_hashes(self):
        self.assertEqual(self.index["sourceSha256"], self.sha)
        self.assertEqual(self.index["license"], "ODbL-1.0")
        self.assertEqual(self.index["edgeFields"], build_roads.EDGE_FIELDS)
        for key, meta in self.index["tiles"].items():
            data = (self.out / f"{key}.json").read_bytes()
            self.assertEqual(meta["bytes"], len(data))
            self.assertEqual(meta["sha256"], hashlib.sha256(data).hexdigest())
            tile = self.tiles[key]
            self.assertEqual((meta["edges"], meta["nodes"]), (len(tile["edges"]), len(tile["nodes"])))
            ids = {node[0] for node in tile["nodes"]}
            self.assertTrue(all(row[2] in ids and row[3] in ids for row in tile["edges"]))

    def test_refuses_to_replace_unrelated_folders(self):
        base = Path(self.temp.name)
        unrelated = base / "unrelated"
        unrelated.mkdir()
        (unrelated / "keep.txt").write_text("keep", encoding="utf-8")
        with self.assertRaises(ValueError):
            build_roads.prepare_output(unrelated)
        self.assertTrue((unrelated / "keep.txt").exists())
        foreign = base / "foreign"
        foreign.mkdir()
        (foreign / "index.json").write_text('{"kind":"other"}', encoding="utf-8")
        with self.assertRaises(ValueError):
            build_roads.prepare_output(foreign)
        self.assertTrue((foreign / "index.json").exists())
        not_dir = base / "file.txt"
        not_dir.write_text("x", encoding="utf-8")
        with self.assertRaises(ValueError):
            build_roads.prepare_output(not_dir)

    def test_replaces_missing_empty_or_previous_road_output(self):
        base = Path(self.temp.name)
        previous = base / "previous"
        previous.mkdir()
        (previous / "index.json").write_text('{"kind":"road-reference"}', encoding="utf-8")
        (previous / "1_1.json").write_text("{}", encoding="utf-8")
        build_roads.prepare_output(previous)
        self.assertEqual(list(previous.iterdir()), [])
        empty = base / "empty"
        empty.mkdir()
        build_roads.prepare_output(empty)
        build_roads.prepare_output(base / "missing" / "roads")
        self.assertTrue((base / "missing" / "roads").is_dir())

    def test_shape_deltas_round_trip(self):
        points = [(127_000_000, 37_000_000), (127_000_500, 37_000_100), (127_001_000, 36_999_900), (127_002_000, 37_000_000)]
        shape = build_roads.encode_shape(points)
        self.assertEqual(shape, [500, 100, 500, -200])


class CommittedRoadDataTest(unittest.TestCase):
    def test_committed_tiles_match_index(self):
        root = ROOT / "public" / "data" / "roads"
        index = json.loads((root / "index.json").read_text(encoding="utf-8"))
        self.assertEqual(index["sourceSha256"], build_roads.OSM_SHA)
        self.assertEqual(index["bbox"], list(build_roads.BBOX))
        self.assertEqual(index["tileSize"], build_roads.TILE)
        files = {path.name for path in root.glob("*.json")} - {"index.json"}
        self.assertEqual(files, {f"{key}.json" for key in index["tiles"]})
        for key, meta in index["tiles"].items():
            data = (root / f"{key}.json").read_bytes()
            self.assertEqual(meta["bytes"], len(data), key)
            self.assertEqual(meta["sha256"], hashlib.sha256(data).hexdigest(), key)
            self.assertLess(len(data), 1024 * 1024)
        self.assertLess(len(files) + 1, 20000)


if __name__ == "__main__":
    unittest.main()
