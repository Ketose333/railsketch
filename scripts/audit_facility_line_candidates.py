"""Summarize exact ledger-name matches in the pinned pending-track evidence.

The output is an investigation aid only. Candidate matches do not alter public
line ownership or establish that a track is in passenger operation.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import tempfile

import audit_track_evidence as evidence_tool
from build_baseline import OSM_DATE, OSM_SHA
from line_track_corrections import SPLIT_INDEX_OFFSET
from route_classifier import facility_lines, railway_way_name

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE_PATH = "docs/audit/track-evidence.json"
LINE_EVIDENCE_PATH = "public/data/route-mapping-evidence.json"
CATEGORY_ORDER = ("unresolved", "unnamed_adjacent_to_mapped", "existing_line_residual")


def _index_evidence_rows(rows, selected_by_id):
    if not isinstance(rows, list):
        raise ValueError("Pinned raw evidence rows must be a list")
    indexed = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Pinned raw evidence contains a malformed row")
        track_id = row.get("trackId")
        if not isinstance(track_id, str) or track_id in indexed:
            raise ValueError("Pinned raw evidence has an invalid or duplicate track id")
        selected = selected_by_id.get(track_id)
        if selected is None or row.get("category") != selected["category"]:
            raise ValueError(f"Pinned raw evidence category/track differs from the pending audit: {track_id}")
        indexed[track_id] = row
    if set(indexed) != set(selected_by_id):
        raise ValueError("Pinned raw evidence does not cover the pending-track partition")
    if Counter(row["category"] for row in indexed.values()) != evidence_tool.TARGET_COUNTS:
        raise ValueError("Pinned raw evidence category counts are stale")
    return indexed


def _boundary_trim_membership(line_evidence, line_by_id):
    rows = line_evidence.get("rows")
    if not isinstance(rows, list):
        raise ValueError("Route mapping evidence rows must be a list")
    removed_by_line = defaultdict(set)
    split_by_line = defaultdict(set)
    seen_lines = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Route mapping evidence contains a malformed row")
        line_id = row.get("lineId")
        if (not isinstance(line_id, str) or line_id not in line_by_id or line_id in seen_lines
                or row.get("sourceDate") != OSM_DATE):
            raise ValueError("Route mapping evidence line id/date is invalid or duplicated")
        seen_lines.add(line_id)
        trim = row.get("boundaryTrim", {})
        if not isinstance(trim, dict):
            raise ValueError(f"Malformed boundary trim evidence: {line_id}")
        removed_track_ids = trim.get("removedTrackIds", [])
        split_track_ids = trim.get("splitTrackIds", [])
        if not isinstance(removed_track_ids, list) or not isinstance(split_track_ids, list):
            raise ValueError(f"Boundary trim track ids must be lists: {line_id}")
        for track_id in removed_track_ids:
            if not isinstance(track_id, str) or track_id in removed_by_line[line_id]:
                raise ValueError(f"Invalid or duplicate removed track id in boundary evidence: {line_id}")
            removed_by_line[line_id].add(track_id)
        for track_id in split_track_ids:
            if not isinstance(track_id, str) or track_id in split_by_line[line_id]:
                raise ValueError(f"Invalid or duplicate split parent id in boundary evidence: {line_id}")
            split_by_line[line_id].add(track_id)
    if not seen_lines:
        raise ValueError("Route mapping evidence has no line rows")
    return removed_by_line, split_by_line


def _candidate_segment_kind(track_id, candidate_line_ids, removed_by_line, split_by_line):
    try:
        prefix, raw_index = track_id.rsplit("-", 1)
        index = int(raw_index)
    except (IndexError, ValueError) as error:
        raise ValueError(f"Invalid track segment id: {track_id}") from error
    if index >= SPLIT_INDEX_OFFSET:
        parent_id = f"{prefix}-{index - SPLIT_INDEX_OFFSET}"
        trim_line_ids = {line_id for line_id, ids in split_by_line.items() if parent_id in ids}
        kind = "boundary_trim_split"
        if not trim_line_ids:
            raise ValueError(f"Split track has no matching boundary trim evidence: {track_id}")
    else:
        trim_line_ids = {line_id for line_id, ids in removed_by_line.items() if track_id in ids}
        kind = "boundary_trim_removed" if trim_line_ids else "ordinary"
    if trim_line_ids and not (trim_line_ids & set(candidate_line_ids)):
        raise ValueError(f"Boundary trim line does not match facility candidate: {track_id}")
    return kind, sorted(trim_line_ids)


def build_report(root=ROOT):
    root = Path(root)
    contents = {name: (root / name).read_bytes() for name in evidence_tool.INPUTS}
    lines, tracks, audit = [json.loads(contents[name]) for name in evidence_tool.INPUTS]
    selected, by_track, owners = evidence_tool.validate_inputs(tracks, lines, audit)

    evidence_path = root / EVIDENCE_PATH
    evidence_bytes = evidence_path.read_bytes()
    raw_evidence = json.loads(evidence_bytes)
    line_evidence_path = root / LINE_EVIDENCE_PATH
    line_evidence_bytes = line_evidence_path.read_bytes()
    line_evidence = json.loads(line_evidence_bytes)
    if (raw_evidence.get("osmSha256") != OSM_SHA or raw_evidence.get("sourceDate") != OSM_DATE
            or raw_evidence.get("targetCounts") != evidence_tool.TARGET_COUNTS
            or raw_evidence.get("segment_connection_unverified") is not True):
        raise ValueError("Pinned track evidence metadata is stale or incomplete")
    for name, data in contents.items():
        if raw_evidence.get("inputSha256", {}).get(name) != evidence_tool.input_digest(data):
            raise ValueError(f"Track evidence input hash is stale: {name}")

    selected_by_id = {row["trackId"]: row for row in selected}
    raw_rows = _index_evidence_rows(raw_evidence.get("rows"), selected_by_id)

    line_by_id = {line["id"]: line for line in lines}
    removed_by_line, split_by_line = _boundary_trim_membership(line_evidence, line_by_id)
    owners_by_way = defaultdict(set)
    for track_id, line_ids in owners.items():
        way_id = by_track[track_id]["osmWayId"]
        owners_by_way[way_id].update(line_ids)

    candidates = []
    for track_id in sorted(raw_rows):
        raw_row = raw_rows[track_id]
        tags = raw_row["rawWayTags"]
        line_ids = facility_lines(railway_way_name(tags), tags.get("ref"))
        if not line_ids:
            continue
        if any(line_id not in line_by_id for line_id in line_ids):
            raise ValueError(f"Facility rule references a missing ledger line: {track_id}")
        segment_kind, trim_line_ids = _candidate_segment_kind(track_id, line_ids, removed_by_line, split_by_line)
        audit_row = selected_by_id[track_id]
        way_id = audit_row["osmWayId"]
        candidates.append({
            "trackId": track_id,
            "osmWayId": way_id,
            "category": audit_row["category"],
            "segmentKind": segment_kind,
            "candidateLineIds": line_ids,
            "boundaryTrimLineIds": trim_line_ids,
            "sameWayMappedLineIds": sorted(owners_by_way.get(way_id, set())),
            "name": railway_way_name(tags),
            "ref": tags.get("ref"),
        })

    category_totals = Counter(row["category"] for row in raw_rows.values())
    by_line_counts = defaultdict(Counter)
    for row in candidates:
        for line_id in row["candidateLineIds"]:
            by_line_counts[line_id][row["category"]] += 1
            by_line_counts[line_id][row["segmentKind"]] += 1
            by_line_counts[line_id]["total"] += 1

    summary = {
        "pendingTrackCount": len(raw_rows),
        "candidateTrackCount": len(candidates),
        "ordinaryCandidateCount": sum(row["segmentKind"] == "ordinary" for row in candidates),
        "boundaryTrimRemovedCandidateCount": sum(row["segmentKind"] == "boundary_trim_removed" for row in candidates),
        "boundaryTrimSplitCandidateCount": sum(row["segmentKind"] == "boundary_trim_split" for row in candidates),
        "pendingCountsByCategory": {category: category_totals[category] for category in CATEGORY_ORDER},
        "candidateCountsByLine": [
            {"lineId": line_id, "lineName": line_by_id[line_id]["name"], **{
                category: by_line_counts[line_id][category] for category in CATEGORY_ORDER
            }, "ordinary": by_line_counts[line_id]["ordinary"],
                "boundaryTrimRemoved": by_line_counts[line_id]["boundary_trim_removed"],
                "boundaryTrimSplit": by_line_counts[line_id]["boundary_trim_split"],
                "total": by_line_counts[line_id]["total"]}
            for line_id in sorted(by_line_counts)
        ],
    }
    return {
        "schemaVersion": 1,
        "sourceDate": raw_evidence["sourceDate"],
        "osmSha256": raw_evidence["osmSha256"],
        "trackEvidenceSha256": hashlib.sha256(evidence_bytes.replace(b"\r\n", b"\n")).hexdigest(),
        "trackEvidenceHashEncoding": "UTF-8 bytes; CRLF normalized to LF",
        "routeMappingEvidenceSha256": hashlib.sha256(line_evidence_bytes.replace(b"\r\n", b"\n")).hexdigest(),
        "routeMappingEvidenceHashEncoding": "UTF-8 bytes; CRLF normalized to LF",
        "inputSha256": raw_evidence["inputSha256"],
        "matchingRule": "scripts.route_classifier.facility_lines(name-or-name:ko, ref)",
        "assignmentNotice": "Candidates are evidence for review only; this report does not assign public line ownership.",
        "summary": summary,
        "candidates": candidates,
    }


def render_markdown(report):
    summary = report["summary"]
    lines = [
        "# 원장 규칙 일치 미귀속 선로 후보",
        "",
        f"- OSM 원천: `{report['sourceDate']}`, SHA256 `{report['osmSha256']}`",
        f"- 원시 근거 파일 SHA256: `{report['trackEvidenceSha256']}`",
        f"- 경계 보정 근거 SHA256: `{report['routeMappingEvidenceSha256']}`",
        f"- 비교 규칙: `{report['matchingRule']}`",
        f"- 대조 범위: 근거 대기 {summary['pendingTrackCount']}개 중 정확 이름/ref 규칙 후보 {summary['candidateTrackCount']}개 "
        f"(경계 제거 {summary['boundaryTrimRemovedCandidateCount']}개, 경계 분할 {summary['boundaryTrimSplitCandidateCount']}개, "
        f"경계 근거 미확인 {summary['ordinaryCandidateCount']}개)",
        "",
        "| 원장 노선 | 미해결 | 매핑 선로 인접 | 기존 노선 잔여 | 경계 제거 | 경계 분할 | 근거 미확인 | 후보 합계 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for row in summary["candidateCountsByLine"]:
        lines.append("| {lineName} (`{lineId}`) | {unresolved} | {unnamed_adjacent_to_mapped} | "
                     "{existing_line_residual} | {boundaryTrimRemoved} | {boundaryTrimSplit} | {ordinary} | {total} |".format(**row))
    lines.extend([
        "",
        "## 판정과 제한",
        "",
        "- 후보는 고정 `track-evidence.json`의 전체 OSM way 태그에서 현재 원장의 정확한 way-name/ref 규칙과 일치한 경우입니다. 후보가 공개 소유권을 뜻하지는 않습니다.",
        "- 경계 제거 조각 162개는 `route-mapping-evidence.json`의 해당 노선 `boundaryTrim.removedTrackIds`에 직접 기록되어 있습니다.",
        "- 경계 분할 조각 13개는 같은 파일의 `boundaryTrim.splitTrackIds`에 기록된 안쪽 조각에서 분리된 바깥 조각입니다.",
        "- 현 집계에서는 경계 보정 근거가 없는 정확 이름/ref 후보가 없습니다. 이후 재생성에서 이 수치가 생기면 별도 미확정 후보로 표시합니다.",
        "- 거리 인접, 노선 관계, 같은 way의 절단 조각은 이 보고서에서 새 연결이나 운행을 추론하는 데 사용하지 않았습니다. 모든 원시 evidence의 `segment_connection_unverified`는 계속 참입니다.",
        "- 행별 후보 ID, 경계 보정 노선, 같은 OSM way의 현재 매핑 노선은 `facility-line-candidates.json`에서 확인할 수 있습니다.",
        "",
    ])
    return "\n".join(lines)


def _same_destination(first, second):
    first, second = Path(first), Path(second)
    if first.resolve() == second.resolve():
        return True
    return first.exists() and second.exists() and first.samefile(second)


def _validate_output_path(path, protected, root):
    destination = path.resolve()
    if (destination.is_relative_to((root / "public").resolve())
            or any(_same_destination(destination, item) for item in protected)):
        raise ValueError("Audit output must not overwrite public data or its source inputs")


def _write_atomic(path, data, protected, root):
    _validate_output_path(path, protected, root)
    destination = path.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n", dir=destination.parent,
                                         delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(data)
        temporary.replace(destination)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def write_reports(json_output, markdown_output, root=ROOT):
    root = Path(root)
    report = build_report(root)
    protected = [root / name for name in evidence_tool.INPUTS] + [root / EVIDENCE_PATH, root / LINE_EVIDENCE_PATH]
    if _same_destination(json_output, markdown_output):
        raise ValueError("JSON and Markdown audit outputs must use separate files")
    _validate_output_path(Path(json_output), protected, root)
    _validate_output_path(Path(markdown_output), protected, root)
    _write_atomic(Path(json_output), json.dumps(report, ensure_ascii=False, sort_keys=True,
                                                separators=(",", ":")) + "\n", protected, root)
    _write_atomic(Path(markdown_output), render_markdown(report), protected, root)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json-output", type=Path, default=ROOT / "docs/audit/facility-line-candidates.json")
    parser.add_argument("--markdown-output", type=Path, default=ROOT / "docs/audit/facility-line-candidates.md")
    args = parser.parse_args()
    report = write_reports(args.json_output, args.markdown_output)
    print(json.dumps(report["summary"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
