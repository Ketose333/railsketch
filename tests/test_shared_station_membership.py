"""Official shared-facility membership must preserve the coordinate identity."""
import copy
import json
from pathlib import Path
import sys
import unittest
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_baseline as baseline


class SharedStationMembershipTest(unittest.TestCase):
    def fixtures(self):
        station = {"id": "kr15041486-korail-gyeonggang-부발", "name": "부발",
                   "lineIds": ["korail-gyeonggang"], "coordinate": [127.490303, 37.260411],
                   "sourceName": "국가철도공단", "sourceUrl": "https://www.data.go.kr/data/15041486/fileData.do",
                   "sourceDate": "2024-10-22"}
        canonical = {"name": "부발", "coordinate": [127.490328, 37.260402],
                     "tags": {"railway": "station", "public_transport": "station", "train": "yes", "operator": "한국철도공사"}}
        stop = {"name": "부발", "coordinate": [127.490029, 37.260439],
                "tags": {"railway": "stop", "public_transport": "stop_position", "train": "yes"}}
        handler = SimpleNamespace(stops={5930638324: canonical, 8298761367: stop}, relations=[
            {"id": 16275008, "tags": {"route": "train", "ref": "204", "name": "KTX 중부내륙선: 부발 → 충주"}, "stops": [8298761367]}])
        tracks = json.loads((ROOT / "public/data/track-segments.json").read_text(encoding="utf-8"))
        lines = json.loads((ROOT / "public/data/rail-lines.json").read_text(encoding="utf-8"))
        geometry = baseline.LineGeometry(tracks, {line["id"]: set(line["trackSegmentIds"]) for line in lines})
        return station, handler, geometry

    def test_official_shared_station_changes_only_membership_and_is_idempotent(self):
        station, handler, geometry = self.fixtures()
        before = copy.deepcopy(station)
        baseline.add_reviewed_station_membership([station], handler, geometry)
        self.assertEqual(station, {**before, "lineIds": ["korail-gyeonggang", "korail-jungbunaeryuk-line"]})
        baseline.add_reviewed_station_membership([station], handler, geometry)
        self.assertEqual(len(station["lineIds"]), 2)

    def test_other_identity_source_coordinate_or_name_is_not_assigned(self):
        for field, value in [("id", "other-부발"), ("name", "부발기지"), ("lineIds", ["korail-gyeongbu"]),
                             ("sourceName", "다른 원천"), ("sourceDate", "2024-01-01"),
                             ("sourceUrl", "https://www.data.go.kr/data/15127532/fileData.do"),
                             ("coordinate", [127.4904, 37.2604])]:
            with self.subTest(field=field):
                station, handler, geometry = self.fixtures()
                station[field] = value
                before = copy.deepcopy(station)
                baseline.add_reviewed_station_membership([station], handler, geometry)
                self.assertEqual(station, before)

    def test_missing_or_mismatched_facility_and_route_proof_is_not_assigned(self):
        for case in ("missing", "stop_position", "operator", "relation", "member", "far", "duplicate", "geometry"):
            with self.subTest(case=case):
                station, handler, geometry = self.fixtures()
                if case == "missing": handler.stops.pop(5930638324)
                if case == "stop_position": handler.stops[5930638324]["tags"]["railway"] = "stop"
                if case == "operator": handler.stops[5930638324]["tags"]["operator"] = "다른 운영자"
                if case == "relation": handler.relations[0]["tags"]["name"] = "경강선: 부발 → 여주"
                if case == "member": handler.relations[0]["stops"] = []
                if case == "far": handler.stops[8298761367]["coordinate"] = [127.5, 37.27]
                if case == "geometry": geometry = SimpleNamespace(distance=lambda line, point: None)
                before = copy.deepcopy(station)
                stations = [station, copy.deepcopy(station)] if case == "duplicate" else [station]
                baseline.add_reviewed_station_membership(stations, handler, geometry)
                self.assertEqual(station, before)

    def test_generated_station_and_evidence_keep_existing_identity(self):
        stations = json.loads((ROOT / "public/data/stations.json").read_text(encoding="utf-8"))
        station, _, _ = self.fixtures()
        matching = [s for s in stations if s["id"] == station["id"]]
        self.assertEqual(matching, [{**station, "lineIds": ["korail-gyeonggang", "korail-jungbunaeryuk-line"]}])
        self.assertGreaterEqual(len(stations), 848)  # Regional additions preserve Bubal identity.
        evidence = json.loads((ROOT / "public/data/route-mapping-evidence.json").read_text(encoding="utf-8"))
        row = next(r for r in evidence["rows"] if r["lineId"] == "korail-jungbunaeryuk-line")
        self.assertLessEqual(row["stationDistancesM"][station["id"]], 300)


if __name__ == "__main__":
    unittest.main()
