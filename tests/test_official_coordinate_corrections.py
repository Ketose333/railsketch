"""Reviewed facility-specific official coordinates must preserve station identity."""

import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_baseline
import station_sources


class OfficialCoordinateCorrectionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tracks = json.loads((ROOT / "public/data/track-segments.json").read_text(encoding="utf-8"))
        lines = json.loads((ROOT / "public/data/rail-lines.json").read_text(encoding="utf-8"))
        cls.geometry = build_baseline.LineGeometry(tracks, {line["id"]: set(line["trackSegmentIds"]) for line in lines})

    def fixtures(self, name="용답", code="244"):
        rejected = {"217": [127.103738, 37.520731], "245": [127.056348, 37.56147], "244": [126.977863, 37.566412]}
        base = {"lineId": "seoul-metro-2", "name": name, "code": code, "coordinate": rejected[code],
                "datasetId": 15099316, "sourceName": "서울교통공사",
                "sourceUrl": station_sources.DATA_GO.format(15099316), "sourceDate": "2025-08-14"}
        candidate = {**base, "code": None, "datasetId": 15041301, "sourceName": station_sources.KR,
                     "sourceUrl": station_sources.DATA_GO.format(15041301), "sourceDate": "2025-12-30",
                     "coordinate": build_baseline.OFFICIAL_COORDINATE_CORRECTIONS[(base["lineId"], name, code)]}
        fallback = {"217": [127.086433, 37.511548], "245": [127.047421, 37.569282],
                    "244": [127.051012, 37.561725]}[code]
        class Handler:
            stops = {1: {"name": name, "coordinate": fallback}}
            relations = [{"tags": {"route": "subway", "ref": "2", "name": "서울 지하철 2호선: 내선순환"}, "stops": [1]}]
        return base, candidate, Handler()

    def test_three_reviewed_stations_keep_ids_and_use_same_line_official_source(self):
        for (_, name, code), point in build_baseline.OFFICIAL_COORDINATE_CORRECTIONS.items():
            with self.subTest(name=name):
                base, candidate, handler = self.fixtures(name, code)
                stations, anomalies = build_baseline.build_stations([base, candidate], handler, self.geometry, extra_stops={})
                self.assertEqual(len(stations), 1)
                self.assertEqual(stations[0], {"id": f"seoul-metro-2-{code}", "name": name,
                                             "lineIds": ["seoul-metro-2"], "coordinate": point,
                                             "sourceName": station_sources.KR, "sourceUrl": candidate["sourceUrl"],
                                             "sourceDate": "2025-12-30"})
                self.assertLessEqual(self.geometry.distance("seoul-metro-2", point), 300)
                self.assertEqual(anomalies[0]["officialCoordinate"], base["coordinate"])
                self.assertEqual(anomalies[0]["correctedCoordinate"], point)
                self.assertEqual(anomalies[0]["resolution"], "official dataset 15041301")

    def test_generated_data_preserves_reviewed_corrections_and_original_anomalies(self):
        stations = {s["id"]: s for s in json.loads((ROOT / "public/data/stations.json").read_text(encoding="utf-8"))}
        evidence = json.loads((ROOT / "public/data/route-mapping-evidence.json").read_text(encoding="utf-8"))
        anomalies = {a["stationId"]: a for a in evidence["stationAnomalies"]}
        for (line_id, name, code), coordinate in build_baseline.OFFICIAL_COORDINATE_CORRECTIONS.items():
            station_id = f"{line_id}-{code}"
            with self.subTest(station_id=station_id):
                self.assertEqual(stations[station_id]["coordinate"], coordinate)
                self.assertEqual(stations[station_id]["name"], name)
                self.assertEqual(stations[station_id]["lineIds"], [line_id])
                self.assertEqual(stations[station_id]["sourceName"], station_sources.KR)
                self.assertEqual(stations[station_id]["sourceUrl"], station_sources.DATA_GO.format(15041301))
                self.assertEqual(stations[station_id]["sourceDate"], "2025-12-30")
                self.assertEqual(anomalies[station_id]["resolution"], "official dataset 15041301")
                self.assertEqual(anomalies[station_id]["correctedCoordinate"], coordinate)
                self.assertNotEqual(anomalies[station_id]["officialCoordinate"], coordinate)

    def test_missing_mismatched_or_other_facility_records_keep_osm_fallback(self):
        base, candidate, handler = self.fixtures()
        cases = [[], [{**candidate, "coordinate": [127.05, 37.56]}],
                 [{**candidate, "lineId": "seoul-metro-1"}],
                 [{**candidate, "datasetId": 15041302}],
                 [{**candidate, "sourceDate": "2024-01-01"}],
                 [candidate, candidate]]
        for rows in cases:
            with self.subTest(rows=rows):
                stations, anomalies = build_baseline.build_stations([base, *rows], handler, self.geometry, extra_stops={})
                station = next(s for s in stations if s["id"] == "seoul-metro-2-244")
                self.assertEqual(station["coordinate"], handler.stops[1]["coordinate"])
                self.assertEqual(station["sourceName"], build_baseline.OSM_NAME)
                self.assertEqual(anomalies[0]["resolution"], "OSM node 1")

    def test_correction_needs_same_line_osm_match_and_known_nearby_tracks(self):
        base, candidate, handler = self.fixtures()
        handler.relations = []
        stations, anomalies = build_baseline.build_stations([base, candidate], handler, self.geometry, extra_stops={})
        self.assertIsNone(stations[0]["coordinate"])
        self.assertEqual(anomalies[0]["resolution"], "coordinate:null")
        base, candidate, handler = self.fixtures()
        class UnknownGeometry:
            def distance(self, line_id, coordinate):
                return None
        stations, _ = build_baseline.build_stations([base, candidate], handler, UnknownGeometry(), extra_stops={})
        self.assertIsNone(stations[0]["coordinate"])

    def test_reviewed_point_far_from_matching_stop_does_not_replace_osm(self):
        base, candidate, handler = self.fixtures()
        # A plausible same-line stop farther than the reviewed 100 m tolerance.
        handler.stops[1]["coordinate"] = [127.049879, 37.562766]
        class NearbyGeometry:
            def distance(self, line_id, coordinate):
                return 0
        stations, anomalies = build_baseline.build_stations([base, candidate], handler, NearbyGeometry(), extra_stops={})
        self.assertEqual(stations[0]["coordinate"], handler.stops[1]["coordinate"])
        self.assertEqual(anomalies[0]["resolution"], "OSM node 1")


if __name__ == "__main__":
    unittest.main()
