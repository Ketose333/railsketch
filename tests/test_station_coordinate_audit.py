import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from audit_station_coordinates import (
    ROUTE_EVIDENCE_PATH,
    STATIONS_PATH,
    _coordinate_status,
    _distance_m,
    _index_official_records,
    _candidate_rows,
    _source_row_matches,
    build_report,
)


class StationCoordinateAuditTest(unittest.TestCase):
    def test_coordinate_status_rejects_out_of_range_and_missing_values(self):
        self.assertEqual(_coordinate_status(None), "missing")
        self.assertEqual(_coordinate_status([126.9, 37650709]), "out_of_range")
        self.assertEqual(_coordinate_status([126.9]), "malformed")
        self.assertEqual(_coordinate_status([126.9, 37.5]), "valid")

    def test_haversine_distance_is_only_computed_for_valid_points(self):
        self.assertIsNone(_distance_m([126.9, 37650709], [126.9, 37.5]))
        self.assertEqual(_distance_m([127.0, 37.0], [127.0, 37.0]), 0)
        self.assertGreater(_distance_m([127.0, 37.0], [127.001, 37.0]), 80)

    def test_candidate_match_requires_same_line_and_normalized_name(self):
        official = [
            {"lineId": "line-a", "name": "가역", "datasetId": 1, "coordinate": [127.0, 37.0],
             "sourceName": "공식", "sourceUrl": "https://www.data.go.kr/data/1/fileData.do", "sourceDate": "2026-01-01"},
            {"lineId": "line-b", "name": "가", "datasetId": 2, "coordinate": [127.1, 37.1],
             "sourceName": "공식", "sourceUrl": "https://www.data.go.kr/data/2/fileData.do", "sourceDate": "2026-01-01"},
        ]
        station = {"name": "가", "lineIds": ["line-a"]}
        self.assertEqual(len(_candidate_rows(station, _index_official_records(official))), 1)

    def test_anomaly_source_verification_rejects_noncanonical_hosts(self):
        record = {
            "lineId": "line-a", "name": "가역", "datasetId": 1, "coordinate": [127.0, 37.0],
            "sourceName": "공식", "sourceUrl": "https://www.data.go.kr/data/1/fileData.do", "sourceDate": "2026-01-01",
        }
        anomaly = {
            "lineId": "line-a", "name": "가역", "officialCoordinate": [127.0, 37.0],
            "officialSource": "https://evil.example/data/1/fileData.do",
        }
        self.assertEqual(_source_row_matches(anomaly, [record], "officialCoordinate"), [])

    def test_report_compares_all_rows_and_verifies_anomaly_source(self):
        official = {
            "lineId": "line-a", "name": "가역", "datasetId": 1, "coordinate": [127.0, 37.0],
            "sourceName": "공식", "sourceUrl": "https://www.data.go.kr/data/1/fileData.do", "sourceDate": "2026-01-01",
        }
        station_rows = [
            {"id": "osm-1", "name": "가", "lineIds": ["line-a"], "coordinate": [127.001, 37.0],
             "sourceName": "OpenStreetMap contributors / Geofabrik", "sourceUrl": "osm", "sourceDate": "2026-09-28"},
            {"id": "osm-2", "name": "나", "lineIds": ["line-a"], "coordinate": [127.0, 37.0],
             "sourceName": "OpenStreetMap contributors / Geofabrik", "sourceUrl": "osm", "sourceDate": "2026-09-28"},
        ]
        anomaly = {"stationId": "osm-1", "name": "가역", "lineId": "line-a", "officialCoordinate": [127.0, 37.0],
                   "officialSource": "https://www.data.go.kr/data/1/fileData.do", "resolution": "OSM node 10"}
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "public/data").mkdir(parents=True)
            (root / STATIONS_PATH).write_text(json.dumps(station_rows), encoding="utf-8")
            (root / ROUTE_EVIDENCE_PATH).write_text(json.dumps({"stationAnomalies": [anomaly]}), encoding="utf-8")
            report = build_report(root, [official])

        self.assertEqual(report["summary"]["osmSourcedStationCount"], 2)
        self.assertEqual(report["summary"]["sameLineNormalizedNameCandidateStationCount"], 1)
        self.assertEqual(report["summary"]["noSameLineNameSourceStationCount"], 1)
        self.assertEqual(report["summary"]["candidateCoordinateWithin300MOfOsmPointStationCount"], 1)
        self.assertTrue(report["officialCoordinateAnomalies"][0]["officialSourceRowVerified"])


if __name__ == "__main__":
    unittest.main()
