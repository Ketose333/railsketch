"""Build the tiled road reference graph (#59) from the pinned OSM extract.

Usage:
  python scripts/build_roads.py --osm SOURCE.osm.pbf [--out public/data/roads]

Only primary/secondary/tertiary roads and their *_link ramps are kept. Edges are
OSM way pieces between graph nodes (way ends and nodes shared by included ways),
so connectivity comes only from shared OSM node IDs: a bridge crossing a road
without a shared node stays unconnected. An edge that crosses several tiles is
copied into each of them under the same (way, segment) identifier. Ways that
cross the bbox boundary keep their original nodes/edges; no coordinate-based
joins are made. Compact JSON format: docs/audit/road-alignment.md.
"""

import argparse
import hashlib
import json
import math
import shutil
import re
from pathlib import Path

import osmium
from shapely.geometry import LineString, box
from shapely.prepared import prep

from build_baseline import DATA, OSM_DATE, OSM_SHA, OSM_URL
from coverage_scope import BBOX, SCOPE, extent

ORIGIN = tuple(SCOPE['origin'])
TILE = SCOPE['tileSize']
KINDS = ["primary", "secondary", "tertiary", "primary_link", "secondary_link", "tertiary_link"]
SOURCE_NAME = "OpenStreetMap contributors (Geofabrik 추출)"
SCALE = 1_000_000  # coordinates are stored as integer microdegrees
EDGE_FIELDS = ["wayId", "segment", "fromNode", "toNode", "kind", "bridge", "tunnel", "layer", "shape"]
NODE_FIELDS = ["id", "lonE6", "latE6"]
MAX_SAFE_INTEGER = 2 ** 53 - 1


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def check_source(path: Path, expected: str) -> None:
    digest = sha256_file(path)
    if digest != expected:
        raise ValueError(f"Unexpected source hash: {path.name}: {digest}")


def layer_of(value: str | None) -> int:
    try:
        layer = int(str(value).strip())
    except (TypeError, ValueError):
        return 0
    return max(-9, min(9, layer))


def flag(value: str | None) -> int:
    return 0 if value in (None, "no", "0", "false") else 1


class RoadHandler(osmium.SimpleHandler):
    def __init__(self, bbox) -> None:
        super().__init__()
        self.bbox = bbox
        self.extent = prep(extent())
        self.ways: list[dict] = []
        self.excluded = {"invalidLocation": 0, "tooShort": 0, "outsideBbox": 0, "area": 0}

    def way(self, way) -> None:
        tags = way.tags
        kind = tags.get("highway")
        if kind not in KINDS:
            return
        if tags.get("area") == "yes":
            self.excluded["area"] += 1
            return
        try:
            nodes = [(n.ref, round(n.lon * SCALE), round(n.lat * SCALE)) for n in way.nodes]
        except osmium.InvalidLocationError:
            self.excluded["invalidLocation"] += 1
            return
        # Drop consecutive duplicate refs (degenerate OSM data) but keep loops.
        clean = [node for index, node in enumerate(nodes) if index == 0 or node[0] != nodes[index - 1][0]]
        if len(clean) < 2:
            self.excluded["tooShort"] += 1
            return
        west, south, east, north = (value * SCALE for value in self.bbox)
        lons = [node[1] for node in clean]
        lats = [node[2] for node in clean]
        if max(lons) < west or min(lons) > east or max(lats) < south or min(lats) > north or not touches_bbox(clean, (west, south, east, north)):
            self.excluded["outsideBbox"] += 1
            return
        if not self.extent.intersects(LineString([(lon / SCALE, lat / SCALE) for _, lon, lat in clean])):
            self.excluded['outsideBbox'] += 1
            return
        self.ways.append({
            "id": way.id, "kind": KINDS.index(kind), "bridge": flag(tags.get("bridge")), "tunnel": flag(tags.get("tunnel")),
            "layer": layer_of(tags.get("layer")), "nodes": clean,
        })


def touches_bbox(nodes, bounds) -> bool:
    """True when any vertex is inside or any segment crosses the bbox (Liang-Barsky)."""
    west, south, east, north = bounds
    if any(west <= lon <= east and south <= lat <= north for _, lon, lat in nodes):
        return True
    for (_, x0, y0), (_, x1, y1) in zip(nodes, nodes[1:]):
        t0, t1, dx, dy = 0.0, 1.0, x1 - x0, y1 - y0
        ok = True
        for p, q in ((-dx, x0 - west), (dx, east - x0), (-dy, y0 - south), (dy, north - y0)):
            if p == 0:
                if q < 0:
                    ok = False
                    break
                continue
            r = q / p
            if p < 0:
                t0 = max(t0, r)
            else:
                t1 = min(t1, r)
            if t0 > t1:
                ok = False
                break
        if ok:
            return True
    return False


def split_edges(ways: list[dict]) -> tuple[dict[int, tuple[int, int]], list[dict]]:
    """Graph nodes = way ends + nodes used more than once among included ways."""
    uses: dict[int, int] = {}
    coords: dict[int, tuple[int, int]] = {}
    for way in ways:
        for ref, lon, lat in way["nodes"]:
            uses[ref] = uses.get(ref, 0) + 1
            coords[ref] = (lon, lat)
    graph_nodes: dict[int, tuple[int, int]] = {}
    edges: list[dict] = []
    for way in ways:
        nodes = way["nodes"]
        start = 0
        segment = 0
        for index in range(1, len(nodes)):
            ref = nodes[index][0]
            if index == len(nodes) - 1 or uses[ref] > 1:
                piece = nodes[start:index + 1]
                for end_ref in (piece[0][0], piece[-1][0]):
                    graph_nodes[end_ref] = coords[end_ref]
                edges.append({"way": way["id"], "segment": segment, "from": piece[0][0], "to": piece[-1][0], "kind": way["kind"],
                              "bridge": way["bridge"], "tunnel": way["tunnel"], "layer": way["layer"], "points": [(lon, lat) for _, lon, lat in piece]})
                segment += 1
                start = index
    for ref in graph_nodes:
        if not (0 < ref <= MAX_SAFE_INTEGER):
            raise ValueError(f"Node id outside safe integer range: {ref}")
    return graph_nodes, edges


def tile_ranges(bbox, tile: float):
    x_range = (math.floor((bbox[0] - ORIGIN[0]) / tile + 1e-9), math.ceil((bbox[2] - ORIGIN[0]) / tile - 1e-9) - 1)
    y_range = (math.floor((bbox[1] - ORIGIN[1]) / tile + 1e-9), math.ceil((bbox[3] - ORIGIN[1]) / tile - 1e-9) - 1)
    return x_range, y_range


def segment_tiles(a, b, tile: float) -> set[tuple[int, int]]:
    """Grid cells a segment passes through (same traversal as src/lib/obstacleTiles segmentTileKeys)."""
    ax, ay = (a[0] / SCALE - ORIGIN[0]) / tile, (a[1] / SCALE - ORIGIN[1]) / tile
    bx, by = (b[0] / SCALE - ORIGIN[0]) / tile, (b[1] / SCALE - ORIGIN[1]) / tile
    low, high, dx = min(ax, bx), max(ax, bx), bx - ax
    cells = set()
    for x in range(math.floor(low), math.floor(high) + 1):
        ya, yb = ay, by
        if dx != 0:
            left, right = max(low, x), min(high, x + 1)
            ya = ay + (left - ax) / dx * (by - ay)
            yb = ay + (right - ax) / dx * (by - ay)
        for y in range(math.floor(min(ya, yb)), math.floor(max(ya, yb)) + 1):
            cells.add((x, y))
    return cells


def encode_shape(points) -> list[int]:
    """Interior points as microdegree deltas from the previous point (endpoints come from nodes)."""
    out: list[int] = []
    previous = points[0]
    for point in points[1:-1]:
        out += [point[0] - previous[0], point[1] - previous[1]]
        previous = point
    return out


def tile_text(key: str, nodes: list, edges: list) -> bytes:
    body = {"schemaVersion": 1, "tile": key, "nodes": nodes, "edges": edges}
    return (json.dumps(body, separators=(",", ":")) + "\n").encode("utf-8")


def prepare_output(out: Path) -> None:
    """Replace the output folder only when it is clearly a road output.

    Allowed: a missing or empty folder, the repository default public/data/roads, or an existing
    folder whose index.json is a road-reference index. Anything else is refused so a mistyped
    --out never deletes unrelated files.
    """
    if out.is_symlink():
        raise ValueError(f'Refusing a symbolic output target: {out}')
    out = out.resolve()
    if out == DATA.resolve() or out in DATA.resolve().parents or out == out.anchor:
        raise ValueError(f'Refusing unsafe output target: {out}')
    if out.exists():
        if not out.is_dir():
            raise ValueError(f"Output path is not a directory: {out}")
        default = (DATA / "roads").resolve()
        index = out / "index.json"
        is_road_output = False
        if index.is_file():
            try:
                is_road_output = json.loads(index.read_text(encoding="utf-8")).get("kind") == "road-reference"
            except (ValueError, AttributeError):
                is_road_output = False
        if out != default and not is_road_output and any(out.iterdir()):
            raise ValueError(f"Refusing to replace a non-road folder: {out}")
        if any(path.is_symlink() or not path.is_file() or (path.name != 'index.json' and not re.fullmatch(r'\d+_\d+\.json', path.name)) or path.resolve().parent != out for path in out.iterdir()):
            raise ValueError(f'Refusing to delete unowned contents: {out}')
        if index.exists() and index.resolve().parent != out:
            raise ValueError(f'Refusing output index outside target: {out}')
        shutil.rmtree(out)
    out.mkdir(parents=True)


def build(osm: Path, out: Path, expected_sha: str, bbox=BBOX, tile: float = TILE, source_date: str = OSM_DATE) -> dict:
    check_source(osm, expected_sha)
    handler = RoadHandler(bbox)
    handler.apply_file(str(osm), locations=True, idx="flex_mem")
    graph_nodes, edges = split_edges(handler.ways)
    x_range, y_range = tile_ranges(bbox, tile)
    scope_shape = prep(extent())
    tiles: dict[tuple[int, int], list[int]] = {}
    for number, edge in enumerate(edges):
        cells = set()
        for a, b in zip(edge["points"], edge["points"][1:]):
            cells |= segment_tiles(a, b, tile)
        for cell in cells:
            tile_bounds = box(ORIGIN[0] + cell[0] * tile, ORIGIN[1] + cell[1] * tile, ORIGIN[0] + (cell[0] + 1) * tile, ORIGIN[1] + (cell[1] + 1) * tile)
            if x_range[0] <= cell[0] <= x_range[1] and y_range[0] <= cell[1] <= y_range[1] and scope_shape.intersects(tile_bounds):
                tiles.setdefault(cell, []).append(number)
    prepare_output(out)
    index_tiles = {}
    stored_edges = set()
    for cell in sorted(tiles):
        key = f"{cell[0]}_{cell[1]}"
        rows = sorted((edges[number] for number in tiles[cell]), key=lambda edge: (edge["way"], edge["segment"]))
        refs = sorted({ref for edge in rows for ref in (edge["from"], edge["to"])})
        nodes = [[ref, *graph_nodes[ref]] for ref in refs]
        encoded = [[edge["way"], edge["segment"], edge["from"], edge["to"], edge["kind"], edge["bridge"], edge["tunnel"], edge["layer"], encode_shape(edge["points"])] for edge in rows]
        data = tile_text(key, nodes, encoded)
        (out / f"{key}.json").write_bytes(data)
        index_tiles[key] = {"edges": len(encoded), "nodes": len(nodes), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        stored_edges.update((edge["way"], edge["segment"]) for edge in rows)
    index = {
        "schemaVersion": 1, "kind": "road-reference", "bbox": list(bbox), "origin": list(ORIGIN), "tileSize": tile,
        "coverageMode": "observed-features-only", "scope": SCOPE,
        "sourceName": SOURCE_NAME, "sourceUrl": OSM_URL, "sourceDate": source_date, "sourceSha256": expected_sha,
        "license": "ODbL-1.0", "roadKinds": KINDS, "nodeFields": NODE_FIELDS, "edgeFields": EDGE_FIELDS, "coordinateScale": SCALE,
        "tiles": index_tiles,
    }
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    sizes = [value["bytes"] for value in index_tiles.values()]
    return {
        "ways": len(handler.ways), "graphNodes": len(graph_nodes), "edges": len(edges), "storedEdges": len(stored_edges),
        "tileFiles": len(index_tiles), "tileEdgeRows": sum(value["edges"] for value in index_tiles.values()),
        "tileNodeRows": sum(value["nodes"] for value in index_tiles.values()),
        "bytes": sum(sizes), "indexBytes": (out / "index.json").stat().st_size, "maxTileBytes": max(sizes, default=0),
        "maxTileEdges": max((value["edges"] for value in index_tiles.values()), default=0), "excluded": handler.excluded,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--osm", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=DATA / "roads")
    parser.add_argument("--tile", type=float, default=TILE)
    args = parser.parse_args()
    print(json.dumps(build(args.osm, args.out, OSM_SHA, tile=args.tile), ensure_ascii=False))


if __name__ == "__main__":
    main()
