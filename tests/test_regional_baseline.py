"""Regional physical facilities stay separate from evidenced passenger services."""
import copy
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_baseline as baseline
import build_obstacles
import build_roads
from rail_line_ledger import EXCLUDED_PLANS, public_lines


class RegionalBaselineTest(unittest.TestCase):
    def read(self, name):
        return json.loads((ROOT / "public/data" / name).read_text(encoding="utf-8"))

    def test_rail_and_reference_tiles_share_national_scope(self):
        coverage = self.read("coverage.json")
        self.assertEqual(coverage["bbox"], list(baseline.BBOX))
        self.assertEqual(coverage["referenceBbox"], coverage["bbox"])
        self.assertEqual(coverage["regionId"], "south-korea")
        self.assertNotIn("radialScope", coverage)
        self.assertEqual(build_obstacles.BBOX, baseline.REFERENCE_BBOX)
        self.assertEqual(build_roads.BBOX, baseline.REFERENCE_BBOX)
        self.assertEqual(self.read("roads/index.json")["bbox"], coverage["referenceBbox"])

    def test_numbered_services_have_regions_but_facilities_do_not_inherit_numbers(self):
        lines = {row["id"]: row for row in public_lines()}
        self.assertEqual((lines["seoul-metro-1"]["number"], lines["seoul-metro-1"]["regionName"]), ("1", "수도권"))
        self.assertEqual((lines["daejeon-metro-1"]["number"], lines["daejeon-metro-1"]["regionName"]), ("1", "대전"))
        for name in ("korail-gyeongbu", "korail-chungbuk-line", "korail-honam-line"):
            self.assertEqual(lines[name]["kind"], "infrastructure")
            self.assertNotIn("number", lines[name])
            self.assertNotIn("serviceId", lines[name])
        self.assertEqual(lines["gtx-a-north"]["serviceId"], "gtx-a")
        self.assertEqual(lines["gtx-a-suseo-dongtan"]["serviceId"], "gtx-a")
        self.assertNotEqual(lines["gtx-a-north"]["id"], lines["gtx-a-suseo-dongtan"]["id"])

    def test_national_city_station_counts_and_missing_donghae_stop_are_evidenced(self):
        stations = self.read("stations.json")
        expected = {"gwangju-metro-1": 20, "daegu-metro-1": 35, "daegu-metro-2": 29, "daegu-metro-3": 30, "korail-daegyeong": 8,
                    "busan-metro-1": 40, "busan-metro-2": 44, "busan-metro-3": 17, "busan-metro-4": 14, "busan-gimhae-lrt": 21, "korail-donghae-metro": 24, "yangsan-line": 7}
        for line, count in expected.items():
            self.assertEqual(len([s for s in stations if line in s["lineIds"]]), count, line)
        missing = next(s for s in stations if s["id"] == "osm-korail-donghae-metro-7461024100")
        self.assertEqual(missing["name"], "부산원동")
        self.assertIn("nttNo=7509", missing["nameSourceUrl"])

    def test_gtx_a_service_halves_share_identity_but_not_tracks_stations_or_endpoints(self):
        lines = {row["id"]: row for row in self.read("rail-lines.json")}
        tracks = {row["id"]: row for row in self.read("track-segments.json")}
        stations = self.read("stations.json")
        north, south = lines["gtx-a-north"], lines["gtx-a-suseo-dongtan"]
        self.assertEqual((north["serviceId"], south["serviceId"]), ("gtx-a", "gtx-a"))
        self.assertEqual((north["status"], south["status"]), ("operating", "operating"))
        self.assertFalse(set(north["trackSegmentIds"]) & set(south["trackSegmentIds"]))
        # 서울역~수서 연결은 공사 중 시설로 선로를 갖지 않아 두 계통을 잇는 근거가 되지 않는다.
        link = lines["gtx-a-seoul-south-link"]
        self.assertEqual((link["status"], link["kind"], link["trackSegmentIds"]), ("construction", "infrastructure", []))
        self.assertNotIn("serviceId", link)
        names = {}
        for station in stations:
            for line_id in ("gtx-a-north", "gtx-a-suseo-dongtan"):
                if line_id in station["lineIds"]:
                    names.setdefault(line_id, set()).add(station["name"])
        self.assertEqual(names["gtx-a-north"], {"운정중앙", "킨텍스", "대곡", "연신내", "서울역"})
        self.assertEqual(names["gtx-a-suseo-dongtan"], {"수서", "성남", "구성", "동탄"})
        self.assertFalse([s["id"] for s in stations if {"gtx-a-north", "gtx-a-suseo-dongtan"} <= set(s["lineIds"])])
        ends = lambda line: [tracks[t]["geometry"]["coordinates"][i] for t in line["trackSegmentIds"] for i in (0, -1)]
        # 경위도 0.05도(약 4~5km) 안에 두 계통의 선로 끝점이 없어야 한다. 서울역과 수서는 약 12km 떨어져 있다.
        gap = min(max(abs(a[0] - b[0]), abs(a[1] - b[1])) for a in ends(north) for b in ends(south))
        self.assertGreater(gap, 0.05)

    def test_unverified_conditional_plan_is_audited_and_absent_from_public_ledger(self):
        self.assertNotIn("seoul-line-9-phase-4-extra", {row["id"] for row in public_lines()})
        self.assertEqual([row["id"] for row in EXCLUDED_PLANS], ["seoul-line-9-phase-4-extra"])
        self.assertIn("현재 사업 상태", EXCLUDED_PLANS[0]["reason"])
        self.assertTrue(any(row["status"] == "concept" for row in public_lines()))

    def test_document_upload_path_is_not_treated_as_publication_date(self):
        for line in public_lines():
            if "20250805092141083.pdf" in line["sourceUrl"]:
                self.assertIsNone(line["sourceDate"])
                self.assertIn("2024-12", line["note"])
        self.assertIsNone(baseline.station_sources.KORAIL_FACILITY_STATIONS["백마고지"][1][2])

    def test_chungcheong_uses_existing_facilities_but_is_not_an_operating_service(self):
        line = next(row for row in public_lines() if row["id"] == "chungcheong-regional-phase-1")
        self.assertEqual(line["status"], "construction")
        self.assertEqual(line["trackSegmentIds"], [])
        self.assertIn("경부·호남선", line["note"])
        self.assertIn("기존선 활용", line["note"])

    def test_generated_regional_stations_have_explicit_shared_facilities(self):
        stations = {row["id"]: row for row in self.read("stations.json")}
        for station_id, expected in baseline.REGIONAL_SHARED_STATIONS.items():
            station = stations[station_id]
            self.assertEqual(station["lineIds"], [expected["owner"], expected["target"]])
            self.assertEqual(station["coordinate"], expected["coordinate"])
        for name in ("백마고지", "신탄리"):
            station = stations[f"kr15127532-korail-gyeongwon-line-{name}"]
            self.assertEqual(station["lineIds"], ["korail-gyeongwon-line"])
            self.assertNotIn("seoul-metro-1", station["lineIds"])

    def test_shared_membership_rejects_wrong_source_node_and_track_without_mutation(self):
        station_id, expected = next(iter(baseline.REGIONAL_SHARED_STATIONS.items()))
        station = {"id": station_id, "name": expected["name"], "lineIds": [expected["owner"]],
                   "coordinate": expected["coordinate"], "sourceName": "국가철도공단",
                   "sourceUrl": "https://www.data.go.kr/data/15067652/fileData.do", "sourceDate": "2025-07-11"}
        node = {"name": "충주", "coordinate": [127.908068, 36.975257],
                "tags": {"railway": "station", "public_transport": "station", "train": "yes", "operator": "한국철도공사"}}
        for case in ("source", "node", "track"):
            candidate = copy.deepcopy(station)
            handler = SimpleNamespace(stops={expected["node"]: copy.deepcopy(node)})
            geometry = SimpleNamespace(distance=lambda line, point: 20)
            if case == "source": candidate["sourceUrl"] = "https://example.com/wrong"
            if case == "node": handler.stops[expected["node"]]["tags"]["train"] = "no"
            if case == "track": geometry = SimpleNamespace(distance=lambda line, point: None)
            before = copy.deepcopy(candidate)
            with self.assertRaises(ValueError):
                baseline.add_regional_shared_membership([candidate], handler, geometry)
            self.assertEqual(candidate, before)

    def test_seodaejeon_uses_reviewed_korail_coordinate_and_preserves_identity(self):
        station = next(row for row in self.read("stations.json") if row["id"] == "kr15067652-korail-honam-line-서대전")
        self.assertEqual(station["coordinate"], [127.403318, 36.322641])
        self.assertEqual(station["sourceUrl"], "https://www.data.go.kr/data/15127532/fileData.do")
        corrections = self.read("route-mapping-evidence.json")["stationAnomalies"]
        row = next(row for row in corrections if row["stationId"] == station["id"])
        self.assertEqual(row["officialCoordinate"], [127.401657, 36.326388])
        self.assertEqual(row["correctedCoordinate"], station["coordinate"])


if __name__ == "__main__":
    unittest.main()
