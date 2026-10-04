"""Facility-name matches remain candidate evidence, not public ownership."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from audit_facility_line_candidates import _boundary_trim_membership, _index_evidence_rows, build_report, write_reports
from route_classifier import facility_lines


class FacilityLineCandidatesTest(unittest.TestCase):
    def test_exact_name_and_ref_rule_returns_a_candidate_line(self):
        self.assertEqual(facility_lines("호남선", "304"), ["korail-honam-line"])

    def test_committed_report_is_reproducible_and_does_not_assign_ownership(self):
        generated = build_report(ROOT)
        committed = json.loads((ROOT / "docs/audit/facility-line-candidates.json").read_text(encoding="utf-8"))
        self.assertEqual(generated, committed)
        summary = generated["summary"]
        self.assertEqual(summary["pendingTrackCount"], 546)
        self.assertEqual(summary["candidateTrackCount"], 175)
        self.assertEqual(summary["ordinaryCandidateCount"], 0)
        self.assertEqual(summary["boundaryTrimRemovedCandidateCount"], 162)
        self.assertEqual(summary["boundaryTrimSplitCandidateCount"], 13)
        self.assertTrue(all("assignedLineId" not in row for row in generated["candidates"]))
        self.assertTrue(all(row["candidateLineIds"] for row in generated["candidates"]))

    def test_boundary_split_candidates_remain_outside_public_ownership(self):
        report = build_report(ROOT)
        split_rows = [row for row in report["candidates"] if row["segmentKind"] == "boundary_trim_split"]
        self.assertEqual(len(split_rows), 13)
        for row in split_rows:
            self.assertTrue(set(row["candidateLineIds"]) & set(row["sameWayMappedLineIds"]))
            self.assertTrue(set(row["candidateLineIds"]) & set(row["boundaryTrimLineIds"]))

    def test_removed_candidate_tracks_are_supported_by_boundary_trim_evidence(self):
        report = build_report(ROOT)
        removed_rows = [row for row in report["candidates"] if row["segmentKind"] == "boundary_trim_removed"]
        self.assertEqual(len(removed_rows), 162)
        for row in removed_rows:
            self.assertTrue(set(row["candidateLineIds"]) & set(row["boundaryTrimLineIds"]))

    def test_duplicate_or_category_mismatched_raw_evidence_is_rejected(self):
        selected = {"osm-way-1-0": {"category": "unresolved"}}
        row = {"trackId": "osm-way-1-0", "category": "unresolved"}
        with self.assertRaisesRegex(ValueError, "duplicate"):
            _index_evidence_rows([row, row], selected)
        with self.assertRaisesRegex(ValueError, "category/track"):
            _index_evidence_rows([{**row, "category": "non_public"}], selected)

    def test_identical_output_paths_are_rejected_without_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "audit-output"
            destination.write_text("preserve", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "separate files"):
                write_reports(destination, destination, ROOT)
            self.assertEqual(destination.read_text(encoding="utf-8"), "preserve")

    def test_boundary_trim_track_ids_must_be_arrays(self):
        row = {"lineId": "line-a", "sourceDate": "2026-09-28", "boundaryTrim": {}}
        for field in ("removedTrackIds", "splitTrackIds"):
            with self.subTest(field=field):
                evidence = {"rows": [{**row, "boundaryTrim": {field: "osm-way-1-0"}}]}
                with self.assertRaisesRegex(ValueError, "must be lists"):
                    _boundary_trim_membership(evidence, {"line-a": {"id": "line-a"}})


if __name__ == "__main__":
    unittest.main()
