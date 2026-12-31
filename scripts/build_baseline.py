"""Rebuild the nationwide South Korea baseline from pinned, licensed source files.

Usage:
  python scripts/build_baseline.py --osm SOURCE.osm.pbf --stations-dir DIR

Writes coverage.json, rail-lines.json, stations.json, track-segments.json and
route-mapping-evidence.json under public/data. Source files stay outside the
repository; see docs/data-coverage-audit.md for download URLs and hashes.
"""

import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import osmium
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from coverage_scope import BBOX, SCOPE, SOURCE_BOUNDARY, extent, inside as scope_inside, project

from line_track_corrections import fill_gaps, gap_fill_evidence
from rail_line_ledger import (AIRPORT_MAGLEV_SOURCE, GAP_FILL_WAYS, GTX_A_SUSEO_DONGTAN_STOPS, EXCLUDED_PLANS,
                              match_rules, public_lines)
from route_classifier import classify, facility_lines, railway_way_name
from opened_services import BUKULSAN_STATION_NODE, DONGHAE_OPENING, OPENED_STOP_NODES, opened_members, opened_tags
import station_sources

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"

# WGS84 tile envelope; actual extraction follows the pinned source boundary.
REFERENCE_BBOX = BBOX
OSM_FILE = "south-korea-261230.osm.pbf"
OSM_SHA = "caa422d1e8bd544a8531197bc553cdbfeb08a82de9012c61a416d6f19add9bad"
OSM_DATE = "2026-12-30"
OSM_URL = "https://download.geofabrik.de/asia/south-korea.html"
OSM_NAME = "OpenStreetMap contributors / Geofabrik"
RAILWAYS = {"rail", "subway", "light_rail", "monorail"}
DIGITS = 6
STATION_TRACK_LIMIT_M = 300.0
SAME_NAME_LIMIT_M = 500.0
# Lines whose stations come only from OSM route-relation stop members.
OSM_STATION_LINES = {
    "ui-sinseol", "sillim", "gimpo-goldline", "korail-seohae", "gtx-a-north",
    "gtx-a-suseo-dongtan", "korail-gyooe-line", "daejeon-metro-1",
    "gwangju-metro-1", "daegu-metro-1", "daegu-metro-2", "daegu-metro-3", "korail-daegyeong",
    "busan-metro-1", "busan-metro-2", "busan-metro-3", "busan-metro-4", "busan-gimhae-lrt", "korail-donghae-metro",
    "yangsan-line",
}
# OSM replaced the stop node; the published station id keeps the first node id.
STATION_ID_NODES = {("busan-metro-3", 14084785183): 5277755940}
# Display names backed by newer official station-name evidence. The coordinate
# source and facility-specific id stay unchanged.
LINE_NAME_SOURCES = {"incheon-airport-maglev": AIRPORT_MAGLEV_SOURCE}
# Keys, ids and anomaly names keep the coordinate file's name; only the output
# `name` shows the display name. A line in LINE_NAME_SOURCES wins over
# EXTRA_LINE_STOPS for its name source.
STATION_DISPLAY_NAMES = {
    ("incheon-airport-maglev", "인천공항1터미널"): "인천공항 제1 여객터미널",
    ("kr-gyeongbu-high-speed", "신경주"): "경주역",
}
KORAIL_GYEONGJU_NAME_SOURCE = (
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=25904",
    "한국철도공사", "2025-12-15",
)
KORAIL_KTX_MAJOR_STATIONS_SOURCE = (
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=27028",
    "한국철도공사", "2026-07-13",
)
KORAIL_DONGHAE_KTX_SOURCE = (
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=25981",
    "한국철도공사", "2025-12-31",
)
KORAIL_GYEONGBU_KTX_SOURCE = (
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=5115",
    "한국철도공사", None,
)
KORAIL_GWANGMYEONG_KTX_SOURCE = (
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=206&key=879&nttNo=16729",
    "한국철도공사", "2022-09-15",
)
STATION_DISPLAY_SOURCES = {
    ("kr-gyeongbu-high-speed", "신경주"): KORAIL_GYEONGJU_NAME_SOURCE,
    ("korail-donghae-line", "포항"): KORAIL_KTX_MAJOR_STATIONS_SOURCE,
    ("korail-gangneung-line", "강릉"): KORAIL_KTX_MAJOR_STATIONS_SOURCE,
    ("kr-gyeongbu-high-speed", "울산"): KORAIL_KTX_MAJOR_STATIONS_SOURCE,
    ("kr-gyeongbu-high-speed", "광명"): KORAIL_KTX_MAJOR_STATIONS_SOURCE,
}
STATION_DISPLAY_NAMES.update({
    ("korail-donghae-line", "포항"): "포항역",
    ("korail-gangneung-line", "강릉"): "강릉역",
    ("kr-gyeongbu-high-speed", "울산"): "울산역",
    ("kr-gyeongbu-high-speed", "광명"): "광명역",
})
EXTRA_OPERATOR_STATION_LINES = {
    "korail-donghae-line", "korail-gangneung-line", "kr-gyeongbu-high-speed",
}
# 코레일은 2025-12-15 공지에서 12-30부터 중앙선 KTX-이음이
# 북울산역에 하루 4회 추가 정차한다고 안내했다. 역 위치는 고정 PBF의
# 역사 건물로 잡고, 선로 소속은 검증된 동해선 시설로 유지한다.
KORAIL_BUKULSAN_AREA = 1289575589
KORAIL_BUKULSAN_SOURCE = (
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=25904",
    "한국철도공사", "2025-12-15",
)
# Facility-specific labels: keep the source record, rename evidence and identity
# intact. Do not strip parenthesized names globally or match other facilities.
FACILITY_DISPLAY_NAMES = {"seoul-metro-4-409": "불암산"}
# Extra relation name prefixes used only to collect stops for facility lines.
STOP_RELATIONS = {"korail-gyooe-line": "교외선 무궁화호"}
# Official stops that the OSM route relations omit as stop members. The node is
# the operator-tagged station of that service; the name comes from the source.
EXTRA_LINE_STOPS = {
    "korail-donghae-metro": {7461024100: ("부산원동", ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=7509", "한국철도공사", "2020-03-26")),
                             BUKULSAN_STATION_NODE: ("북울산", DONGHAE_OPENING)},
    # The nationwide station file's coordinates are several hundred metres to
    # 20 km from these active KTX facilities. Keep canonical station nodes at
    # the stations and assign only the facility supported by Korail's service
    # notices; never infer transfers from track proximity.
    "korail-donghae-line": {9044855253: ("포항역", KORAIL_DONGHAE_KTX_SOURCE)},
    "korail-gangneung-line": {8223919750: ("강릉역", KORAIL_DONGHAE_KTX_SOURCE)},
    "kr-gyeongbu-high-speed": {
        1657629122: ("울산역", KORAIL_GYEONGBU_KTX_SOURCE),
        2847440772: ("광명역", KORAIL_GWANGMYEONG_KTX_SOURCE),
    },
    # node 10787176950: railway=station, operator=지티엑스에이운영주식회사
    "gtx-a-suseo-dongtan": {10787176950: ("성남", GTX_A_SUSEO_DONGTAN_STOPS)},
    "korail-jungbunaeryuk-line": {9104562711: ("감곡장호원", station_sources.KORAIL_JUNGBU_SOURCE)},
    "korail-seohae-line": {
        9931812354: ("서화성", ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=22901", "한국철도공사", "2024-10-22")),
        12304408905: ("화성시청", ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=22901", "한국철도공사", "2024-10-22")),
        9931812471: ("향남", ("https://media.asan.go.kr/develop/m_news/?PageNo=4&a_no=3&cate=news&m_mode=view&pds_no=2025112601573026232", "아산시", "2025-11-26")),
        9932899423: ("안중", ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=22901", "한국철도공사", "2024-10-22")),
        9932899568: ("인주", ("https://media.asan.go.kr/develop/m_news/?PageNo=4&a_no=3&cate=news&m_mode=view&pds_no=2025112601573026232", "아산시", "2025-11-26")),
        9932899576: ("합덕", ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=22901", "한국철도공사", "2024-10-22")),
    },
}
# Renamed stations: an older coordinate file keeps the old name while another
# official file already uses the new one. Keep one facility (the old-name
# record's id and coordinate) and show the new-name file's name as its name source.
STATION_RENAMES = {
    ("seoul-metro-4", "당고개"): "불암산",
    ("seoul-metro-7", "뚝섬유원지"): "자양",
}
# The 2026-06-30 files rename or respell these stations. Saved projects refer to
# station ids, so the id keeps the name it was first published with.
STATION_ID_NAMES = {
    ("seoul-metro-4", "능길"): "신길온천",
    ("korail-suin-bundang", "능길"): "신길온천",
    ("yongin-everline", "용인중앙시장"): "운동장·송담대",
    ("yongin-everline", "시청.용인대"): "시청·용인대",
    ("yongin-everline", "전대.에버랜드"): "전대·에버랜드",
}
# The 2026-06-30 files say 능길, but the station still runs as 신길온천 (OSM agrees).
STATION_DISPLAY_NAMES.update({
    ("seoul-metro-4", "능길"): "신길온천",
    ("korail-suin-bundang", "능길"): "신길온천",
    ("yongin-everline", "시청.용인대"): "시청·용인대",
    ("yongin-everline", "전대.에버랜드"): "전대·에버랜드",
    ("korail-gyeongchun", "가평"): "가평(자라섬·남이섬)",
})
# 불암산: the 2026-06-30 point sits 79 m along the same platforms.
RENAME_MATCH_LIMIT_M = 100.0
NATIONAL_STATION_LIST = 15067652
# Reviewed corrections from the SHA256-pinned 2호선 file in station_sources.
# Match the owner code as well as line/name: names alone cannot identify facilities.
OFFICIAL_COORDINATE_CORRECTIONS = {
    ("seoul-metro-2", "잠실새내", "217"): [127.086224, 37.511653],
    ("seoul-metro-2", "신답", "245"): [127.047048, 37.569847],
    ("seoul-metro-2", "용답", "244"): [127.050879, 37.562066],
}
CORRECTION_DATASET = 15041301
CORRECTION_OSM_LIMIT_M = 100.0
SHARED_STATION_SOURCES = {
    "https://www.molit.go.kr/USR/I0204/m_45/dtl.jsp?idx=17423",
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=15668",
    "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=18420",
}
SEOWONJU_OPERATION_SOURCE = "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=7671"


def verify_seowonju(records, handler, geometry):
    """Keep one reviewed official facility/coordinate pair, fail on drift."""
    official = [r for r in records if r["datasetId"] == NATIONAL_STATION_LIST
                and station_sources.normalize(r["name"]) == "서원주"]
    candidates = [r for r in records
                  if (r["datasetId"] == 15127532 and r["lineId"] == "korail-jungang-line")
                  or (station_sources.normalize(r["name"]) == "서원주"
                      and (r["datasetId"] != NATIONAL_STATION_LIST or r["coordinate"] is not None))]
    if not candidates:
        if not official:
            return  # unrelated partial fixtures contain neither source row
        raise ValueError("Missing reviewed Seowonju coordinate row")
    if len(candidates) != 1:
        raise ValueError("Ambiguous reviewed Seowonju coordinate records")
    record = candidates[0]
    target = "korail-jungang-line"
    coordinate = [127.839965, 37.349082]
    if not (record["datasetId"] == 15127532 and record["name"] == "서원주" and record["lineId"] == target
            and record["code"] is None and record["coordinate"] == coordinate
            and record["sourceName"] == "한국철도공사"
            and record["sourceUrl"] == station_sources.DATA_GO.format(15127532)
            and record["sourceDate"] == "2024-04-01"
            and record.get("nameSourceName") == station_sources.KR
            and record.get("nameSourceUrl") == station_sources.DATA_GO.format(NATIONAL_STATION_LIST)):
        raise ValueError("Reviewed Seowonju coordinate identity differs")
    if not (len(official) == 1 and official[0]["lineId"] == target
            and official[0]["coordinate"] is None and official[0]["code"] is None
            and official[0]["sourceName"] == station_sources.KR
            and official[0]["sourceUrl"] == station_sources.DATA_GO.format(NATIONAL_STATION_LIST)
            and official[0]["sourceDate"] == "2025-07-11"):
        raise ValueError("Reviewed Seowonju official facility row differs")
    named = [(node_id, stop) for node_id, stop in handler.stops.items()
             if station_sources.normalize(stop["name"]) == "서원주"
             and stop.get("tags", {}).get("railway") == "station"]
    if len(named) != 1 or named[0][0] != 4826452445:
        raise ValueError("Missing/ambiguous reviewed Seowonju canonical station")
    canonical = named[0][1]
    tags = canonical["tags"]
    distance = geometry.distance(target, coordinate)
    if not (tags.get("public_transport") == "station" and tags.get("train") == "yes"
            and tags.get("operator") == "한국철도공사"
            and Point(project(*coordinate)).distance(Point(project(*canonical["coordinate"]))) <= SAME_NAME_LIMIT_M
            and distance is not None and distance <= STATION_TRACK_LIMIT_M):
        raise ValueError("Reviewed Seowonju canonical tags/coordinate/track differ")


def add_reviewed_station_membership(stations, handler, geometry):
    """One officially confirmed shared facility; never merge by name/proximity."""
    matches = [s for s in stations if s["id"] == "kr15041486-korail-gyeonggang-부발"]
    if len(matches) != 1:
        return
    station = matches[0]
    target = "korail-jungbunaeryuk-line"
    if not (station["name"] == "부발" and station["lineIds"] == ["korail-gyeonggang"]
            and station["sourceName"] == station_sources.KR
            and station["sourceUrl"] == station_sources.DATA_GO.format(15041486)
            and station["sourceDate"] == "2026-06-30"
            and station["coordinate"] == [127.490303, 37.260411]):
        return
    canonical = handler.stops.get(5930638324)
    stop = handler.stops.get(8298761367)
    if canonical is None or stop is None:
        return
    tags = canonical.get("tags", {})
    if not (canonical["name"] == stop["name"] == "부발"
            and tags.get("railway") == "station" and tags.get("public_transport") == "station"
            and tags.get("train") == "yes" and tags.get("operator") == "한국철도공사"
            and stop.get("tags", {}).get("railway") == "stop"
            and stop.get("tags", {}).get("public_transport") == "stop_position"
            and stop.get("tags", {}).get("train") == "yes"):
        return
    if not any(r["id"] == 16275008 and r["tags"].get("route") == "train"
               and r["tags"].get("ref") == "204"
               and r["tags"].get("name") == "KTX 중부내륙선: 부발 → 충주"
               and 8298761367 in r["stops"] for r in handler.relations):
        return
    point = Point(project(*station["coordinate"]))
    distance = geometry.distance(target, station["coordinate"])
    if (distance is None or distance > STATION_TRACK_LIMIT_M
            or any(point.distance(Point(project(*s["coordinate"]))) > 50 for s in (canonical, stop))):
        return
    station["lineIds"].append(target)


def check_hash(path: Path, expected: str) -> None:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != expected:
        raise ValueError(f"Unexpected source hash: {path}: {digest}")


def save(name: str, value: object, compact: bool = False) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    options = {"separators": (",", ":")} if compact else {"indent": 1}
    (DATA / name).write_text(json.dumps(value, ensure_ascii=False, **options) + "\n", encoding="utf-8", newline="\n")


def metres(geometry: LineString) -> LineString:
    return LineString([project(x, y) for x, y in geometry.coords])


class OsmHandler(osmium.SimpleHandler):
    def __init__(self) -> None:
        super().__init__()
        self.extent = extent()
        self.ways: dict[int, dict] = {}
        self.stops: dict[int, dict] = {}
        self.station_areas: dict[int, dict] = {}
        self.relations: list[dict] = []

    def read(self, path):
        """C++ tag filtering preserves the full location cache before callbacks."""
        tags = [("railway", value) for value in RAILWAYS | {"station", "halt", "stop"}]
        tags += [("public_transport", value) for value in ("station", "stop_position")]
        tags += [("building", "train_station")]
        tags += [("route", value) for value in ("train", "subway", "light_rail", "monorail", "tram")]
        tags += [("construction:route", "subway")]
        tags += [("construction:railway", value) for value in ("station", "stop")]
        stream = osmium.FileProcessor(str(path)).with_locations("flex_mem").with_filter(osmium.filter.TagFilter(*tags))
        for item in stream:
            if item.is_node():
                self.node(item)
            elif item.is_way():
                self.way(item)
            elif item.is_relation():
                self.relation(item)

    def node(self, node) -> None:
        tags = node.tags
        opened = node.id in OPENED_STOP_NODES and tags.get("construction:railway") in {"station", "stop"}
        rail_mode = any(tags.get(mode) == "yes" for mode in ("train", "subway", "light_rail", "monorail", "tram"))
        stop_like = opened or tags.get("railway") in {"station", "halt", "stop"} or (tags.get("public_transport") in {"station", "stop_position"} and rail_mode)
        # Some stop positions carry only the Korean `name:ko` tag.
        name = tags.get("name") or tags.get("name:ko")
        if not stop_like or not name or not node.location.valid():
            return
        x, y = node.location.lon, node.location.lat
        if scope_inside([x, y]):
            self.stops[node.id] = {"name": name, "coordinate": [round(x, DIGITS), round(y, DIGITS)],
                                   "tags": {key: tags.get(key) for key in ("railway", "public_transport", "train", "operator")}}

    def way(self, way) -> None:
        railway = way.tags.get("railway")
        if way.id == KORAIL_BUKULSAN_AREA:
            try:
                coords = [(n.lon, n.lat) for n in way.nodes]
            except osmium.InvalidLocationError:
                coords = []
            name = way.tags.get("name:ko") or way.tags.get("name")
            if (name != "북울산역" or way.tags.get("building") != "train_station"
                    or len(coords) < 4 or coords[0] != coords[-1]):
                raise ValueError(f"Reviewed Bukulsan station area {way.id} differs")
            area = Polygon(coords)
            if not area.is_valid or area.area <= 0:
                raise ValueError(f"Reviewed Bukulsan station area {way.id} is invalid")
            center = area.centroid
            self.station_areas[way.id] = {"name": name, "coordinate": [center.x, center.y]}
        if railway not in RAILWAYS:
            return
        try:
            coords = [(n.lon, n.lat) for n in way.nodes]
        except osmium.InvalidLocationError:
            return
        if len(coords) < 2:
            return
        xs, ys = zip(*coords)
        if max(xs) < BBOX[0] or min(xs) > BBOX[2] or max(ys) < BBOX[1] or min(ys) > BBOX[3]:
            return
        self.ways[way.id] = {"railway": railway, "name": railway_way_name(way.tags),
                             "ref": way.tags.get("ref"), "coords": coords}

    def relation(self, relation) -> None:
        opened = opened_tags(relation.id, {key: relation.tags.get(key) for key in ("route", "ref", "name", "construction:route")})
        tags = {key: opened[key] for key in ("route", "ref", "name")}
        if tags["route"] not in {"train", "subway", "light_rail", "monorail", "tram"}:
            return
        members = opened_members(relation.id, [(m.type, m.ref, m.role) for m in relation.members])
        way_ids = [ref for kind, ref, _ in members if kind == "w"]
        if not any(ref in self.ways for ref in way_ids):
            return
        self.relations.append({
            "id": relation.id,
            "tags": tags,
            "ways": way_ids,
            "stops": [ref for kind, ref, role in members if kind == "n" and role.startswith("stop")],
        })


def clip_tracks(handler: OsmHandler) -> list[dict]:
    tracks = []
    for way_id, way in sorted(handler.ways.items()):
        line = LineString(way["coords"])
        clipped = line.intersection(handler.extent)
        pieces = [clipped] if clipped.geom_type == "LineString" else list(getattr(clipped, "geoms", []))
        index = 0
        for piece in pieces:
            if piece.geom_type != "LineString":
                continue
            coords = []
            for x, y in piece.coords:
                point = [round(x, DIGITS), round(y, DIGITS)]
                if not coords or coords[-1] != point:
                    coords.append(point)
            if len(coords) < 2:
                continue
            tracks.append({
                "id": f"osm-way-{way_id}-{index}",
                "geometry": {"type": "LineString", "coordinates": coords},
                "railway": way["railway"],
                "osmWayId": way_id,
                "sourceName": OSM_NAME,
                "sourceUrl": OSM_URL,
                "sourceDate": OSM_DATE,
            })
            index += 1
    return tracks


def map_lines(handler: OsmHandler, tracks: list[dict]) -> tuple[dict, dict]:
    """Return {lineId: set(trackIds)} and per-line evidence skeletons."""
    by_way = defaultdict(list)
    for track in tracks:
        by_way[track["osmWayId"]].append(track["id"])
    mapped: dict[str, set] = defaultdict(set)
    evidence: dict[str, dict] = {}
    for relation in handler.relations:
        line_id = classify(relation["tags"])
        if line_id is None:
            continue
        hits = [ref for ref in relation["ways"] if ref in by_way]
        entry = evidence.setdefault(line_id, {"method": "route_relation", "routeRelationIds": set(), "ways": set()})
        entry["routeRelationIds"].add(relation["id"])
        entry["ways"].update(hits)
        for ref in hits:
            mapped[line_id].update(by_way[ref])
    extra_route_names = {line_id: set(rule.get("additionalWayNames", []))
                         for line_id, rule in match_rules().items() if rule["method"] == "route_relation"}
    for way_id, way in handler.ways.items():
        for line_id in facility_lines(way["name"], way["ref"]):
            entry = evidence.setdefault(line_id, {"method": "way_name", "osmWayNames": set(), "ways": set()})
            entry["osmWayNames"].add(way["name"])
            entry["ways"].add(way_id)
            mapped[line_id].update(by_way.get(way_id, []))
        # A route relation can omit named turnbacks or service tracks that are
        # still part of the same operating facility. These extra ways must be
        # requested explicitly by the curated ledger rule.
        for line_id, names in extra_route_names.items():
            if way["name"] not in names:
                continue
            entry = evidence.get(line_id)
            if entry is None:
                continue
            entry.setdefault("osmWayNames", set()).add(way["name"])
            entry["ways"].add(way_id)
            mapped[line_id].update(by_way.get(way_id, []))
    return mapped, evidence


class LineGeometry:
    def __init__(self, tracks: list[dict], mapped: dict[str, set]) -> None:
        by_id = {track["id"]: track for track in tracks}
        self.lines = {
            line_id: MultiLineString([metres(LineString(by_id[t]["geometry"]["coordinates"])).coords for t in sorted(ids)])
            for line_id, ids in mapped.items() if ids
        }

    def distance(self, line_id: str, coordinate) -> float | None:
        geometry = self.lines.get(line_id)
        if geometry is None or coordinate is None:
            return None
        return Point(project(*coordinate)).distance(geometry)


def inside(coordinate) -> bool:
    return scope_inside(coordinate)


REGIONAL_SHARED_STATIONS = {
    "kr15067652-korail-chungbuk-line-충주": {
        "name": "충주역", "coordinate": [127.90958, 36.975797], "node": 368636118,
        "owner": "korail-chungbuk-line", "target": "korail-jungbunaeryuk-line",
        "source": station_sources.KORAIL_JUNGBU_SOURCE[0],
    },
    "kr15067652-korail-janghang-line-홍성": {
        "name": "홍성역", "coordinate": [126.680419, 36.599343], "node": 8664401956,
        "owner": "korail-janghang-line", "target": "korail-seohae-line",
        "source": "https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=22934",
    },
}


def add_regional_shared_membership(stations, handler, geometry):
    """Two reviewed shared station facilities; no name/proximity merging."""
    for station_id, expected in REGIONAL_SHARED_STATIONS.items():
        matches = [s for s in stations if s["id"] == station_id]
        if not matches:
            continue  # independent partial test fixtures do not carry these rows
        if len(matches) != 1:
            raise ValueError(f"Ambiguous shared facility {station_id}")
        station = matches[0]
        canonical = handler.stops.get(expected["node"])
        tags = canonical.get("tags", {}) if canonical else {}
        if not (station["name"] == expected["name"] and station["lineIds"] == [expected["owner"]]
                and station["coordinate"] == expected["coordinate"]
                and station["sourceUrl"] == station_sources.DATA_GO.format(NATIONAL_STATION_LIST)
                and station["sourceName"] == station_sources.KR and station["sourceDate"] == "2025-07-11"
                and canonical and station_sources.normalize(canonical["name"]) == station_sources.normalize(expected["name"])
                and tags.get("railway") == "station" and tags.get("public_transport") == "station"
                and tags.get("operator") == "한국철도공사" and tags.get("train") == "yes"):
            raise ValueError(f"Reviewed shared facility differs: {station_id}")
        for line_id in (expected["owner"], expected["target"]):
            distance = geometry.distance(line_id, station["coordinate"])
            if distance is None or distance > STATION_TRACK_LIMIT_M:
                raise ValueError(f"Shared facility is off physical track: {station_id} {line_id}")
        station["lineIds"].append(expected["target"])


def correct_seodaejeon(records, handler, geometry):
    """Pinned Korail correction for one KR facility row, preserving its id."""
    owner = "korail-honam-line"
    originals = [r for r in records if r["datasetId"] == NATIONAL_STATION_LIST
                 and r["lineId"] == owner and station_sources.normalize(r["name"]) == "서대전"]
    if not originals:
        return records, []
    # Parsers round coordinates to six decimals.
    corrected = [r for r in records if r["datasetId"] == 15127532 and r["lineId"] == owner
                 and r["name"] == "서대전" and r["coordinate"] == [127.403318, 36.322641]]
    node = handler.stops.get(6006354021)
    if len(originals) != 1 or len(corrected) != 1 or not node:
        raise ValueError("Missing/ambiguous reviewed Seodaejeon correction")
    original, candidate = originals[0], corrected[0]
    tags = node.get("tags", {})
    distance = geometry.distance(owner, candidate["coordinate"])
    if not (original["coordinate"] == [127.401657, 36.326388]
            and candidate["sourceUrl"] == station_sources.DATA_GO.format(15127532)
            and candidate["sourceName"] == "한국철도공사" and candidate["sourceDate"] == "2024-04-01"
            and tags.get("railway") == "station" and tags.get("operator") == "한국철도공사"
            and tags.get("train") == "yes" and distance is not None and distance <= STATION_TRACK_LIMIT_M
            and Point(project(*candidate["coordinate"])).distance(Point(project(*node["coordinate"]))) <= 50):
        raise ValueError("Reviewed Seodaejeon coordinate/identity differs")
    replacement = {**original, **{key: candidate[key] for key in ("coordinate", "sourceName", "sourceUrl", "sourceDate")}}
    return [replacement if r is original else r for r in records], [{
        "stationId": "kr15067652-korail-honam-line-서대전", "name": original["name"], "lineId": owner,
        "officialCoordinate": original["coordinate"], "officialSource": original["sourceUrl"],
        "problems": ["공단 좌표가 현재 서대전 시설과 불일치"], "resolution": "official dataset 15127532",
        "correctedCoordinate": candidate["coordinate"], "correctedSource": candidate["sourceUrl"],
    }]


def build_stations(records: list[dict], handler: OsmHandler, geometry: LineGeometry,
                   extra_stops: dict | None = None) -> tuple[list[dict], list[dict]]:
    verify_seowonju(records, handler, geometry)
    records, regional_corrections = correct_seodaejeon(records, handler, geometry)
    norm = station_sources.normalize
    stops_by_name = defaultdict(list)
    for node_id, stop in handler.stops.items():
        stops_by_name[norm(stop["name"])].append((node_id, stop))
    # Relation stop members per line, for OSM-only lines and replacements.
    line_stops = defaultdict(dict)
    for relation in handler.relations:
        line_id = classify(relation["tags"])
        for target, prefix in STOP_RELATIONS.items():
            if (relation["tags"].get("name") or "").startswith(prefix):
                line_id = target
        if line_id is None:
            continue
        for ref in relation["stops"]:
            if ref in handler.stops:
                line_stops[line_id].setdefault(ref, handler.stops[ref])
    extra_names = {}
    for line_id, nodes in (EXTRA_LINE_STOPS if extra_stops is None else extra_stops).items():
        for node_id, (expected, source) in nodes.items():
            if node_id not in handler.stops:
                raise ValueError(f"Missing official extra stop node {node_id} for {line_id}")
            if norm(handler.stops[node_id]["name"]) != norm(expected):
                raise ValueError(f"Extra stop node {node_id} is no longer named {expected}")
            # Also tagged when OSM later adds the node as a relation stop member.
            line_stops[line_id].setdefault(node_id, handler.stops[node_id])
            extra_names[(line_id, node_id)] = source

    stops_by_line_name = defaultdict(list)
    for line_id, stops in line_stops.items():
        for node_id, stop in stops.items():
            stops_by_line_name[(line_id, norm(stop["name"]))].append((node_id, stop))
    for line_id, node_id in extra_names:
        stop = handler.stops[node_id]
        if line_id in EXTRA_OPERATOR_STATION_LINES | {"korail-seohae-line", "korail-jungbunaeryuk-line"}:
            tags = stop.get("tags", {})
            if not (tags.get("railway") == "station" and tags.get("public_transport") == "station"
                    and tags.get("train") == "yes" and tags.get("operator") == "한국철도공사"):
                raise ValueError(f"Extra facility stop {node_id} lacks canonical operator station tags")
            stops_by_line_name[(line_id, norm(stop["name"]))] = [(node_id, stop)]

    def nearest_same_name(line_id: str, name: str):
        best = None
        for node_id, stop in stops_by_line_name.get((line_id, norm(name)), []):
            d = geometry.distance(line_id, stop["coordinate"])
            if d is not None and d <= STATION_TRACK_LIMIT_M and (best is None or d < best[0]):
                best = (d, node_id, stop)
        return best

    renamed = {}
    for (line_id, old), new in STATION_RENAMES.items():
        old_rows = [r for r in records if r["lineId"] == line_id and norm(r["name"]) == old]
        new_rows = [r for r in records if r["lineId"] == line_id and norm(r["name"]) == new]
        if not old_rows or not new_rows:
            continue
        a, b = old_rows[0]["coordinate"], new_rows[0]["coordinate"]
        if a is None or b is None or Point(project(*a)).distance(Point(project(*b))) > RENAME_MATCH_LIMIT_M:
            raise ValueError(f"Renamed station records disagree: {line_id} {old}->{new}")
        renamed[(line_id, old)] = new_rows[0]
    renamed_targets = {(line_id, STATION_RENAMES[(line_id, old)]) for line_id, old in renamed}

    stations, anomalies, seen = [], regional_corrections, set()
    for record in records:
        line_id, name = record["lineId"], record["name"].strip()
        if (line_id, norm(name)) in renamed_targets:
            continue  # represented by the old-name record below or above
        name_source = renamed.get((line_id, norm(name)))
        if name_source is not None:
            name = name_source["name"].strip()
        key = (line_id, norm(name))
        if key in seen:
            continue
        seen.add(key)
        coordinate = record["coordinate"]
        track_d = geometry.distance(line_id, coordinate)
        if record["datasetId"] == NATIONAL_STATION_LIST and (not inside(coordinate) or track_d is None or track_d > STATION_TRACK_LIMIT_M):
            # 전국 간선역 목록의 관련노선은 운행 계통 기준이라 시설 선로 밖 역·bbox 밖 역은 싣지 않는다.
            seen.discard(key)
            continue
        same = [Point(project(*coordinate)).distance(Point(project(*s["coordinate"])))
                for _, s in stops_by_name.get(norm(name), [])] if coordinate else []
        problems = []
        if coordinate is None:
            problems.append("원천 좌표 없음")
        elif not inside(coordinate):
            problems.append("bbox 밖 좌표")
        else:
            if track_d is not None and track_d > STATION_TRACK_LIMIT_M:
                problems.append(f"노선 선로와 {track_d:.0f}m")
            if same and min(same) > SAME_NAME_LIMIT_M:
                problems.append(f"같은 이름 OSM 역과 {min(same):.0f}m")
        if record["datasetId"] == 15099316:
            station_id = f"{line_id}-{record['code']}"
        else:
            station_id = f"kr{record['datasetId']}-{line_id}-{STATION_ID_NAMES.get(key, norm(name))}"
        item = {"id": station_id, "name": FACILITY_DISPLAY_NAMES.get(station_id, STATION_DISPLAY_NAMES.get(key, name)), "lineIds": [line_id], "coordinate": coordinate,
                "sourceName": record["sourceName"], "sourceUrl": record["sourceUrl"], "sourceDate": record["sourceDate"]}
        if "nameSourceUrl" in record:
            item.update({field: record[field] for field in ("nameSourceName", "nameSourceUrl")})
        if name_source is not None:
            item["nameSourceName"] = name_source["sourceName"]
            item["nameSourceUrl"] = name_source["sourceUrl"]
        elif line_id in LINE_NAME_SOURCES:
            item["nameSourceName"] = LINE_NAME_SOURCES[line_id][1]
            item["nameSourceUrl"] = LINE_NAME_SOURCES[line_id][0]
        elif key in STATION_DISPLAY_SOURCES:
            url, org, date = STATION_DISPLAY_SOURCES[key]
            item.update({"nameSourceName": org, "nameSourceUrl": url, "nameSourceDate": date})
        if problems:
            replacement = nearest_same_name(line_id, name)
            anomaly = {"stationId": station_id, "name": name, "lineId": line_id, "officialCoordinate": coordinate,
                       "officialSource": record["sourceUrl"], "problems": problems, "resolution": "coordinate:null"}
            expected = OFFICIAL_COORDINATE_CORRECTIONS.get((line_id, norm(name), record["code"])) if record["datasetId"] == 15099316 else None
            candidates = [r for r in records if expected is not None
                          and r["datasetId"] == CORRECTION_DATASET and r["lineId"] == line_id
                          and norm(r["name"]) == norm(name) and r["coordinate"] == expected
                          and r["sourceUrl"] == station_sources.DATA_GO.format(CORRECTION_DATASET)
                          and r["sourceName"] == station_sources.KR and r["sourceDate"] == "2025-12-30"]
            corrected = candidates[0] if len(candidates) == 1 else None
            corrected_distance = geometry.distance(line_id, expected) if corrected else None
            if (corrected is not None and replacement is not None and inside(expected)
                    and corrected_distance is not None and corrected_distance <= STATION_TRACK_LIMIT_M
                    and Point(project(*expected)).distance(Point(project(*replacement[2]["coordinate"]))) <= CORRECTION_OSM_LIMIT_M):
                item.update({field: corrected[field] for field in ("coordinate", "sourceName", "sourceUrl", "sourceDate")})
                anomaly["resolution"] = f"official dataset {CORRECTION_DATASET}"
                anomaly["correctedCoordinate"] = expected
                anomaly["correctedSource"] = corrected["sourceUrl"]
            elif replacement:
                _, node_id, stop = replacement
                item.update({"coordinate": stop["coordinate"], "sourceName": OSM_NAME, "sourceUrl": f"https://www.openstreetmap.org/node/{node_id}", "sourceDate": OSM_DATE})
                anomaly["resolution"] = f"OSM node {node_id}"
            else:
                item["coordinate"] = None
            anomalies.append(anomaly)
        stations.append(item)

    # Facility additions use only their curated canonical station nodes, never
    # every stop_position on a route relation or a nationwide name search.
    for line_id in sorted(OSM_STATION_LINES | {line for line, _ in extra_names}):
        for node_id, stop in sorted(line_stops.get(line_id, {}).items()):
            if line_id not in OSM_STATION_LINES and (line_id, node_id) not in extra_names:
                continue
            key = (line_id, norm(stop["name"]))
            if key in seen:
                continue
            seen.add(key)
            d = geometry.distance(line_id, stop["coordinate"])
            if d is not None and d > STATION_TRACK_LIMIT_M:
                anomalies.append({"stationId": f"osm-{line_id}-{node_id}", "name": stop["name"], "lineId": line_id,
                                  "officialCoordinate": None, "officialSource": None,
                                  "problems": [f"OSM 정차 노드가 선로와 {d:.0f}m"], "resolution": "제외"})
                continue
            display_name = STATION_DISPLAY_NAMES.get(key, stop["name"])
            item = {"id": f"osm-{line_id}-{STATION_ID_NODES.get((line_id, node_id), node_id)}", "name": display_name, "lineIds": [line_id],
                    "coordinate": stop["coordinate"], "sourceName": OSM_NAME,
                    "sourceUrl": f"https://www.openstreetmap.org/node/{node_id}", "sourceDate": OSM_DATE}
            if key in STATION_DISPLAY_SOURCES:
                url, org, date = STATION_DISPLAY_SOURCES[key]
                item.update({"nameSourceName": org, "nameSourceUrl": url})
                if date is not None:
                    item["nameSourceDate"] = date
            elif line_id in LINE_NAME_SOURCES:
                item["nameSourceName"] = LINE_NAME_SOURCES[line_id][1]
                item["nameSourceUrl"] = LINE_NAME_SOURCES[line_id][0]
            elif (line_id, node_id) in extra_names:
                url, org, date = extra_names[(line_id, node_id)]
                item["nameSourceName"] = org
                item["nameSourceUrl"] = url
                if date is not None:
                    item["nameSourceDate"] = date
            stations.append(item)
    area = getattr(handler, "station_areas", {}).get(KORAIL_BUKULSAN_AREA)
    if area is not None:
        line_id = "korail-donghae-line"
        key = (line_id, norm("북울산역"))
        if area["name"] != "북울산역" or key in seen:
            raise ValueError("Reviewed Bukulsan station identity differs or is duplicated")
        coordinate = [round(value, DIGITS) for value in area["coordinate"]]
        distance = geometry.distance(line_id, coordinate)
        if not inside(coordinate) or distance is None or distance > STATION_TRACK_LIMIT_M:
            raise ValueError("Reviewed Bukulsan station area is outside mapped Donghae Line tracks")
        url, org, date = KORAIL_BUKULSAN_SOURCE
        stations.append({"id": f"osm-{line_id}-way-{KORAIL_BUKULSAN_AREA}", "name": area["name"],
                         "lineIds": [line_id], "coordinate": coordinate, "sourceName": OSM_NAME,
                         "sourceUrl": f"https://www.openstreetmap.org/way/{KORAIL_BUKULSAN_AREA}",
                         "sourceDate": OSM_DATE, "nameSourceName": org, "nameSourceUrl": url,
                         "nameSourceDate": date})
    add_reviewed_station_membership(stations, handler, geometry)
    add_regional_shared_membership(stations, handler, geometry)
    ids = [item["id"] for item in stations]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate station ids")
    return stations, anomalies


def length_km(tracks_by_id: dict, ids: set) -> float:
    return round(sum(metres(LineString(tracks_by_id[t]["geometry"]["coordinates"])).length for t in ids) / 1000, 2)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--osm", type=Path, required=True)
    parser.add_argument("--stations-dir", type=Path, required=True)
    args = parser.parse_args()
    check_hash(args.osm, OSM_SHA)
    records = station_sources.load(args.stations_dir)

    handler = OsmHandler()
    handler.read(args.osm)
    tracks = clip_tracks(handler)
    mapped, evidence = map_lines(handler, tracks)
    tracks_by_way = defaultdict(list)
    for track in tracks:
        tracks_by_way[track["osmWayId"]].append(track["id"])
    for line_id, way_ids in fill_gaps(mapped, tracks_by_way, GAP_FILL_WAYS).items():
        evidence[line_id]["ways"].update(way_ids)
        evidence[line_id]["gapFillWayIds"] = way_ids
    lines = public_lines()
    operating = {line["id"] for line in lines if line["status"] == "operating"}
    missing = sorted(line_id for line_id in operating if not mapped.get(line_id))
    extra = sorted(set(mapped) - operating)
    if missing or extra:
        raise ValueError(f"Operating line mapping mismatch: missing={missing} extra={extra}")
    for line in lines:
        line["trackSegmentIds"] = sorted(mapped.get(line["id"], set()))

    geometry = LineGeometry(tracks, mapped)
    stations, anomalies = build_stations(records, handler, geometry)
    # 역이 정해진 뒤 범위 경계에서 잘린 시설 끝을 마지막 수록역에서 끊고, 거리 근거는 보정 후 선로로 다시 잰다.
    # Previous rectangular-boundary corrections must not cut newly included track.
    trims = {}
    geometry = LineGeometry(tracks, {line["id"]: set(line["trackSegmentIds"]) for line in lines})
    tracks_by_id = {track["id"]: track for track in tracks}
    rows = []
    for line in lines:
        if line["id"] not in operating:
            continue
        entry = evidence[line["id"]]
        distances = {s["id"]: round(geometry.distance(line["id"], s["coordinate"]), 1)
                     for s in stations if line["id"] in s["lineIds"] and s["coordinate"] is not None}
        row = {"lineId": line["id"], "method": entry["method"], "sourceName": OSM_NAME, "sourceUrl": OSM_URL, "sourceDate": OSM_DATE}
        if entry["method"] == "route_relation":
            row["routeRelationIds"] = sorted(entry["routeRelationIds"])
            if entry.get("osmWayNames"):
                row["osmWayNames"] = sorted(entry["osmWayNames"])
        else:
            row["osmWayNames"] = sorted(entry["osmWayNames"])
        if entry.get("gapFillWayIds"):
            row.update(gap_fill_evidence(entry["gapFillWayIds"], line["trackSegmentIds"], tracks_by_id, trims.get(line["id"])))
        if line["id"] in trims:
            trim = trims[line["id"]]
            row["boundaryTrim"] = {"stationId": trim["stationId"], "removedTrackCount": len(trim["removedTrackIds"]),
                                   "removedTrackIds": trim["removedTrackIds"],
                                   "splitTrackIds": [item["trackId"] for item in trim["splitTracks"]],
                                   "removedLengthM": trim["removedLengthM"]}
        row.update({
            "trackWayCount": len({tracks_by_id[track_id]["osmWayId"] for track_id in line["trackSegmentIds"]}),
            "trackSegmentCount": len(line["trackSegmentIds"]),
            "mappedLengthKm": length_km(tracks_by_id, set(line["trackSegmentIds"])),
            "stationDistancesM": distances,
            "stationDistanceMaxM": max(distances.values()) if distances else None,
        })
        rows.append(row)

    extra_station_sources = {source[0] for nodes in EXTRA_LINE_STOPS.values() for _, source in nodes.values()}
    sources = sorted({line["sourceUrl"] for line in lines} | {s[0] and station_sources.DATA_GO.format(s[0]) for s in station_sources.SOURCES}
                     | {s["nameSourceUrl"] for s in stations if "nameSourceUrl" in s} | {OSM_URL}
                     | extra_station_sources
                     | (SHARED_STATION_SOURCES if any(s["id"] == "kr15041486-korail-gyeonggang-부발"
                        and "korail-jungbunaeryuk-line" in s["lineIds"] for s in stations) else set())
                     | {row["source"] for station_id, row in REGIONAL_SHARED_STATIONS.items()
                        if any(s["id"] == station_id and row["target"] in s["lineIds"] for s in stations)}
                     | ({SEOWONJU_OPERATION_SOURCE} if any(s["id"] == "kr15127532-korail-jungang-line-서원주"
                                                        for s in stations) else set()))
    coverage = {
        "schemaVersion": 1, "regionId": "south-korea", "label": "대한민국 전국 철도", "bbox": list(BBOX),
        "referenceBbox": list(REFERENCE_BBOX),
        "sourceBoundary": SOURCE_BOUNDARY,
        "limitations": "대한민국 고정 OSM 추출 범위 내 자료만 수록. 북한·바다와 원천 누락은 전수 조사 또는 자료 없음으로 확정하지 않습니다.",
        "asOf": max(line["verifiedAt"] for line in lines), "completeness": "draft", "reviewedSources": sources,
    }
    save("coverage.json", coverage)
    save("rail-lines.json", lines)
    save("stations.json", stations, compact=True)
    save("track-segments.json", tracks, compact=True)
    save("route-mapping-evidence.json", {"rows": rows, "stationAnomalies": anomalies})
    audit_path = ROOT / "docs" / "audit" / "excluded-plans.json"
    audit_path.write_text(json.dumps(EXCLUDED_PLANS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"lines={len(lines)} operating={len(operating)} stations={len(stations)} tracks={len(tracks)} anomalies={len(anomalies)}")


if __name__ == "__main__":
    main()
