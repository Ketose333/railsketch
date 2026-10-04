"""Curated corrections to line track membership after OSM mapping.

Pure functions over the published JSON shapes so the same code runs inside
build_baseline.py (fixed PBF) and in unit tests. Nothing here infers a link from
proximity, colour or a shared name: gap fills name exact OSM way ids, and a
boundary trim names the station and the bbox edge where a clipped facility end
is cut off.
"""

from __future__ import annotations

import math
from collections import defaultdict, deque

# A split piece keeps the OSM way id and gets a clip index offset so ids stay
# `osm-way-{way}-{index}` and never collide with clip_tracks indices.
SPLIT_INDEX_OFFSET = 1000
STATION_TRACK_M = 150.0
BOUNDARY_CLUSTER_M = 300.0
EDGE_EPSILON = 1e-6
MAX_STUB_M = 60_000.0


def gap_fill_evidence(way_ids, track_ids, tracks_by_id, trim=None):
    """Partition reviewed gap fills into surviving membership and explicitly trimmed ways."""
    declared = set(way_ids)
    if len(declared) != len(way_ids):
        raise ValueError("Duplicate gap-fill way ids")
    owned = {tracks_by_id[track_id]["osmWayId"] for track_id in track_ids}
    survived, trimmed = declared & owned, declared - owned
    if trimmed:
        removed = (trim or {}).get("removedTrackIds", [])
        if any(track_id not in tracks_by_id or track_id in track_ids for track_id in removed):
            raise ValueError("Trim evidence contains unknown or still-owned tracks")
        removed_ways = {tracks_by_id[track_id]["osmWayId"] for track_id in removed}
        if not trimmed <= removed_ways:
            raise ValueError("Missing gap-fill membership without explicit boundary trim evidence")
    result = {}
    if survived:
        result["gapFillWayIds"] = sorted(survived)
    if trimmed:
        result["trimmedGapFillWayIds"] = sorted(trimmed)
    return result


def metres_between(a, b) -> float:
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dp, dl = p2 - p1, math.radians(b[0] - a[0])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def _local(point, origin):
    scale = math.cos(math.radians(origin[1]))
    return ((point[0] - origin[0]) * 111_320 * scale, (point[1] - origin[1]) * 110_540)


def project_on_line(coords, point):
    """Return (distance_m, segment_index, t, projected_point) of the nearest point on the polyline."""
    best = None
    for index, (a, b) in enumerate(zip(coords, coords[1:])):
        ax, ay = _local(a, point)
        bx, by = _local(b, point)
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = 0.0 if length == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / length))
        px, py = ax + t * dx, ay + t * dy
        distance = math.hypot(px, py)
        if best is None or distance < best[0]:
            projected = [round(a[0] + t * (b[0] - a[0]), 6), round(a[1] + t * (b[1] - a[1]), 6)]
            best = (distance, index, t, projected)
    return best


def _key(point):
    return (round(point[0], 6), round(point[1], 6))


def _on_edge(point, bbox) -> bool:
    return any(abs(point[i % 2] - bbox[i]) < EDGE_EPSILON for i in range(4))


def _track_length(coords) -> float:
    return sum(metres_between(a, b) for a, b in zip(coords, coords[1:]))


def fill_gaps(mapped: dict[str, set], tracks_by_way: dict[int, list[str]], gap_fill_ways: dict) -> dict[str, list[int]]:
    """Add the curated way ids to each line. Every way must exist in the clipped tracks."""
    applied = {}
    for line_id, (way_ids, _reason) in sorted(gap_fill_ways.items()):
        missing = [way for way in way_ids if not tracks_by_way.get(way)]
        if missing:
            raise ValueError(f"{line_id}: gap fill ways missing from tracks: {missing}")
        if line_id not in mapped or not mapped[line_id]:
            raise ValueError(f"{line_id}: gap fill for a line without mapped tracks")
        for way in way_ids:
            mapped[line_id].update(tracks_by_way[way])
        applied[line_id] = sorted(way_ids)
    return applied


def _split_id(track_id: str) -> str:
    prefix, index = track_id.rsplit("-", 1)
    if int(index) >= SPLIT_INDEX_OFFSET:
        raise ValueError(f"{track_id}: already a split piece")
    return f"{prefix}-{SPLIT_INDEX_OFFSET + int(index)}"


def trim_boundary_stubs(lines: list[dict], tracks: list[dict], stations: list[dict], bbox, trims: list[dict]) -> list[dict]:
    """Cut each named clipped facility end at its station. Mutates lines and tracks; returns a report.

    The stub is every track of the line reachable from the named bbox-edge
    cluster without passing a track within STATION_TRACK_M of the station. A
    track passing the station is split at the station's projection: the inner
    piece keeps the id, the outer piece gets a new id. Other lines that own the
    split track keep both pieces, since the physical track is unchanged.
    """
    by_line = {line["id"]: line for line in lines}
    by_station = {station["id"]: station for station in stations}
    by_track = {track["id"]: track for track in tracks}
    report = []
    for trim in trims:
        line = by_line.get(trim["lineId"])
        station = by_station.get(trim["stationId"])
        if line is None or station is None or station.get("coordinate") is None:
            raise ValueError(f"{trim}: unknown line or station without coordinate")
        if line["id"] not in station["lineIds"]:
            raise ValueError(f"{trim}: station does not belong to the line")
        owned = set(line["trackSegmentIds"])
        by_vertex = defaultdict(set)
        for track_id in owned:
            for point in by_track[track_id]["geometry"]["coordinates"]:
                by_vertex[_key(point)].add(track_id)

        def edge_ends(track_id):
            coords = by_track[track_id]["geometry"]["coordinates"]
            return [point for point in (coords[0], coords[-1])
                    if _on_edge(point, bbox) and metres_between(point, trim["boundary"]) <= BOUNDARY_CLUSTER_M]

        starts = sorted(track_id for track_id in owned if edge_ends(track_id))
        if not starts:
            raise ValueError(f"{trim}: no line track ends at the named boundary")
        near = {track_id: project_on_line(by_track[track_id]["geometry"]["coordinates"], station["coordinate"])[0] <= STATION_TRACK_M
                for track_id in owned}
        stub, cut, seen, queue = set(), set(), set(starts), deque(starts)
        stub_m = 0.0
        while queue:
            track_id = queue.popleft()
            if near[track_id]:
                cut.add(track_id)
                continue
            stub.add(track_id)
            stub_m += _track_length(by_track[track_id]["geometry"]["coordinates"])
            if stub_m > MAX_STUB_M:
                raise ValueError(f"{trim}: stub exceeds {MAX_STUB_M} m; the station does not close it")
            for point in by_track[track_id]["geometry"]["coordinates"]:
                for other in by_vertex[_key(point)]:
                    if other not in seen:
                        seen.add(other)
                        queue.append(other)
        if not cut:
            raise ValueError(f"{trim}: boundary stub never reaches the station")
        outer_vertices = {_key(point) for track_id in stub for point in by_track[track_id]["geometry"]["coordinates"]}
        splits = []
        for track_id in sorted(cut):
            track = by_track[track_id]
            coords = track["geometry"]["coordinates"]
            # 바깥쪽은 stub 선로와 공유하는 꼭짓점(또는 지정 경계 끝점)이 있는 쪽이다.
            outer_at = [i for i, p in enumerate(coords) if _key(p) in outer_vertices
                        or _on_edge(p, bbox) and metres_between(p, trim["boundary"]) <= BOUNDARY_CLUSTER_M]
            _, index, _, point = project_on_line(coords, station["coordinate"])
            if not outer_at:
                raise ValueError(f"{trim}: {track_id} is not reached from the stub")
            if outer_at[0] <= index and outer_at[-1] > index:
                # 양쪽 모두 stub에 닿는 짧은 건넘선 등은 통째로 바깥이다.
                stub.add(track_id)
                stub_m += _track_length(coords)
                continue
            head = [*coords[:index + 1], point]
            tail = [point, *coords[index + 1:]]
            head = [p for i, p in enumerate(head) if i == 0 or p != head[i - 1]]
            tail = [p for i, p in enumerate(tail) if i == 0 or p != tail[i - 1]]
            inner, outer = (tail, head) if outer_at[-1] <= index else (head, tail)
            if len(outer) < 2 or _track_length(outer) < 1.0:
                continue
            if len(inner) < 2 or _track_length(inner) < 1.0:
                stub.add(track_id)
                stub_m += _track_length(coords)
                continue
            piece_id = _split_id(track_id)
            if piece_id in by_track:
                raise ValueError(f"{piece_id}: split id already exists")
            track["geometry"] = {"type": "LineString", "coordinates": inner}
            piece = {**track, "id": piece_id, "geometry": {"type": "LineString", "coordinates": outer}}
            tracks.insert(tracks.index(track) + 1, piece)
            by_track[piece_id] = piece
            for other in lines:
                if other is not line and track_id in other["trackSegmentIds"]:
                    other["trackSegmentIds"] = sorted({*other["trackSegmentIds"], piece_id})
            splits.append({"trackId": track_id, "outerTrackId": piece_id})
        line["trackSegmentIds"] = sorted(owned - stub)
        report.append({"lineId": line["id"], "stationId": station["id"], "boundary": trim["boundary"],
                       "removedTrackIds": sorted(stub), "splitTracks": splits,
                       "removedLengthM": round(stub_m + sum(_track_length(by_track[s["outerTrackId"]]["geometry"]["coordinates"]) for s in splits), 1)})
    return report
