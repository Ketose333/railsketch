"""Regression tests for railway ways that carry only a Korean name (#33)."""

import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_unassigned_tracks
import build_baseline


def way(way_id, tags, coordinates=((127.1, 36.8), (127.101, 36.801))):
    return SimpleNamespace(id=way_id, tags={"railway": "rail", **tags},
                           nodes=[SimpleNamespace(lon=x, lat=y) for x, y in coordinates])


class KoreanTrackNameTest(unittest.TestCase):
    def collect(self, tags):
        baseline = build_baseline.OsmHandler()
        audit = audit_unassigned_tracks.Handler({1})
        item = way(1, tags)
        baseline.way(item)
        audit.way(item)
        return baseline, audit

    def test_korean_only_name_maps_existing_facility(self):
        baseline, _ = self.collect({"name:ko": "경부고속선"})
        tracks = [{"id": "w1", "osmWayId": 1}]
        mapped, evidence = build_baseline.map_lines(baseline, tracks)
        self.assertEqual(dict(mapped), {"kr-gyeongbu-high-speed": {"w1"}})
        self.assertEqual(evidence["kr-gyeongbu-high-speed"]["osmWayNames"], {"경부고속선"})

    def test_original_name_wins_over_conflicting_korean_name(self):
        baseline, audit = self.collect({"name": "미등록 시설", "name:ko": "경부고속선"})
        mapped, _ = build_baseline.map_lines(baseline, [{"id": "w1", "osmWayId": 1}])
        self.assertEqual(dict(mapped), {})
        self.assertEqual(baseline.ways[1]["name"], "미등록 시설")
        category, reason = audit_unassigned_tracks.classify(audit.tags[1], [], ["kr-gyeongbu-high-speed"])
        self.assertEqual(category, "unresolved")
        self.assertIn("미등록 시설", reason)

    def test_unknown_or_passenger_name_does_not_invent_facility(self):
        for tags in ({"name:ko": "미등록 시설"}, {"name:ko": "서울 지하철 7호선"},
                     {"name:en": "Gyeongbu HSL"}):
            with self.subTest(tags=tags):
                baseline, _ = self.collect(tags)
                mapped, _ = build_baseline.map_lines(baseline, [{"id": "w1", "osmWayId": 1}])
                self.assertEqual(dict(mapped), {})

    def test_fallback_does_not_bypass_facility_ref_requirement(self):
        for ref, expected in ((None, {}), ("201", {"korail-gangneung-line": {"w1"}})):
            with self.subTest(ref=ref):
                baseline, _ = self.collect({"name:ko": "경강선", "ref": ref})
                mapped, _ = build_baseline.map_lines(baseline, [{"id": "w1", "osmWayId": 1}])
                self.assertEqual(dict(mapped), expected)

    def test_audit_preserves_original_tags_and_uses_same_name(self):
        baseline, audit = self.collect({"name:ko": "미등록 시설"})
        self.assertNotIn("name", audit.tags[1])
        self.assertEqual(audit.tags[1]["name:ko"], baseline.ways[1]["name"])
        category, reason = audit_unassigned_tracks.classify(audit.tags[1], [], ["kr-gyeongbu-high-speed"])
        self.assertEqual(category, "unresolved")
        self.assertIn("미등록 시설", reason)
        # Existing named-facility and service precedence stay identical.
        self.assertEqual(audit_unassigned_tracks.classify({"name:ko": "수색직결선"}, [], [])[0], "connector")
        self.assertEqual(audit_unassigned_tracks.classify({"name:ko": "수색직결선", "service": "yard"}, [], [])[0], "facility_track")

    def test_all_nine_pinned_way_segments_use_exact_facility_rule(self):
        tracks = json.loads((ROOT / "public/data/track-segments.json").read_text(encoding="utf-8"))
        selected = [track for track in tracks if 494574866 <= track["osmWayId"] <= 494574874]
        self.assertEqual({track["osmWayId"] for track in selected}, set(range(494574866, 494574875)))
        self.assertEqual(len(selected), 9)
        baseline = build_baseline.OsmHandler()
        for track in selected:
            baseline.way(way(track["osmWayId"], {"name:ko": "경부고속선", "usage": "main"},
                             track["geometry"]["coordinates"]))
        mapped, _ = build_baseline.map_lines(baseline, selected)
        self.assertEqual(dict(mapped), {"kr-gyeongbu-high-speed": {track["id"] for track in selected}})

    def test_committed_baseline_contains_nine_korean_named_segments(self):
        lines = json.loads((ROOT / "public/data/rail-lines.json").read_text(encoding="utf-8"))
        facility = next(line for line in lines if line["id"] == "kr-gyeongbu-high-speed")
        expected = {f"osm-way-{way_id}-0" for way_id in range(494574866, 494574875)}
        self.assertTrue(expected <= set(facility["trackSegmentIds"]))
        report = json.loads((ROOT / "docs/audit/unassigned-tracks.json").read_text(encoding="utf-8"))
        self.assertFalse(expected & {row["trackId"] for row in report["rows"]})

    def test_unregistered_korean_named_spur_stays_unassigned(self):
        lines = json.loads((ROOT / "public/data/rail-lines.json").read_text(encoding="utf-8"))
        track_id = "osm-way-563717299-0"
        self.assertFalse(any(track_id in line["trackSegmentIds"] for line in lines))
        report = json.loads((ROOT / "docs/audit/unassigned-tracks.json").read_text(encoding="utf-8"))
        row = next(row for row in report["rows"] if row["trackId"] == track_id)
        self.assertEqual(row["tags"]["name:ko"], "숙성기지선")
        self.assertNotIn("name", row["tags"])
        self.assertEqual(row["tags"]["service"], "spur")
        self.assertEqual(row["category"], "facility_track")


if __name__ == "__main__":
    unittest.main()
