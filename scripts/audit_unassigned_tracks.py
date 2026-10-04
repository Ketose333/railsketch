"""Classify physical track segments that no ledger line claims (#11 audit).

Usage:
  python scripts/audit_unassigned_tracks.py --osm SOURCE.osm.pbf

Reads the pinned OSM extract plus public/data/rail-lines.json and
track-segments.json, and writes docs/audit/unassigned-tracks.json. Each
unassigned segment gets exactly one category with the OSM tags that decided
it. The categories are evidence for the audit, not new ledger rows: a segment
never becomes a line here, and `unresolved` stays visible until checked.
"""

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import osmium

from build_baseline import BBOX, OSM_DATE, OSM_FILE, OSM_SHA, OSM_URL, RAILWAYS, check_hash
from route_classifier import railway_way_name

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
OUT = ROOT / "docs" / "audit" / "unassigned-tracks.json"
FACILITY_SERVICES = {"yard", "siding", "crossover", "spur"}
NON_PUBLIC_USAGE = {"military", "industrial", "tourism", "test"}
ADJACENT_M = 50.0

# Named OSM ways checked one by one during the audit. Values: (category, note).
NAMED_WAYS = {
    "수색직결선": ("connector", "경의선·공항철도 연결선. 별도 여객 노선 원장 없음"),
    "구로삼각선": ("connector", "경부선·경인선 삼각 연결선"),
    "용산삼각선": ("connector", "용산역 부근 경부·경원·경의선 삼각 연결선"),
    "평택삼각선": ("connector", "경부선·평택선 삼각 연결선"),
    "평택직결선": ("connector", "경부선·평택선 직결선. relation 근거는 각 행의 relations 참조"),
    "안산연결선": ("connector", "안산선(4호선)·서해선 연결선"),
    "망우선": ("connector", "망우 부근 연결 구간(OSM usage=main). 운행 계통 미확인"),
    "남부화물기지선": ("freight_or_depot", "의왕 화물기지 인입선"),
    "구로기지선": ("freight_or_depot", "구로 차량기지 인입선"),
    "시흥기지선": ("freight_or_depot", "시흥 차량기지 인입선"),
    "부발기지선": ("freight_or_depot", "부발 기지 인입선. relation 근거는 각 행의 relations 참조"),
    "지축기지선": ("freight_or_depot", "지축 차량기지 인입선"),
    "석탄부두선": ("freight_or_depot", "인천항 부두 인입선"),
    "3군지사선": ("non_public", "군 전용선(usage=military)"),
    "경기화학선": ("non_public", "공장 전용선(usage=industrial)"),
    "당진제철소 내부 철도": ("non_public", "제철소 구내 철도(usage=industrial)"),
    "예봉산 모노레일": ("non_public", "관측시설 모노레일(운영자 한강홍수통제소)"),
    "대현산배수지공원 모노레일": ("non_public", "공원 모노레일"),
    "월드모노레일": ("non_public", "놀이시설 모노레일(usage=tourism)"),
    "강촌레일바이크": ("non_public", "레일바이크(usage=tourism)"),
    "간현레일바이크": ("non_public", "레일바이크(OSM route=railway relation 이름으로만 확인)"),
    "월미바다열차": ("out_of_scope_service", "관광 모노레일(usage=tourism). 국토부 도시철도 운영현황 27개 노선에 없음"),
    "인천국제공항 셔틀트레인 블루 라인": ("out_of_scope_service", "공항 터미널 내부 셔틀. 국토부 도시철도·광역철도 운영현황에 없음"),
    "인천국제공항 셔틀트레인 오렌지 라인": ("out_of_scope_service", "공항 터미널 내부 셔틀. 국토부 도시철도·광역철도 운영현황에 없음"),
    # Names of lines already in the ledger: residual pieces the mapping did not claim.
    "7호선": ("existing_line_residual", "서울 7호선 이름의 잔여 조각"),
    "8호선": ("existing_line_residual", "서울 8호선 이름의 잔여 조각"),
    "9호선": ("existing_line_residual", "서울 9호선 이름의 잔여 조각"),
    "신정지선": ("existing_line_residual", "2호선 신정지선 잔여 조각"),
    "인천 도시철도 1호선": ("existing_line_residual", "인천 1호선 잔여 조각"),
    "인천 도시철도 2호선": ("existing_line_residual", "인천 2호선 잔여 조각"),
    "김포 골드라인": ("existing_line_residual", "김포골드라인 잔여 조각"),
    "용인경전철": ("existing_line_residual", "용인경전철 잔여 조각"),
    "일산선": ("existing_line_residual", "3호선 일산선 구간 잔여 조각"),
    "인천국제공항선": ("existing_line_residual", "공항철도 잔여 조각"),
    "수도권광역급행철도에이선": ("existing_line_residual", "GTX-A 잔여 조각"),
    "경부본선": ("existing_line_residual", "경부본선 이름의 잔여 조각"),
    "수인선": ("existing_line_residual", "수인·분당선 잔여 조각"),
    "경강선": ("existing_line_residual", "여주역 동쪽 경강선 조각. 여주~원주 공사 구간과의 관계 미확인"),
}
CATEGORY_ORDER = [
    "facility_track", "connector", "freight_or_depot", "non_public", "out_of_scope_service",
    "existing_line_residual", "unnamed_adjacent_to_mapped", "unresolved",
]


class Handler(osmium.SimpleHandler):
    def __init__(self, way_ids: set[int]) -> None:
        super().__init__()
        self.way_ids = way_ids
        self.tags: dict[int, dict] = {}
        self.relations: dict[int, list[dict]] = defaultdict(list)

    def way(self, way) -> None:
        if way.id in self.way_ids and way.tags.get("railway") in RAILWAYS:
            self.tags[way.id] = {key: way.tags.get(key) for key in ("name", "name:ko", "ref", "service", "usage", "operator", "railway")
                                 if way.tags.get(key) is not None}

    def relation(self, relation) -> None:
        route = relation.tags.get("route")
        if route not in {"train", "subway", "light_rail", "monorail", "tram", "railway"}:
            return
        info = {"id": relation.id, "route": route, "name": relation.tags.get("name")}
        for member in relation.members:
            if member.type == "w" and member.ref in self.way_ids:
                self.relations[member.ref].append(info)


def project(coordinate) -> tuple[float, float]:
    return coordinate[0] * 88200.0, coordinate[1] * 111000.0


def segment_distance(point, a, b) -> float:
    px, py = project(point)
    ax, ay = project(a)
    bx, by = project(b)
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


class Grid:
    """Mapped operating tracks near the ends of an unnamed piece (0.01° buckets)."""

    def __init__(self, tracks: list[dict], owners: dict[str, list[str]]) -> None:
        self.cells = defaultdict(list)
        for track in tracks:
            if track["id"] not in owners:
                continue
            coords = track["geometry"]["coordinates"]
            for a, b in zip(coords, coords[1:]):
                # Index every cell the segment's box touches, not only its ends.
                (x0, y0), (x1, y1) = self.cell(a), self.cell(b)
                for x in range(min(x0, x1), max(x0, x1) + 1):
                    for y in range(min(y0, y1), max(y0, y1) + 1):
                        self.cells[(x, y)].append((a, b, owners[track["id"]]))

    @staticmethod
    def cell(coordinate) -> tuple[int, int]:
        return int(coordinate[0] // 0.01), int(coordinate[1] // 0.01)

    def near(self, coords, limit: float) -> list[str]:
        found = set()
        for point in (coords[0], coords[-1]):
            cx, cy = self.cell(point)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for a, b, lines in self.cells.get((cx + dx, cy + dy), ()):
                        if segment_distance(point, a, b) <= limit:
                            found.update(lines)
        return sorted(found)


def classify(tags: dict, relations: list[dict], near_lines: list[str]) -> tuple[str, str]:
    service = tags.get("service")
    if service in FACILITY_SERVICES:
        return "facility_track", f"service={service}"
    name = railway_way_name(tags)
    if name in NAMED_WAYS:
        return NAMED_WAYS[name]
    # A relation name only settles non-line facilities. Residual-line names are
    # never matched by prefix, so an unnamed piece of an unledgered service such
    # as "경강선 (원주~강릉)" cannot be hidden as an existing-line residual.
    for relation in relations:
        for way_name, value in NAMED_WAYS.items():
            if value[0] != "existing_line_residual" and relation["name"] and relation["name"].startswith(way_name):
                return value
    if tags.get("usage") in NON_PUBLIC_USAGE:
        return "non_public", f"usage={tags['usage']}"
    if name:
        return "unresolved", f"이름 있는 선로 {name!r}의 판정 근거 미기록"
    if near_lines:
        return "unnamed_adjacent_to_mapped", f"이름 없음, 끝점이 매핑 선로 {ADJACENT_M:.0f}m 이내"
    return "unresolved", "이름·서비스 태그 없음, 매핑 선로와 떨어짐"


def build(tracks: list[dict], lines: list[dict], handler: Handler) -> dict:
    owners = defaultdict(list)
    for line in lines:
        for track_id in line["trackSegmentIds"]:
            owners[track_id].append(line["id"])
    grid = Grid(tracks, owners)
    rows = []
    for track in tracks:
        if track["id"] in owners:
            continue
        tags = handler.tags.get(track["osmWayId"], {"railway": track["railway"]})
        relations = handler.relations.get(track["osmWayId"], [])
        near_lines = grid.near(track["geometry"]["coordinates"], ADJACENT_M)
        category, reason = classify(tags, relations, near_lines)
        row = {"trackId": track["id"], "osmWayId": track["osmWayId"], "railway": track["railway"],
               "category": category, "reason": reason, "tags": tags}
        if relations:
            row["relations"] = sorted({(r["id"], r["name"] or "") for r in relations})
        if near_lines and category in {"unnamed_adjacent_to_mapped", "existing_line_residual", "unresolved"}:
            row["nearLines"] = near_lines
        rows.append(row)
    counts = Counter(row["category"] for row in rows)
    return {
        "sourceName": "OpenStreetMap contributors / Geofabrik", "sourceUrl": OSM_URL, "sourceDate": OSM_DATE,
        "osmFile": OSM_FILE, "bbox": list(BBOX), "adjacentLimitM": ADJACENT_M,
        "totalTracks": len(tracks), "unassignedTracks": len(rows),
        "counts": {category: counts.get(category, 0) for category in CATEGORY_ORDER},
        "rows": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--osm", type=Path, required=True)
    args = parser.parse_args()
    check_hash(args.osm, OSM_SHA)
    tracks = json.loads((DATA / "track-segments.json").read_text(encoding="utf-8"))
    lines = json.loads((DATA / "rail-lines.json").read_text(encoding="utf-8"))
    handler = Handler({track["osmWayId"] for track in tracks})
    handler.apply_file(str(args.osm))
    report = build(tracks, lines, handler)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({"unassigned": report["unassignedTracks"], "counts": report["counts"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
