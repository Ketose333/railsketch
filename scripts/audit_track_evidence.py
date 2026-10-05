"""Extract raw OSM evidence for the reviewed regional pending scope without mapping it.

Usage: python scripts/audit_track_evidence.py --osm SOURCE.osm.pbf
Raw ways extend beyond clipped public segments: shared node IDs do not prove
segment connectivity, facility ownership or passenger operation.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import tempfile

import osmium

import audit_unassigned_tracks as audit_tool
from build_baseline import BBOX, OSM_DATE, OSM_FILE, OSM_SHA, OSM_URL, OSM_NAME, RAILWAYS, check_hash

ROOT = Path(__file__).resolve().parents[1]
INPUTS = ("public/data/rail-lines.json", "public/data/track-segments.json", "docs/audit/unassigned-tracks.json")
# Reviewed after GAP_FILL_WAYS and BOUNDARY_TRIMS regeneration; keep this gate strict.
TARGET_COUNTS = {"unresolved": 787, "unnamed_adjacent_to_mapped": 317, "existing_line_residual": 41}
AUDIT_TAGS = ("name", "name:ko", "ref", "service", "usage", "operator", "railway")
ROUTES = ("train", "subway", "light_rail", "monorail", "tram", "railway")
RAW_SCOPE = "full_osm_way_before_bbox_clipping"
INPUT_HASH_ENCODING = "UTF-8 bytes; CRLF normalized to LF for the three input JSON hashes only"


def input_digest(data):
    """Bind JSON contents across Git checkout EOL settings; leave files intact."""
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def validate_inputs(tracks, lines, audit):
    """Reject incomplete/stale audit partitions before reading OSM or writing."""
    by_track, owners = {}, defaultdict(list)
    for track in tracks:
        match = re.fullmatch(r"osm-way-([1-9][0-9]*)-([0-9]+)", track["id"])
        if (match is None or int(match[1]) != track["osmWayId"] or track["id"] in by_track
                or track["railway"] not in RAILWAYS or track["sourceDate"] != OSM_DATE):
            raise ValueError("Invalid or duplicate baseline track identity/source")
        by_track[track["id"]] = track
    if len({line["id"] for line in lines}) != len(lines):
        raise ValueError("Duplicate baseline line ids")
    for line in lines:
        if len(set(line["trackSegmentIds"])) != len(line["trackSegmentIds"]):
            raise ValueError("Duplicate mapped track id")
        for track_id in line["trackSegmentIds"]:
            if track_id not in by_track:
                raise ValueError(f"Unknown mapped track: {track_id}")
            owners[track_id].append(line["id"])
    rows = audit["rows"]
    row_ids = [row["trackId"] for row in rows]
    counts = Counter(row["category"] for row in rows)
    if (audit["sourceDate"] != OSM_DATE or audit["bbox"] != list(BBOX)
            or audit["osmFile"] != OSM_FILE or audit["sourceUrl"] != OSM_URL or audit["sourceName"] != OSM_NAME
            or audit["totalTracks"] != len(tracks) or audit["unassignedTracks"] != len(rows)
            or audit["adjacentLimitM"] != audit_tool.ADJACENT_M
            or len(set(row_ids)) != len(rows) or set(row_ids) != set(by_track) - set(owners)
            or any(c not in audit_tool.CATEGORY_ORDER for c in counts)
            or any(audit["counts"].get(c) != counts.get(c, 0) for c in audit_tool.CATEGORY_ORDER)):
        raise ValueError("Stale/incomplete unassigned audit partition or metadata")
    for row in rows:
        track = by_track[row["trackId"]]
        if row["osmWayId"] != track["osmWayId"] or row["railway"] != track["railway"]:
            raise ValueError("Audit way/railway differs from baseline")
    selected = [row for row in rows if row["category"] in TARGET_COUNTS]
    if Counter(row["category"] for row in selected) != TARGET_COUNTS:
        raise ValueError("Pending audit counts changed; review the target scope first")
    return sorted(selected, key=lambda r: r["trackId"]), by_track, dict(owners)


def extract_raw(osm_path, way_ids, target_way_ids):
    """C++ filters keep unrelated OSM objects out of Python callbacks."""
    ways, relations = {}, defaultdict(list)
    for way in osmium.FileProcessor(str(osm_path), entities=osmium.osm.WAY).with_filter(osmium.filter.IdFilter(way_ids)):
        if way.id in ways or way.tags.get("railway") not in RAILWAYS:
            raise ValueError(f"Invalid/duplicate raw railway way: {way.id}")
        nodes = [node.ref for node in way.nodes]
        if len(nodes) < 2 or any(node <= 0 for node in nodes):
            raise ValueError(f"Invalid raw nodes for way {way.id}")
        ways[way.id] = {"tags": dict(way.tags), "nodes": nodes}
    if set(ways) != set(way_ids):
        raise ValueError(f"Missing raw OSM ways: {sorted(set(way_ids) - set(ways))}")
    route_filter = osmium.filter.TagFilter(*[("route", route) for route in ROUTES])
    for relation in osmium.FileProcessor(str(osm_path), entities=osmium.osm.RELATION).with_filter(route_filter):
        roles = defaultdict(list)
        for member in relation.members:
            if member.type == "w" and member.ref in target_way_ids:
                roles[member.ref].append(member.role)
        for way_id, member_roles in roles.items():
            relations[way_id].append({"id": relation.id, "route": relation.tags.get("route"),
                                      "ref": relation.tags.get("ref"), "name": relation.tags.get("name"),
                                      "memberRoles": sorted(member_roles)})
    return ways, dict(relations)


def build_rows(selected, by_track, owners, ways, relations):
    mapped_by_way = defaultdict(lambda: defaultdict(list))
    nodes_to_mapped = defaultdict(set)
    for track_id, line_ids in owners.items():
        way_id = by_track[track_id]["osmWayId"]
        for line_id in line_ids:
            mapped_by_way[way_id][line_id].append(track_id)
    required = {row["osmWayId"] for row in selected} | set(mapped_by_way)
    if set(ways) != required:
        raise ValueError("Raw way evidence is incomplete or contains unexpected ids")
    for way_id in mapped_by_way:
        for node in ways[way_id]["nodes"]:
            nodes_to_mapped[node].add(way_id)
    grid = audit_tool.Grid(list(by_track.values()), owners)
    rows = []
    for row in sorted(selected, key=lambda r: r["trackId"]):
        way_id = row["osmWayId"]
        raw = ways[way_id]
        route_rows = sorted(relations.get(way_id, []), key=lambda r: r["id"])
        tags = {key: raw["tags"][key] for key in AUDIT_TAGS if key in raw["tags"]}
        near = grid.near(by_track[row["trackId"]]["geometry"]["coordinates"], audit_tool.ADJACENT_M)
        prior_relations = sorted({(r["id"], r["name"] or "") for r in route_rows})
        category, reason = audit_tool.classify(tags, route_rows, near)
        if (tags != row["tags"] or prior_relations != sorted(tuple(r) for r in row.get("relations", []))
                or near != row.get("nearLines", []) or (category, reason) != (row["category"], row["reason"])):
            raise ValueError(f"Stale tags/relations/adjacency/classification: {row['trackId']}")
        shared = defaultdict(set)
        for node in raw["nodes"]:
            for mapped_way in nodes_to_mapped.get(node, ()):
                shared[mapped_way].add(node)
        connections = [{"osmWayId": mapped_way, "sharedNodeIds": sorted(nodes),
                        "owners": [{"lineId": line_id, "trackSegmentIds": sorted(track_ids)}
                                   for line_id, track_ids in sorted(mapped_by_way[mapped_way].items())]}
                       for mapped_way, nodes in sorted(shared.items())]
        rows.append({"trackId": row["trackId"], "category": row["category"], "osmWayId": way_id,
                     "rawWayTags": dict(sorted(raw["tags"].items())), "rawNodeIds": raw["nodes"],
                     "routeRelations": route_rows, "sharedMappedWays": connections,
                     "raw_way_scope": RAW_SCOPE, "segment_connection_unverified": True})
    return rows


def report(osm_path, root=ROOT):
    check_hash(osm_path, OSM_SHA)
    contents = {name: (root / name).read_bytes() for name in INPUTS}
    lines, tracks, audit = [json.loads(contents[name]) for name in INPUTS]
    selected, by_track, owners = validate_inputs(tracks, lines, audit)
    target_ids = {row["osmWayId"] for row in selected}
    way_ids = target_ids | {by_track[track_id]["osmWayId"] for track_id in owners}
    ways, relations = extract_raw(osm_path, way_ids, target_ids)
    rows = build_rows(selected, by_track, owners, ways, relations)
    # Do not bind one report to a baseline that changed while reading the PBF.
    if any((root / name).read_bytes() != contents[name] for name in INPUTS):
        raise ValueError("Baseline/audit inputs changed during extraction")
    return {"schemaVersion": 1, "sourceName": OSM_NAME, "sourceUrl": OSM_URL, "sourceDate": OSM_DATE,
            "osmSha256": OSM_SHA, "inputHashEncoding": INPUT_HASH_ENCODING,
            "inputSha256": {name: input_digest(contents[name]) for name in INPUTS},
            "targetCounts": TARGET_COUNTS, "raw_way_scope": RAW_SCOPE, "segment_connection_unverified": True,
            "rows": rows}


def write_report(osm_path, output, root=ROOT):
    destination = output.resolve()
    protected = [osm_path, *[root / name for name in INPUTS]]
    if (destination.is_relative_to((root / "public").resolve())
            or any(destination == path.resolve() for path in protected)
            or (output.exists() and any(path.exists() and output.samefile(path) for path in protected))):
        raise ValueError("Evidence output must not overwrite OSM source, public data or audit inputs")
    result = report(osm_path, root)
    data = json.dumps(result, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n", dir=output.parent, delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(data)
        temporary.replace(output)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--osm", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "docs/audit/track-evidence.json")
    args = parser.parse_args()
    result = write_report(args.osm, args.output)
    print(json.dumps({"rows": len(result["rows"]), "bytes": args.output.stat().st_size, "counts": result["targetCounts"]}))


if __name__ == "__main__":
    main()
