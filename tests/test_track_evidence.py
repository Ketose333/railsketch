"""Raw node evidence must not become an inferred public segment connection."""
import copy
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_track_evidence as evidence
import audit_unassigned_tracks as audit_tool


class TrackEvidenceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lines, cls.tracks, cls.audit = [json.loads((ROOT / path).read_text(encoding="utf-8")) for path in evidence.INPUTS]

    def fixture(self):
        # The public geometries overlap; only raw node references can connect.
        tracks = {f"osm-way-{wid}-0": {"id": f"osm-way-{wid}-0", "osmWayId": wid,
                    "geometry": {"coordinates": [[127, 37], [127.001, 37]]}} for wid in (11, 12)}
        owners = {"osm-way-12-0": ["line-b", "line-a"]}
        tags = {"railway": "rail", "name": "9호선"}
        category, reason = audit_tool.classify(tags, [], ["line-a", "line-b"])
        selected = [{"trackId": "osm-way-11-0", "osmWayId": 11, "category": category,
                     "reason": reason, "tags": tags, "nearLines": ["line-a", "line-b"]}]
        ways = {11: {"tags": tags, "nodes": [1, 2]}, 12: {"tags": {"railway": "rail"}, "nodes": [2, 3]}}
        return selected, tracks, owners, ways, {}

    def test_exact_shared_node_preserves_multiple_owners_and_unverified_scope(self):
        row = evidence.build_rows(*self.fixture())[0]
        self.assertEqual(row["sharedMappedWays"], [{"osmWayId": 12, "sharedNodeIds": [2], "owners": [
            {"lineId": "line-a", "trackSegmentIds": ["osm-way-12-0"]},
            {"lineId": "line-b", "trackSegmentIds": ["osm-way-12-0"]}]}])
        self.assertEqual(row["raw_way_scope"], evidence.RAW_SCOPE)
        self.assertIs(row["segment_connection_unverified"], True)
        self.assertNotIn("assignedLineId", row)

    def test_coordinate_overlap_without_shared_node_is_not_connection(self):
        selected, tracks, owners, ways, relations = self.fixture()
        ways[11]["nodes"] = [8, 9]
        row = evidence.build_rows(selected, tracks, owners, ways, relations)[0]
        self.assertEqual(row["sharedMappedWays"], [])
        self.assertEqual(row["category"], selected[0]["category"])

    def test_missing_way_and_stale_tags_relation_or_adjacency_fail(self):
        for case in ("way", "tags", "relations", "near", "category"):
            with self.subTest(case=case):
                selected, tracks, owners, ways, relations = self.fixture()
                if case == "way": ways.pop(12)
                if case == "tags": ways[11]["tags"] = {"railway": "rail", "name": "다른선"}
                if case == "relations": relations[11] = [{"id": 44, "route": "train", "ref": None, "name": "다른선", "memberRoles": [""]}]
                if case == "near": selected[0]["nearLines"] = []
                if case == "category": selected[0]["category"] = "unresolved"
                with self.assertRaises(ValueError): evidence.build_rows(selected, tracks, owners, ways, relations)

    def test_baseline_partition_scope_and_way_identity_must_match(self):
        selected, _, _ = evidence.validate_inputs(self.tracks, self.lines, self.audit)
        self.assertEqual(len(selected), 1145)
        self.assertEqual(Counter(row["category"] for row in selected),
                         {"unresolved": 787, "unnamed_adjacent_to_mapped": 317, "existing_line_residual": 41})
        for case in ("missing", "way", "source", "counts", "mapped", "duplicate", "scope"):
            with self.subTest(case=case):
                tracks, lines, audit = copy.deepcopy((self.tracks, self.lines, self.audit))
                if case == "missing": audit["rows"].pop()
                if case == "way": audit["rows"][0]["osmWayId"] = -1
                if case == "source": audit["sourceDate"] = "2025-01-01"
                if case == "counts": audit["counts"]["unresolved"] += 1
                if case == "mapped": lines[0]["trackSegmentIds"].append("osm-way-99999999999-0")
                if case == "duplicate": tracks.append(tracks[0])
                if case == "scope":
                    row = next(r for r in audit["rows"] if r["category"] == "unresolved")
                    row["category"] = "non_public"
                    audit["counts"]["unresolved"] -= 1
                    audit["counts"]["non_public"] += 1
                with self.assertRaises(ValueError): evidence.validate_inputs(tracks, lines, audit)

    def test_small_osm_filter_copies_roles_ref_tags_and_rejects_missing_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sample.osm"
            path.write_text('<osm version="0.6"><way id="11"><nd ref="1"/><nd ref="2"/><tag k="railway" v="rail"/>'
                            '<tag k="name:ko" v="시험선"/></way><way id="12"><nd ref="2"/><nd ref="3"/>'
                            '<tag k="railway" v="rail"/></way><relation id="44"><member type="way" ref="11" role="forward"/>'
                            '<member type="way" ref="11" role="backward"/><tag k="route" v="train"/>'
                            '<tag k="name" v="시험운행"/><tag k="ref" v="204"/></relation></osm>', encoding="utf-8")
            ways, relations = evidence.extract_raw(path, {11, 12}, {11})
            self.assertEqual(ways[11]["nodes"], [1, 2])
            self.assertEqual(ways[11]["tags"]["name:ko"], "시험선")
            self.assertEqual(relations[11], [{"id": 44, "route": "train", "ref": "204", "name": "시험운행",
                                             "memberRoles": ["backward", "forward"]}])
            with self.assertRaises(ValueError): evidence.extract_raw(path, {11, 12, 13}, {11})

    def test_hash_failure_or_stale_report_does_not_overwrite_output(self):
        with tempfile.TemporaryDirectory() as directory:
            osm = Path(directory) / "incorrect.osm.pbf"
            osm.write_bytes(b"incorrect source")
            output = Path(directory) / "report.json"
            output.write_text("previous report", encoding="utf-8")
            with self.assertRaises(ValueError): evidence.write_report(osm, output)
            self.assertEqual(output.read_text(encoding="utf-8"), "previous report")
            with patch.object(evidence, "report", side_effect=ValueError("stale audit")):
                with self.assertRaises(ValueError): evidence.write_report(osm, output)
            self.assertEqual(output.read_text(encoding="utf-8"), "previous report")

    def test_output_cannot_overwrite_baseline_or_existing_classification(self):
        for path in evidence.INPUTS:
            with self.subTest(path=path), self.assertRaises(ValueError):
                evidence.write_report(Path("unused"), ROOT / path)

    def test_source_same_path_and_hardlink_are_rejected_before_extraction(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "source.osm.pbf"
            source.write_bytes(b"source must remain intact")
            linked = Path(directory) / "linked.json"
            os.link(source, linked)
            for output in (source, linked):
                with self.subTest(output=output.name), patch.object(evidence, "report") as report:
                    with self.assertRaisesRegex(ValueError, "OSM source"):
                        evidence.write_report(source, output)
                    report.assert_not_called()
                self.assertEqual(source.read_bytes(), b"source must remain intact")
                self.assertEqual(output.read_bytes(), b"source must remain intact")

    def test_render_is_deterministic_under_input_dictionary_order(self):
        fixture = self.fixture()
        a = evidence.build_rows(*fixture)
        selected, tracks, owners, ways, relations = fixture
        b = evidence.build_rows(list(reversed(selected)), dict(reversed(list(tracks.items()))),
                                {k: list(reversed(v)) for k, v in owners.items()}, dict(reversed(list(ways.items()))), relations)
        self.assertEqual(json.dumps(a, sort_keys=True), json.dumps(b, sort_keys=True))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "report.json"
            with patch.object(evidence, "report", return_value={"rows": a}):
                evidence.write_report(Path("unused"), path)
                first = path.read_bytes()
                evidence.write_report(Path("unused"), path)
            self.assertEqual(first, path.read_bytes())

    def test_input_json_hash_normalizes_eol_without_changing_source_files(self):
        with tempfile.TemporaryDirectory() as directory:
            lf, crlf = Path(directory) / "lf.json", Path(directory) / "crlf.json"
            original = b'{"name":"example", "escaped":"\\r\\n"}\n'
            lf.write_bytes(original)
            crlf.write_bytes(original.replace(b"\n", b"\r\n"))
            before = (lf.read_bytes(), crlf.read_bytes())
            self.assertEqual(evidence.input_digest(before[0]), evidence.input_digest(before[1]))
            self.assertEqual(evidence.input_digest(before[0]), hashlib.sha256(original).hexdigest())
            self.assertNotEqual(evidence.input_digest(before[0]), evidence.input_digest(original.replace(b"example", b"other")))
            self.assertEqual((lf.read_bytes(), crlf.read_bytes()), before)

    def test_committed_evidence_covers_all_regional_pending_tracks_and_current_input_hashes(self):
        result = json.loads((ROOT / "docs/audit/track-evidence.json").read_text(encoding="utf-8"))
        selected, by_track, owners = evidence.validate_inputs(self.tracks, self.lines, self.audit)
        audited = {row["trackId"]: row for row in selected}
        self.assertEqual({r["trackId"] for r in result["rows"]}, {r["trackId"] for r in selected})
        self.assertEqual(Counter(r["category"] for r in result["rows"]), evidence.TARGET_COUNTS)
        self.assertEqual(len(result["rows"]), 1145)
        self.assertEqual(result["osmSha256"], evidence.OSM_SHA)
        self.assertEqual(result["sourceDate"], evidence.OSM_DATE)
        self.assertEqual(result["inputHashEncoding"], evidence.INPUT_HASH_ENCODING)
        self.assertTrue(all(row["segment_connection_unverified"] for row in result["rows"]))
        for name in evidence.INPUTS:
            self.assertEqual(result["inputSha256"][name], evidence.input_digest((ROOT / name).read_bytes()))
        for row in result["rows"]:
            self.assertEqual(row["raw_way_scope"], evidence.RAW_SCOPE)
            self.assertEqual({k: v for k, v in row["rawWayTags"].items() if k in evidence.AUDIT_TAGS},
                             audited[row["trackId"]]["tags"])
            self.assertEqual(sorted({(r["id"], r["name"] or "") for r in row["routeRelations"]}),
                             sorted(tuple(r) for r in audited[row["trackId"]].get("relations", [])))
            for shared in row["sharedMappedWays"]:
                self.assertTrue(set(shared["sharedNodeIds"]) <= set(row["rawNodeIds"]))
                for owner in shared["owners"]:
                    for track_id in owner["trackSegmentIds"]:
                        self.assertIn(owner["lineId"], owners[track_id])
                        self.assertEqual(shared["osmWayId"], by_track[track_id]["osmWayId"])


if __name__ == "__main__":
    unittest.main()
