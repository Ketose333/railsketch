"""Build the tiled obstacle sets (waterway: clipped, building: unclipped).

Usage:
  python scripts/build_obstacles.py --osm SOURCE.osm.pbf [--kinds waterway,building]

public/data/obstacles/waterway/ is committed. public/data/obstacles/building/
is a generated artefact (.gitignore) that must be rebuilt from the pinned PBF and
uploaded with the static site. Tiles follow docs/api-contract.md.
"""

import argparse
import json
import math
from pathlib import Path

import osmium
from shapely.geometry import LineString, MultiPolygon, Polygon, box, mapping
from shapely.prepared import prep


SOURCE_NAME = "OpenStreetMap contributors (Geofabrik 추출)"
X_RANGE = (round((BBOX[0] - ORIGIN[0]) / TILE), round((BBOX[2] - ORIGIN[0]) / TILE) - 1)
Y_RANGE = (round((BBOX[1] - ORIGIN[1]) / TILE), round((BBOX[3] - ORIGIN[1]) / TILE) - 1)
CLIPPED = {"waterway": True, "building": False}




    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def round_ring(coords) -> list[list[float]]:
    out = []
    for x, y, *_ in coords:
        point = [round(x, DIGITS), round(y, DIGITS)]
        if not out or out[-1] != point:
            out.append(point)
    return out


def encode_polygon(polygon: Polygon) -> list | None:
    exterior = round_ring(polygon.exterior.coords)
    if len(exterior) < 4 or exterior[0] != exterior[-1]:
        return None
    rings = [exterior]
    for interior in polygon.interiors:
        ring = round_ring(interior.coords)
        if len(ring) >= 4 and ring[0] == ring[-1]:
            rings.append(ring)
    return rings


def encode(geometry) -> dict | None:
    """GeoJSON geometry (LineString | Polygon | MultiPolygon) rounded to DIGITS."""
    if geometry.geom_type == "LineString":
        coords = round_ring(geometry.coords)
        return {"type": "LineString", "coordinates": coords} if len(coords) >= 2 else None
    if geometry.geom_type == "Polygon":
        rings = encode_polygon(geometry)
        return {"type": "Polygon", "coordinates": rings} if rings else None
    if geometry.geom_type == "MultiPolygon":
        polygons = [rings for rings in (encode_polygon(p) for p in geometry.geoms) if rings]
        if not polygons:
            return None
        return {"type": "Polygon", "coordinates": polygons[0]} if len(polygons) == 1 else {"type": "MultiPolygon", "coordinates": polygons}
    return None


def simple_parts(geometry) -> list:
    """Split any clip result into LineString / Polygon parts (points dropped)."""
    if geometry.is_empty:
        return []
    if geometry.geom_type in {"LineString", "Polygon"}:
        return [geometry]
    if hasattr(geometry, "geoms"):
        return [part for member in geometry.geoms for part in simple_parts(member)]
    return []


class ObstacleHandler(osmium.SimpleHandler):
    def __init__(self, kinds: set[str]) -> None:
        super().__init__()
        self.kinds = kinds
        self.features: dict[str, list] = {kind: [] for kind in kinds}

    def _keep(self, geometry) -> bool:
        b = geometry.bounds
        return not (b[2] < BBOX[0] or b[0] > BBOX[2] or b[3] < BBOX[1] or b[1] > BBOX[3]) and geometry.intersects(self.extent)

    def way(self, way) -> None:
        if "waterway" not in self.kinds:
            return
        tags = way.tags
        if not tags.get("waterway") or tags.get("natural") == "water" or tags.get("waterway") == "riverbank" or tags.get("area") == "yes":
            return
        try:
            coords = [(n.lon, n.lat) for n in way.nodes]
        except osmium.InvalidLocationError:
            return
        if len(coords) < 2:
            return
        line = LineString(coords)
        if self._keep(line):
            self.features["waterway"].append((f"w{way.id}", line))

    def area(self, area) -> None:
        tags = area.tags
        building = tags.get("building")
        if building and building != "no":
            kind = "building"
        elif tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
            kind = "waterway"
        else:
            return
        if kind not in self.kinds:
            return
        polygons = []
        try:
            for outer in area.outer_rings():
                shell = [(n.lon, n.lat) for n in outer]
                holes = [[(n.lon, n.lat) for n in inner] for inner in area.inner_rings(outer)]
                if len(shell) >= 4:
                    polygons.append(Polygon(shell, holes))
        except osmium.InvalidLocationError:
            return
        if not polygons:
            return
        geometry = polygons[0] if len(polygons) == 1 else MultiPolygon(polygons)
        if self._keep(geometry):
            prefix = "w" if area.from_way() else "r"
            self.features[kind].append((f"{prefix}{area.orig_id()}", geometry))


def build_tiles(kind: str, features: list) -> dict[tuple[int, int], list[dict]]:
    tiles: dict[tuple[int, int], list[dict]] = {}
    for oid, geometry in features:
        if not cells:
            continue
        if CLIPPED[kind]:
            if not geometry.is_valid:
                geometry = geometry.buffer(0)
            index = 0
            for cell in cells:
                for part in simple_parts(piece):
                    shape = encode(part)
                    if shape is None:
                        continue
                    tiles.setdefault(cell, []).append({"id": f"{oid}#{index}", "kind": kind, "geometry": shape})
                    index += 1
        else:
            shape = encode(geometry)
            if shape is None:
                continue
            if len(cells) > 1:
                prepared = prep(geometry)
            for cell in cells:
                tiles.setdefault(cell, []).append({"id": oid, "kind": kind, "geometry": shape})
    return tiles


def write_set(kind: str, tiles: dict) -> dict:
    root = DATA / "obstacles" / kind
    if root.exists():
    index_tiles = {}
            items = sorted(tiles.get((x, y), []), key=lambda item: item["id"])
            key = f"{x}_{y}"
            if not items:
                continue
            text = "[\n" + ",\n".join(json.dumps(item, ensure_ascii=False, separators=(",", ":")) for item in items) + "\n]\n"
            data = text.encode("utf-8")
            (root / "tiles" / f"{key}.json").write_bytes(data)
            index_tiles[key] = {"count": len(items), "bytes": len(data)}
    index = {
        "sourceName": SOURCE_NAME, "sourceUrl": OSM_URL, "sourceDate": OSM_DATE, "tiles": index_tiles,
    }
    (root / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    sizes = [value["bytes"] for value in index_tiles.values() if value["count"]]
    return {"kind": kind, "tiles": len(index_tiles), "files": len(sizes), "bytes": sum(sizes), "maxTileBytes": max(sizes, default=0),
            "features": sum(value["count"] for value in index_tiles.values())}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--osm", type=Path, required=True)
    parser.add_argument("--kinds", default="waterway,building")
    args = parser.parse_args()
    kinds = {kind.strip() for kind in args.kinds.split(",") if kind.strip()}
    assert kinds <= set(CLIPPED), kinds
    check_hash(args.osm, OSM_SHA)
    handler = ObstacleHandler(kinds)
    handler.apply_file(str(args.osm), locations=True, idx="flex_mem")
    for kind in sorted(kinds):
        print(json.dumps({"sourceFeatures": len(handler.features[kind]), **write_set(kind, build_tiles(kind, handler.features[kind]))}, ensure_ascii=False))


if __name__ == "__main__":
    main()
