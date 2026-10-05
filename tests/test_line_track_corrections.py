"""Curated gap fills and bbox-edge trims change only named line membership."""
import copy
import json
from collections import defaultdict
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from line_track_corrections import SPLIT_INDEX_OFFSET, fill_gaps, gap_fill_evidence, trim_boundary_stubs
from rail_line_ledger import BOUNDARY_TRIMS, GAP_FILL_WAYS, public_lines

BBOX = (0.0, 0.0, 1.0, 1.0)


def track(way, coords, index=0):
    return {"id": f"osm-way-{way}-{index}", "osmWayId": way, "railway": "rail",
            "geometry": {"type": "LineString", "coordinates": coords}}


def fixture():
    tracks = [
        track(1, [[0.5, 0.0], [0.5, 0.1]]),                # 경계에 닿는 바깥 끝
        track(2, [[0.5, 0.1], [0.5, 0.15], [0.5, 0.3]]),   # 역(0.5, 0.2)을 지나는 선로
        track(3, [[0.5, 0.3], [0.5, 0.6]]),
        track(4, [[0.8, 0.0], [0.8, 0.3], [0.5, 0.6]]),    # 지정하지 않은 다른 경계 끝
    ]
    lines = [{"id": "f", "trackSegmentIds": ["osm-way-1-0", "osm-way-2-0", "osm-way-3-0", "osm-way-4-0"]},
             {"id": "g", "trackSegmentIds": ["osm-way-2-0"]}]
    stations = [{"id": "s", "lineIds": ["f"], "coordinate": [0.5, 0.2]}]
    return lines, tracks, stations


class TrimBoundaryStubsTest(unittest.TestCase):
    def test_cuts_the_named_end_at_the_station_and_keeps_other_owners_whole(self):
        lines, tracks, stations = fixture()
        report = trim_boundary_stubs(lines, tracks, stations, BBOX, [{"lineId": "f", "stationId": "s", "boundary": [0.5, 0.0]}])
        piece = f"osm-way-2-{SPLIT_INDEX_OFFSET}"
        by_id = {t["id"]: t for t in tracks}
        self.assertEqual(by_id["osm-way-2-0"]["geometry"]["coordinates"], [[0.5, 0.2], [0.5, 0.3]])
        self.assertEqual(by_id[piece]["geometry"]["coordinates"], [[0.5, 0.1], [0.5, 0.15], [0.5, 0.2]])
        self.assertEqual(by_id[piece]["osmWayId"], 2)
        self.assertEqual(lines[0]["trackSegmentIds"], ["osm-way-2-0", "osm-way-3-0", "osm-way-4-0"])
        self.assertEqual(lines[1]["trackSegmentIds"], ["osm-way-2-0", piece])
        self.assertEqual(report[0]["removedTrackIds"], ["osm-way-1-0"])
        self.assertEqual(report[0]["splitTracks"], [{"trackId": "osm-way-2-0", "outerTrackId": piece}])
        self.assertAlmostEqual(report[0]["removedLengthM"], 22_100, delta=200)

    def test_rejects_stale_rules_instead_of_guessing(self):
        for trim, message in [
            ({"lineId": "f", "stationId": "s", "boundary": [0.2, 0.0]}, "no line track ends"),
            ({"lineId": "f", "stationId": "missing", "boundary": [0.5, 0.0]}, "unknown line or station"),
        ]:
            lines, tracks, stations = fixture()
            with self.assertRaisesRegex(ValueError, message):
                trim_boundary_stubs(lines, tracks, stations, BBOX, [trim])
        lines, tracks, stations = fixture()
        stations[0]["coordinate"] = [0.1, 0.9]
        with self.assertRaisesRegex(ValueError, "station (does not close it|never reaches)|never reaches the station"):
            trim_boundary_stubs(lines, tracks, stations, BBOX, [{"lineId": "f", "stationId": "s", "boundary": [0.5, 0.0]}])

    def test_does_not_split_when_the_station_sits_on_a_track_end(self):
        lines, tracks, stations = fixture()
        stations[0]["coordinate"] = [0.5, 0.1]
        trim_boundary_stubs(lines, tracks, stations, BBOX, [{"lineId": "f", "stationId": "s", "boundary": [0.5, 0.0]}])
        self.assertEqual(len(tracks), 4)
        self.assertEqual(lines[0]["trackSegmentIds"], ["osm-way-2-0", "osm-way-3-0", "osm-way-4-0"])


class FillGapsTest(unittest.TestCase):
    def test_gap_then_trim_preserves_declared_way_provenance_and_rejects_unexplained_losses(self):
        lines, tracks, stations = fixture()
        report = trim_boundary_stubs(lines, tracks, stations, BBOX, [{"lineId": "f", "stationId": "s", "boundary": [0.5, 0.0]}])[0]
        by_id = {item["id"]: item for item in tracks}
        owned = lines[0]["trackSegmentIds"]
        self.assertEqual(gap_fill_evidence([1, 2], owned, by_id, report),
                         {"gapFillWayIds": [2], "trimmedGapFillWayIds": [1]})
        for altered in (None, {"removedTrackIds": []}, {"removedTrackIds": ["unknown"]},
                        {"removedTrackIds": ["osm-way-1-0", "osm-way-2-0"]}):
            with self.subTest(trim=altered), self.assertRaises(ValueError):
                gap_fill_evidence([1, 2], owned, by_id, altered)
        self.assertEqual(gap_fill_evidence([2], owned, by_id), {"gapFillWayIds": [2]})
    def test_adds_only_named_ways_and_rejects_missing_ones(self):
        mapped = {"a": {"osm-way-1-0"}}
        self.assertEqual(fill_gaps(mapped, {1: ["osm-way-1-0"], 2: ["osm-way-2-0", "osm-way-2-1"]}, {"a": ((2,), "r")}), {"a": [2]})
        self.assertEqual(mapped["a"], {"osm-way-1-0", "osm-way-2-0", "osm-way-2-1"})
        with self.assertRaisesRegex(ValueError, "missing"):
            fill_gaps({"a": {"osm-way-1-0"}}, {1: ["osm-way-1-0"]}, {"a": ((9,), "r")})


class LedgerCorrectionsOnPublishedDataTest(unittest.TestCase):
    """원장 보정값이 고정 자료와 맞는지 확인한다. 재생성 전 자료에는 적용해 보고, 재생성 후 자료는 결과를 검사한다."""

    @classmethod
    def setUpClass(cls):
        read = lambda name: json.loads((ROOT / "public/data" / name).read_text(encoding="utf-8"))
        cls.lines, cls.tracks, cls.stations = read("rail-lines.json"), read("track-segments.json"), read("stations.json")
        cls.bbox, cls.rows = read("coverage.json")["bbox"], {row["lineId"]: row for row in read("route-mapping-evidence.json")["rows"]}

    def test_curated_lines_are_operating_and_reasons_are_written(self):
        operating = {row["id"] for row in public_lines() if row["status"] == "operating"}
        for line_id, (ways, reason) in GAP_FILL_WAYS.items():
            self.assertIn(line_id, operating)
            self.assertTrue(ways and reason.strip())
        self.assertEqual(len({(t["lineId"], t["stationId"]) for t in BOUNDARY_TRIMS}), len(BOUNDARY_TRIMS))
        for trim in BOUNDARY_TRIMS:
            self.assertIn(trim["lineId"], operating)

    def test_published_mapping_counts_and_gap_trim_partition_match_final_membership(self):
        by_id = {item["id"]: item for item in self.tracks}
        for line in self.lines:
            if line["id"] not in self.rows:
                continue
            row = self.rows[line["id"]]
            self.assertEqual(row["trackWayCount"], len({by_id[track_id]["osmWayId"] for track_id in line["trackSegmentIds"]}), line["id"])
            expected = gap_fill_evidence(GAP_FILL_WAYS.get(line["id"], ((), ""))[0], line["trackSegmentIds"], by_id, row.get("boundaryTrim"))
            self.assertEqual({key: row[key] for key in ("gapFillWayIds", "trimmedGapFillWayIds") if key in row}, expected, line["id"])

    def test_corrections_apply_or_are_already_applied(self):
        lines, tracks = copy.deepcopy(self.lines), copy.deepcopy(self.tracks)
        # The historical rectangle has been superseded. Its endpoint cuts must
        # not delete tracks now lying inside the uniform radial scope.
        if self.bbox != [126.1, 36.26, 127.92, 38.3]:
            self.assertFalse(any("boundaryTrim" in row for row in self.rows.values()))
            by_id = {item["id"]: item for item in tracks}
            for line_id, (ways, _) in GAP_FILL_WAYS.items():
                owned = next(line["trackSegmentIds"] for line in lines if line["id"] == line_id)
                self.assertTrue(set(ways) <= {by_id[t]["osmWayId"] for t in owned})
            for line_id in ("korail-gyeongbu", "korail-honam-line", "korail-janghang-line"):
                owned = next(line["trackSegmentIds"] for line in lines if line["id"] == line_id)
                self.assertLess(min(p[1] for t in owned for p in by_id[t]["geometry"]["coordinates"]), 36.26)
            return
        regenerated = any("boundaryTrim" in row for row in self.rows.values())
        if regenerated:
            self.assertEqual({line_id for line_id, row in self.rows.items() if "boundaryTrim" in row}, {t["lineId"] for t in BOUNDARY_TRIMS})
            self.assertEqual({line_id for line_id, row in self.rows.items() if "gapFillWayIds" in row}, set(GAP_FILL_WAYS))
        else:
            by_way = defaultdict(list)
            for item in tracks:
                by_way[item["osmWayId"]].append(item["id"])
            mapped = {line["id"]: set(line["trackSegmentIds"]) for line in lines}
            fill_gaps(mapped, by_way, GAP_FILL_WAYS)
            for line in lines:
                line["trackSegmentIds"] = sorted(mapped[line["id"]])
            report = trim_boundary_stubs(lines, tracks, self.stations, self.bbox, BOUNDARY_TRIMS)
            self.assertEqual([row["lineId"] for row in report], [t["lineId"] for t in BOUNDARY_TRIMS])
        by_id = {item["id"]: item for item in tracks}
        on_edge = lambda p: any(abs(p[i % 2] - self.bbox[i]) < 1e-6 for i in range(4))
        for trim in BOUNDARY_TRIMS:
            line = next(item for item in lines if item["id"] == trim["lineId"])
            ends = [p for t in line["trackSegmentIds"] for p in (by_id[t]["geometry"]["coordinates"][0], by_id[t]["geometry"]["coordinates"][-1])]
            near_boundary = [p for p in ends if on_edge(p) and abs(p[0] - trim["boundary"][0]) < .004 and abs(p[1] - trim["boundary"][1]) < .004]
            self.assertEqual(near_boundary, [], trim["lineId"])
        # 범위 밖으로 잠깐 나갔다 들어오는 호남선 흑석리~계룡 부근 끝은 자르지 않는다(범위 확장 재생성 대상).
        honam = next(item for item in lines if item["id"] == "korail-honam-line")
        honam_edges = {round(p[0], 2) for t in honam["trackSegmentIds"] for p in by_id[t]["geometry"]["coordinates"] if on_edge(p)}
        self.assertEqual(honam_edges, {127.3, 127.34})
        # 수인분당선 왕십리~청량리가 이어져 한 덩어리가 된다.
        suin = next(item for item in lines if item["id"] == "korail-suin-bundang")
        parent = {t: t for t in suin["trackSegmentIds"]}
        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        seen = {}
        for t in suin["trackSegmentIds"]:
            for p in by_id[t]["geometry"]["coordinates"]:
                key = (round(p[0], 6), round(p[1], 6))
                if key in seen:
                    parent[find(t)] = find(seen[key])
                else:
                    seen[key] = t
        self.assertEqual(len({find(t) for t in suin["trackSegmentIds"]}), 1)


if __name__ == "__main__":
    unittest.main()
