"""Validate the committed baseline without downloading the source files.

Usage: python scripts/validate_baseline.py [--skip-building]

The waterway obstacle set is required. The building set is a generated,
uncommitted artefact: it is validated only when public/data/obstacles/building
exists (CI has no building set and still passes).
"""

import datetime as dt
import json
import math
import sys
from pathlib import Path
from urllib.parse import urlparse

# Tests also load this file by absolute path instead of running it as a script.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from line_track_corrections import gap_fill_evidence
from rail_line_ledger import GAP_FILL_WAYS
from coverage_scope import BBOX as SCOPE_BBOX, SCOPE, SOURCE_BOUNDARY, inside as inside_scope, extent as scope_extent
from shapely.geometry import box

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
DATA = PUBLIC / "data"
MODES = {"urban", "regional", "conventional", "high_speed"}
STATUSES = {"operating", "construction", "approved", "basic_plan", "network_plan", "concept"}
QUALITIES = {"surveyed", "digitized", "schematic", "unknown"}
RAILWAYS = {"rail", "subway", "light_rail", "monorail"}
OBSTACLE_KINDS = {"waterway": True, "building": False}  # kind -> clipped
INITIAL_LOAD = ("coverage.json", "rail-lines.json", "stations.json", "track-segments.json")
MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_INITIAL_BYTES = 15_000_000
MAX_TILE_BYTES = 2_000_000
MAX_COMMITTED_OBSTACLE_BYTES = 100_000_000
# Build output adds a handful of bundled assets to public/; keep a margin.
MAX_STATIC_FILES = 20_000
BUILD_ASSET_MARGIN = 100
STATION_TRACK_LIMIT_M = 300.0
EPS = 1e-6


def read(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def http_url(value) -> None:
    url = urlparse(value)
    assert url.scheme in {"http", "https"} and url.netloc, value


def six_digits(value: float) -> None:
    assert round(value, 6) == value, value


def point(value, bbox=None) -> None:
    assert isinstance(value, list) and len(value) == 2, value
    x, y = value
    assert isinstance(x, (float, int)) and isinstance(y, (float, int)) and math.isfinite(x) and math.isfinite(y), value
    six_digits(x)
    six_digits(y)
    if bbox is not None:
        assert bbox[0] <= x <= bbox[2] and bbox[1] <= y <= bbox[3], (value, bbox)


def source(item, date_optional=False) -> None:
    assert item["sourceName"].strip()
    http_url(item["sourceUrl"])
    if item["sourceDate"] is None:
        assert date_optional, item
    else:
        dt.date.fromisoformat(item["sourceDate"])


def rings_of(geometry) -> list:
    kind = geometry["type"]
    if kind == "LineString":
        return [geometry["coordinates"]]
    if kind == "Polygon":
        return list(geometry["coordinates"])
    if kind == "MultiPolygon":
        return [ring for polygon in geometry["coordinates"] for ring in polygon]
    raise AssertionError(kind)


def valid_shape(geometry) -> None:
    kind = geometry["type"]
    assert kind in {"LineString", "Polygon", "MultiPolygon"}, kind
    if kind == "LineString":
        assert len(geometry["coordinates"]) >= 2
    else:
        polygons = [geometry["coordinates"]] if kind == "Polygon" else geometry["coordinates"]
        assert polygons
        for polygon in polygons:
            assert polygon
            for ring in polygon:
                assert len(ring) >= 4 and ring[0] == ring[-1], ring[:2]
    for ring in rings_of(geometry):
        for coordinate in ring:
            point(coordinate)


def validate_obstacle_set(root: Path, kind: str, bbox) -> dict:
    """Check one obstacle tile set against the contract and the frontend loader."""
    clipped = OBSTACLE_KINDS[kind]
    index = json.loads((root / "index.json").read_text(encoding="utf-8"))
    assert index["schemaVersion"] == 1 and index["kind"] == kind and index["clipped"] is clipped
    size = index["tileSize"]
    assert isinstance(size, (int, float)) and size > 0
    origin = index["origin"]
    assert isinstance(origin, list) and len(origin) == 2 and all(isinstance(v, (int, float)) for v in origin)
    source(index, date_optional=True)
    tiles = index["tiles"]
    assert isinstance(tiles, dict) and tiles
    grid = [(bbox[i] - origin[i % 2]) / size for i in (0, 1)] + [(bbox[i] - origin[i % 2]) / size for i in (2, 3)]
    assert all(abs(value - round(value)) <= EPS for value in grid), (bbox, origin, size)
    x0, y0, x1, y1 = map(round, grid)
    expected_keys = {f"{x}_{y}" for x in range(x0, x1) for y in range(y0, y1)}
    observed = index.get('coverageMode') == 'observed-features-only'
    if list(bbox) == list(SCOPE_BBOX):
        assert observed and index.get('scope') == SCOPE
        assert origin == SCOPE['origin'] and size == SCOPE['obstacleTileSizes'][kind]
    if observed:
        assert index.get('scope') == SCOPE
        assert set(tiles) <= expected_keys, sorted(set(tiles) - expected_keys)[:5]
    else:
        assert set(tiles) == expected_keys, sorted(set(tiles) ^ expected_keys)[:5]
    extent = scope_extent()
    tile_dir = root / "tiles"
    files = {path.name for path in tile_dir.glob("*.json")} if tile_dir.exists() else set()
    expected_files = set()
    ids = set()
    total_bytes = features = 0
    for key, meta in tiles.items():
        x_text, y_text = key.split("_")
        x, y = int(x_text), int(y_text)
        assert f"{x}_{y}" == key, key
        west, south = origin[0] + x * size, origin[1] + y * size
        east, north = west + size, south + size
        # Indexed tiles lie inside coverage.bbox; keys outside are "no data".
        assert bbox[0] - EPS <= west and east <= bbox[2] + EPS and bbox[1] - EPS <= south and north <= bbox[3] + EPS, key
        if observed:
            assert extent.intersects(box(west, south, east, north)), key
        count = meta["count"]
        assert isinstance(count, int) and count >= 0 and set(meta) <= {"count", "bytes"}, (key, meta)
        if observed:
            assert count > 0, key
        name = f"{key}.json"
        if count == 0:
            assert name not in files and "bytes" not in meta, key
            continue
        expected_files.add(name)
        data = (tile_dir / name).read_bytes()
        assert meta["bytes"] == len(data) and len(data) <= MAX_TILE_BYTES, (key, meta, len(data))
        items = json.loads(data.decode("utf-8"))
        assert isinstance(items, list) and len(items) == count, key
        total_bytes += len(data)
        features += count
        tile_ids = set()
        for item in items:
            assert set(item) == {"id", "kind", "geometry"} and item["kind"] == kind, item
            assert isinstance(item["id"], str) and item["id"] and item["id"] not in tile_ids, item["id"]
            tile_ids.add(item["id"])
            valid_shape(item["geometry"])
            coords = [c for ring in rings_of(item["geometry"]) for c in ring]
            xs = [c[0] for c in coords]
            ys = [c[1] for c in coords]
            if clipped:
                assert "#" in item["id"] and item["id"] not in ids, item["id"]
                ids.add(item["id"])
                assert west - EPS <= min(xs) and max(xs) <= east + EPS and south - EPS <= min(ys) and max(ys) <= north + EPS, (key, item["id"])
            else:
                assert "#" not in item["id"], item["id"]
                assert min(xs) <= east + EPS and max(xs) >= west - EPS and min(ys) <= north + EPS and max(ys) >= south - EPS, (key, item["id"])
    assert files == expected_files, sorted(files ^ expected_files)[:5]
    return {"tiles": len(tiles), "files": len(expected_files), "bytes": total_bytes, "features": features}


def validate_station_distances(row: dict, stations: list[dict]) -> None:
    line_id = row["lineId"]
    expected = {station["id"] for station in stations
                if line_id in station["lineIds"] and station["coordinate"] is not None}
    distances = row["stationDistancesM"]
    assert isinstance(distances, dict) and set(distances) == expected, line_id
    assert all(isinstance(value, (float, int)) and math.isfinite(value) and 0 <= value <= STATION_TRACK_LIMIT_M
               for value in distances.values()), line_id
    assert row["stationDistanceMaxM"] == (max(distances.values()) if distances else None), line_id


def validate(include_building: bool = True) -> dict:
    coverage = read("coverage.json")
    lines = read("rail-lines.json")
    stations = read("stations.json")
    tracks = read("track-segments.json")
    mapping = read("route-mapping-evidence.json")
    bbox = coverage["bbox"]
    assert coverage["schemaVersion"] == 1 and coverage["regionId"].strip() and coverage["label"].strip()
    assert coverage['regionId'] == 'south-korea'
    assert coverage.get('sourceBoundary') == SOURCE_BOUNDARY
    assert coverage["completeness"] in {"draft", "reviewed"}
    assert len(bbox) == 4 and bbox[0] < bbox[2] and bbox[1] < bbox[3]
    assert bbox == list(SCOPE_BBOX), bbox
    dt.date.fromisoformat(coverage["asOf"])
    assert coverage["reviewedSources"]
    for url in coverage["reviewedSources"]:
        http_url(url)

    ids = [item["id"] for item in lines]
    assert len(ids) == len(set(ids))
    track_ids = [item["id"] for item in tracks]
    assert len(track_ids) == len(set(track_ids))
    track_set = set(track_ids)
    operating = set()
    for item in lines:
        assert item["mode"] in MODES and item["status"] in STATUSES and item["geometryQuality"] in QUALITIES
        assert item["name"].strip() and item["note"].strip()
        if "kind" in item:
            assert item["kind"] in {"service", "infrastructure"}, item["id"]
        for field in ("regionId", "regionName", "serviceId"):
            if field in item:
                assert isinstance(item[field], str) and item[field].strip(), (item["id"], field)
        if "number" in item:
            assert isinstance(item["number"], (str, int)) and str(item["number"]).isdigit(), item["id"]
            assert item.get("kind") == "service" and item.get("regionName"), item["id"]
        if "serviceId" in item:
            assert item.get("kind") == "service", item["id"]
        source(item, date_optional=True)
        dt.date.fromisoformat(item["verifiedAt"])
        matched = item.get("trackSegmentIds", [])
        assert len(matched) == len(set(matched)) and set(matched) <= track_set, item["id"]
        assert bool(matched) == (item["status"] == "operating"), item["id"]
        if item["status"] == "operating":
            operating.add(item["id"])
        else:
            assert item["geometry"] is None, item["id"]
        if item["geometry"] is not None:
            assert item["geometry"]["type"] == "LineString" and len(item["geometry"]["coordinates"]) >= 2
            for coordinate in item["geometry"]["coordinates"]:
                point(coordinate, bbox)

    station_ids = [item["id"] for item in stations]
    assert len(station_ids) == len(set(station_ids))
    station_map = {item["id"]: item for item in stations}
    ktx_stations = {
        "osm-korail-donghae-line-9044855253": ("포항역", "korail-donghae-line", [129.342678, 36.071233]),
        "osm-korail-gangneung-line-8223919750": ("강릉역", "korail-gangneung-line", [128.899398, 37.76452]),
        "osm-kr-gyeongbu-high-speed-1657629122": ("울산역", "kr-gyeongbu-high-speed", [129.13793, 35.551314]),
        "osm-kr-gyeongbu-high-speed-2847440772": ("광명역", "kr-gyeongbu-high-speed", [126.884698, 37.41638]),
    }
    for station_id, (name, line_id, coordinate) in ktx_stations.items():
        station = station_map[station_id]
        assert (station["name"], station["lineIds"], station["coordinate"]) == (name, [line_id], coordinate), station_id
        assert station["sourceUrl"] == f"https://www.openstreetmap.org/node/{station_id.rsplit('-', 1)[1]}", station_id
        assert station.get("nameSourceName") == "한국철도공사" and station.get("nameSourceDate") == "2026-07-13", station_id
        assert station.get("nameSourceUrl") == "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=27028", station_id
    for item in stations:
        assert item["name"].strip()
        assert item["lineIds"] and set(item["lineIds"]) <= set(ids), item["id"]
        if item["coordinate"] is not None:
            point(item["coordinate"], bbox)
            assert inside_scope(item['coordinate'], tolerance=5), item['id']
        source(item, date_optional=True)
        name_source_keys = {"nameSourceName", "nameSourceUrl"} & item.keys()
        assert not name_source_keys or name_source_keys == {"nameSourceName", "nameSourceUrl"}, item["id"]
        if name_source_keys:
            assert isinstance(item["nameSourceName"], str) and item["nameSourceName"].strip(), item["id"]
            http_url(item["nameSourceUrl"])
        if "nameSourceDate" in item:
            dt.date.fromisoformat(item["nameSourceDate"])

    for item in tracks:
        assert item["railway"] in RAILWAYS
        assert isinstance(item["osmWayId"], int) and item["osmWayId"] > 0
        assert item["geometry"]["type"] == "LineString" and len(item["geometry"]["coordinates"]) >= 2
        for coordinate in item["geometry"]["coordinates"]:
            point(coordinate, bbox)
        source(item)

    rows = mapping["rows"]
    mapped_line_ids = [row["lineId"] for row in rows]
    assert len(mapped_line_ids) == len(set(mapped_line_ids)) and set(mapped_line_ids) == operating
    line_by_id = {item["id"]: item for item in lines}
    track_ways = {item["id"]: item["osmWayId"] for item in tracks}
    track_objects = {item["id"]: item for item in tracks}
    station_lines = {item["id"]: item["lineIds"] for item in stations}
    for row in rows:
        source(row)
        if row["method"] == "route_relation":
            assert row["routeRelationIds"] and all(isinstance(v, int) and v > 0 for v in row["routeRelationIds"])
        else:
            assert row["method"] == "way_name" and row["osmWayNames"] and all(name.strip() for name in row["osmWayNames"])
        assert row["trackSegmentCount"] == len(line_by_id[row["lineId"]]["trackSegmentIds"])
        assert row["trackWayCount"] > 0 and row["mappedLengthKm"] > 0
        owned_ways = {track_ways[t] for t in line_by_id[row["lineId"]]["trackSegmentIds"]}
        assert row["trackWayCount"] == len(owned_ways), row["lineId"]
        if "gapFillWayIds" in row:
            assert row["gapFillWayIds"] and set(row["gapFillWayIds"]) <= owned_ways, row["lineId"]
        if "boundaryTrim" in row:
            trim = row["boundaryTrim"]
            removed = trim["removedTrackIds"]
            assert removed == sorted(set(removed)) and len(removed) == trim["removedTrackCount"], row["lineId"]
            assert set(removed) <= set(track_ways) and not set(removed) & set(line_by_id[row["lineId"]]["trackSegmentIds"]), row["lineId"]
            assert row["lineId"] in station_lines.get(trim["stationId"], ()), row["lineId"]
            assert trim["removedLengthM"] > 0 and set(trim["splitTrackIds"]) <= set(line_by_id[row["lineId"]]["trackSegmentIds"])
        expected_gap = gap_fill_evidence(GAP_FILL_WAYS.get(row["lineId"], ((), ""))[0], line_by_id[row["lineId"]]["trackSegmentIds"], track_objects, row.get("boundaryTrim"))
        assert {key: row[key] for key in ("gapFillWayIds", "trimmedGapFillWayIds") if key in row} == expected_gap, row["lineId"]
        validate_station_distances(row, stations)
    for anomaly in mapping["stationAnomalies"]:
        assert anomaly["lineId"] in line_by_id and anomaly["problems"] and anomaly["resolution"].strip()

    sizes = {name: (DATA / name).stat().st_size for name in INITIAL_LOAD}
    assert sum(sizes.values()) <= MAX_INITIAL_BYTES, sizes
    assert not (DATA / "obstacles.json").exists(), "단일 obstacles.json은 폐지됨"
    for path in PUBLIC.rglob("*"):
        if path.is_file():
            assert path.stat().st_size <= MAX_FILE_BYTES, path

    reference_bbox = coverage.get("referenceBbox", bbox)
    assert len(reference_bbox) == 4 and bbox[0] <= reference_bbox[0] < reference_bbox[2] <= bbox[2]
    assert bbox[1] <= reference_bbox[1] < reference_bbox[3] <= bbox[3]
    obstacles = {"waterway": validate_obstacle_set(DATA / "obstacles" / "waterway", "waterway", reference_bbox)}
    assert obstacles["waterway"]["bytes"] <= MAX_COMMITTED_OBSTACLE_BYTES
    building_root = DATA / "obstacles" / "building"
    if include_building and building_root.exists():
        obstacles["building"] = validate_obstacle_set(building_root, "building", reference_bbox)
    files = sum(1 for path in PUBLIC.rglob("*") if path.is_file())
    assert files + BUILD_ASSET_MARGIN < MAX_STATIC_FILES, files
    return {
        "lines": len(lines), "operating": len(operating), "stations": len(stations), "tracks": len(tracks),
        "initialLoadBytes": sum(sizes.values()), "staticFiles": files, "obstacles": obstacles,
    }


if __name__ == "__main__":
    print(json.dumps(validate(include_building="--skip-building" not in sys.argv), ensure_ascii=False, indent=1))
