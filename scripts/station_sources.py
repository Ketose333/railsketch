"""Official station coordinate sources (pinned by SHA256) and their parsers.

The raw files are downloaded from data.go.kr into a cache directory outside the
repository (see docs/data-coverage-audit.md). Every dataset page states
`이용허락범위 제한 없음`. Parsers return plain records; build_baseline.py decides
ids, de-duplication and the OSM cross-check.
"""

import csv
import hashlib
import io
import json
import re
from pathlib import Path

DATA_GO = "https://www.data.go.kr/data/{}/fileData.do"
KR = "국가철도공단"
KORAIL_JUNGBU_SOURCE = ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=14864", "한국철도공사", "2021-12-24")
KORAIL_GANGNEUNG_SOURCE = ("https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=7472", "한국철도공사", "2020-01-31")
SEOWONJU_MEMBERSHIP_SOURCE = (DATA_GO.format(15067652), KR, "2025-07-11")
# This nationwide coordinate file has no line column. Membership is restricted
# to these separately evidenced facilities; names never infer other lines.
KORAIL_FACILITY_STATIONS = {
    "가남": ("korail-jungbunaeryuk-line", KORAIL_JUNGBU_SOURCE),
    "감곡장호원": ("korail-jungbunaeryuk-line", KORAIL_JUNGBU_SOURCE),
    "앙성온천": ("korail-jungbunaeryuk-line", KORAIL_JUNGBU_SOURCE),
    "만종": ("korail-gangneung-line", KORAIL_GANGNEUNG_SOURCE),
    "서원주": ("korail-jungang-line", SEOWONJU_MEMBERSHIP_SOURCE),
    "백마고지": ("korail-gyeongwon-line", ("https://www.ktdb.go.kr/DATA/pblcte/20250805092141083.pdf", "한국교통연구원 국가교통DB", None)),
    "신탄리": ("korail-gyeongwon-line", ("https://info.korail.com/info/contents.do?key=717", "한국철도공사", None)),
    "서대전": ("korail-honam-line", ("https://www.kr.or.kr/sub/info.do?m=05010402", "국가철도공단", None)),
}

# The portal's current files for these datasets are unusable: 15041487 (경의중앙선)
# holds Busan Line 1 rows and 15067652 drops operating stations. Their reviewed
# records are kept in the repository; the pinned hash is that of the JSON file.
RECORDS_PATH = Path(__file__).with_name("station_records.json")
RECORDS_SHA = "a4b77d302f36a7fb601bcf69652b90a09a30c935f1ae8dc51548d984621aa85c"
RECORD_DATASETS = {15041487, 15067652}

# (dataset id, sha256, parser, line id or None, publisher, dataset reference date)
SOURCES = [
    (15099316, "30e2eb633ac78904029b69fb0b9c48d3aee74b1493e93469af42837697421d08", "seoul_metro", None, "서울교통공사", "2025-08-14"),
    (15083751, "4fd138ac74d3e937b18762f0eb9b0013b5fc910380474dd0ef023affc2868d54", "incheon_metro", None, "인천교통공사", "2026-06-30"),
    (15041300, "79ddb61887749ac4c3b8729865d34ae61e25462ce16cc839921f8405b3149bf3", "kr_line", "seoul-metro-1", KR, "2026-06-30"),
    (15041301, "3715ca7cd8795311ec7634bcd9b7af7d3e3d83d57bdf56f324d8a093ec93b5f5", "kr_line", "seoul-metro-2", KR, "2025-12-30"),
    (15041302, "a6aff1a1d804dc8449cb1b1551700842f0c6203b421133425ed0eb42a0996c9b", "kr_line", "seoul-metro-3", KR, "2026-06-30"),
    (15041303, "b25df17de552cb2a7b87dd354f36b8109618ff1dca3bd7e638583e4b6546154a", "kr_line", "seoul-metro-4", KR, "2026-06-30"),
    (15041304, "5e7f70fa0b6ee255989610c62ceaea4b1343f891071c24f25a0193358310dde0", "kr_line", "seoul-metro-5", KR, "2026-06-30"),
    (15041305, "7b1e8d59eec0b4caa426720c89b1e09da8e39655d6cb3b94a2fc23d6214a2abb", "kr_line", "seoul-metro-6", KR, "2026-06-30"),
    (15041306, "1a5b268420a48b76c54082ecd40e958b2c3e7e994fef04424ae6ad8935edeed2", "kr_line", "seoul-metro-7", KR, "2026-06-30"),
    (15041334, "1ce51e7805f1a2ed6d2ea13c4810492547e97127943be15d06e61b69a55102ec", "kr_line", "seoul-metro-8", KR, "2026-06-30"),
    (15041335, "b10885a53fd68bb4434e45429697083762a73586bcbcf10a873616513f59088a", "kr_line", "seoul-metro-9", KR, "2026-06-30"),
    (15041333, "c459229480a6d47340631368d2dddb3fe1d5c6ae067c903a2b015687e8850132", "kr_line", "korail-suin-bundang", KR, "2026-06-30"),
    (15041337, "9df8f183e050f3f6444df9cfa0c70bda31b8f9a3aac4e7d379efb1ef97d27ee7", "kr_line", "shinbundang", KR, "2026-06-30"),
    (15041325, "3efc6b7ccc168c1cd24222d7e755198e5e6566324ad3720bb82e70d7b2ee1d62", "kr_line", "uijeongbu-lrt", KR, "2026-06-30"),
    (15041326, "f091a53aa4523dca73ed653b5dc90d93f0011de9e1775469b8535727cb7f146c", "kr_line", "yongin-everline", KR, "2026-06-30"),
    (15041331, "4c9fa28feff7d5dd58bc58be5a33d566610693e52a81db727898d55f1ada60dc", "kr_line", "arex-airport-railroad", KR, "2026-06-30"),
    (15041332, "bb92cde44b7f1f13134dbaa8092448aab22d5224a704d6aa5f7753d34e6d45bf", "kr_line", "incheon-airport-maglev", KR, "2026-06-30"),
    (15041483, "8125636700b6ba063a1fdbb83cab416f041af48ee3c6e2359619f788601fd440", "kr_line", "korail-gyeongchun", KR, "2026-06-30"),
    (15041486, "9752fabd6cece654a9d7375c7c25f8da50be41c542d456121fcc0c3de7af308f", "kr_line", "korail-gyeonggang", KR, "2026-06-30"),
    (15041487, RECORDS_SHA, "kr_line", "korail-gyeongui-jungang-main", KR, "2025-06-30"),
    (15067652, RECORDS_SHA, "kr_stations", None, KR, "2025-07-11"),
    (15127532, "5efb7af37f800b6632c19bb050ce81dce4ab0ae54998b718e581c377e2f232aa", "korail_facility", None, "한국철도공사", "2024-04-01"),
]

INCHEON_LINES = {"인천지하철 1호선": "incheon-metro-1", "인천지하철 2호선": "incheon-metro-2", "7호선": "seoul-metro-7"}
KR_STATION_LINES = {
    "경부선": "korail-gyeongbu",
    "경부선(고속)": "kr-gyeongbu-high-speed",
    "중앙선": "korail-jungang-line",
    "장항선": "korail-janghang-line",
    "충북선": "korail-chungbuk-line",
    "호남선": "korail-honam-line",
    "전라선": "korail-jeolla-line",
    "경전선": "korail-gyeongjeon-line",
    "동해선": "korail-donghae-line",
    "동해남부선": "korail-donghae-line",
    "동해본선": "korail-donghae-line",
    "영동선": "korail-yeongdong-line",
    "태백선": "korail-taebaek-line",
    "경북선": "korail-gyeongbuk-line",
    "대구선": "korail-daegu-line",
    "광주선": "korail-gwangju-line",
    "정선선": "korail-jeongseon-line",
    "진해선": "korail-jinhae-line",
    "목포보성선": "kr-mokpo-boseong-line",
}
# Related-line labels can describe passenger services using another facility.
# This source labels the Gwangju branch as Honam; never infer that ownership.
# Other records still require build_baseline's 300m owned-track cross-check.
KR_STATION_LINE_EXCLUSIONS = {
    "광주": {"호남선"},
    "극락강": {"호남선"},
}
# Membership comes from the official facility project page, not related labels.
HONAM_HIGH_SPEED_MEMBERSHIP_SOURCE = ("https://www.kr.or.kr/sub/info.do?m=05010202", KR, None)
KR_EXPLICIT_FACILITY_STATIONS = {
    **{name: ("kr-honam-high-speed", HONAM_HIGH_SPEED_MEMBERSHIP_SOURCE)
       for name in ("오송", "공주", "익산", "정읍", "광주송정")},
    "광주": ("korail-gwangju-line", ("https://www.ktdb.go.kr/DATA/pblcte/20250805092141083.pdf", "한국교통연구원 국가교통DB", None)),
}
# 경의중앙선 file rows on the Seoul Station branch only.
GYEONGUI_BRANCH_ONLY = {"서울", "신촌"}


def normalize(name: str) -> str:
    """Station name key: drop parenthetical sub-names, spaces and a trailing 역."""
    name = re.sub(r"\(.*?\)", "", name or "").replace(" ", "").strip()
    return name[:-1] if len(name) > 1 and name.endswith("역") else name


def file_path(directory: Path, dataset_id: int) -> Path:
    if dataset_id in RECORD_DATASETS:
        return RECORDS_PATH
    return directory / f"raw{dataset_id}"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _rows(path: Path) -> list[list[str]]:
    return list(csv.reader(io.StringIO(path.read_bytes().decode("cp949"))))


def _point(lon: str, lat: str) -> list[float] | None:
    try:
        x, y = float(lon), float(lat)
    except (TypeError, ValueError):
        return None
    return [round(x, 6), round(y, 6)] if x and y else None


def parse(kind: str, rows: list[list[str]], line_id: str | None) -> list[dict]:
    """Return records {lineId, name, code, coordinate} for one source file."""
    header, body = rows[0], [row for row in rows[1:] if any(cell.strip() for cell in row)]
    out = []
    if kind == "seoul_metro":
        assert header[:6] == ["연번", "호선", "고유역번호(외부역코드)", "역명", "위도", "경도"], header
        for row in body:
            out.append({"lineId": f"seoul-metro-{row[1]}", "name": row[3], "code": row[2], "coordinate": _point(row[5], row[4])})
    elif kind == "incheon_metro":
        assert header[1] == "역사명" and header[3] == "노선명" and header[9] == "역위도" and header[10] == "역경도", header
        for row in body:
            out.append({"lineId": INCHEON_LINES[row[3]], "name": row[1], "code": row[0], "coordinate": _point(row[10], row[9])})
    elif kind == "kr_line":
        assert header[2:5] == ["역명", "경도", "위도"], header
        for row in body:
            target = line_id
            if line_id == "korail-gyeongui-jungang-main" and normalize(row[2]) in GYEONGUI_BRANCH_ONLY:
                target = "korail-gyeongui-seoul-branch"
            out.append({"lineId": target, "name": row[2], "code": None, "coordinate": _point(row[3], row[4])})
    elif kind == "korail_facility":
        assert header[1:4] == ["역명", "위도", "경도"], header
        allowed_names = set()
        for row in body:
            name = normalize(row[1])
            membership = KORAIL_FACILITY_STATIONS.get(name)
            if membership is None:
                continue
            if name in allowed_names:
                raise ValueError(f"Ambiguous nationwide station name: {name}")
            allowed_names.add(name)
            target, source = membership
            out.append({"lineId": target, "name": row[1], "code": None,
                        "coordinate": _point(row[3], row[2]),
                        "nameSourceName": source[1], "nameSourceUrl": source[0]})
    elif kind == "kr_stations":
        assert header[1] == "위도좌표" and header[3] == "관련노선" and header[5] == "역이름" and header[8] == "경도좌표", header
        for row in body:
            related = {part.strip() for part in row[3].split(",")}
            excluded = KR_STATION_LINE_EXCLUSIONS.get(normalize(row[5]), set())
            emitted = set()
            for label, target in KR_STATION_LINES.items():
                if label in related and label not in excluded and target not in emitted:
                    out.append({"lineId": target, "name": row[5], "code": None, "coordinate": _point(row[8], row[1])})
                    emitted.add(target)
            membership = KR_EXPLICIT_FACILITY_STATIONS.get(normalize(row[5]))
            if membership is not None:
                target, source = membership
                if target not in emitted:
                    out.append({"lineId": target, "name": row[5], "code": None,
                                "coordinate": _point(row[8], row[1]),
                                "nameSourceName": source[1], "nameSourceUrl": source[0]})
    else:
        raise ValueError(kind)
    return out


def load(directory: Path) -> list[dict]:
    """Parse every pinned source in priority order (earlier wins on duplicates)."""
    records = []
    for dataset_id, expected, kind, line_id, publisher, date in SOURCES:
        path = file_path(directory, dataset_id)
        actual = sha256(path)
        if actual != expected:
            raise ValueError(f"Changed station source {path.name}: {actual}")
        rows = (json.loads(path.read_text(encoding="utf-8"))[str(dataset_id)] if dataset_id in RECORD_DATASETS
                else parse(kind, _rows(path), line_id))
        for record in rows:
            record.update({"datasetId": dataset_id, "sourceName": publisher, "sourceUrl": DATA_GO.format(dataset_id), "sourceDate": date})
            records.append(record)
    return records
