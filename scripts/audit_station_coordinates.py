"""Compare OSM-sourced baseline stations with pinned official station files.

The report is review evidence only. A same-line/name match is a candidate,
not authorization to replace a station coordinate.
"""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
import re

from build_baseline import OSM_NAME
import station_sources

ROOT = Path(__file__).resolve().parents[1]
STATIONS_PATH = "public/data/stations.json"
ROUTE_EVIDENCE_PATH = "public/data/route-mapping-evidence.json"
EARTH_RADIUS_M = 6_371_008.8


def _digest(data):
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def _dataset_id(url):
    match = re.search(r"/data/(\d+)/fileData(?:\.do)?(?:\?|$)", url or "")
    return int(match.group(1)) if match else None


def _coordinate_status(point):
    if point is None:
        return "missing"
    if (not isinstance(point, list) or len(point) != 2
            or any(not isinstance(value, (int, float)) or not math.isfinite(value) for value in point)):
        return "malformed"
    lon, lat = point
    return "valid" if -180 <= lon <= 180 and -90 <= lat <= 90 else "out_of_range"


def _distance_m(first, second):
    if _coordinate_status(first) != "valid" or _coordinate_status(second) != "valid":
        return None
    lon1, lat1 = map(math.radians, first)
    lon2, lat2 = map(math.radians, second)
    dlon, dlat = lon2 - lon1, lat2 - lat1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return round(EARTH_RADIUS_M * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))


def _index_official_records(records):
    indexed = defaultdict(list)
    for row in records:
        required = (row.get("lineId"), row.get("name"), row.get("datasetId"))
        if not all(required):
            raise ValueError("Official station record is missing line, name, or dataset identity")
        indexed[(row["lineId"], station_sources.normalize(row["name"]))].append(row)
    return indexed


def _candidate_rows(station, indexed):
    found = []
    for line_id in station.get("lineIds", []):
        found.extend(indexed.get((line_id, station_sources.normalize(station.get("name", ""))), []))
    return sorted(found, key=lambda row: (row["datasetId"], row["sourceUrl"], row["sourceDate"] or ""))


def _source_row_matches(anomaly, records, coordinate_field):
    expected_url = anomaly.get("officialSource") if coordinate_field == "officialCoordinate" else anomaly.get("correctedSource")
    expected_point = anomaly.get(coordinate_field)
    dataset_id = _dataset_id(expected_url)
    if dataset_id is None or expected_url != station_sources.DATA_GO.format(dataset_id):
        return []
    return [row for row in records
            if row["datasetId"] == dataset_id
            and row["sourceUrl"] == expected_url
            and row["lineId"] == anomaly.get("lineId")
            and station_sources.normalize(row["name"]) == station_sources.normalize(anomaly.get("name", ""))
            and row.get("coordinate") == expected_point]


def build_report(root=ROOT, station_records=None, source_hashes=None):
    root = Path(root)
    station_bytes = (root / STATIONS_PATH).read_bytes()
    route_evidence_bytes = (root / ROUTE_EVIDENCE_PATH).read_bytes()
    stations = json.loads(station_bytes)
    route_evidence = json.loads(route_evidence_bytes)
    records = station_records if station_records is not None else station_sources.load(root.parent / "data-cache" / "stations")
    indexed = _index_official_records(records)
    osm_stations = [station for station in stations if station.get("sourceName") == OSM_NAME]
    if len({row.get("id") for row in osm_stations}) != len(osm_stations):
        raise ValueError("OSM-sourced baseline station IDs are duplicated")

    station_rows = []
    for station in sorted(osm_stations, key=lambda row: row["id"]):
        point = station.get("coordinate")
        if _coordinate_status(point) != "valid":
            raise ValueError(f"OSM-sourced baseline station has an invalid coordinate: {station.get('id')}")
        candidates = []
        for source in _candidate_rows(station, indexed):
            source_point = source.get("coordinate")
            candidates.append({
                "datasetId": source["datasetId"],
                "name": source["name"],
                "lineId": source["lineId"],
                "sourceName": source["sourceName"],
                "sourceUrl": source["sourceUrl"],
                "sourceDate": source["sourceDate"],
                "coordinate": source_point,
                "coordinateStatus": _coordinate_status(source_point),
                "distanceFromOsmPointM": _distance_m(source_point, point),
            })
        states = {candidate["coordinateStatus"] for candidate in candidates}
        if not candidates:
            review_status = "no_same_line_name_source"
        elif "valid" in states:
            review_status = "official_candidate_coordinate_available"
        elif "out_of_range" in states or "malformed" in states:
            review_status = "official_candidate_coordinate_invalid"
        else:
            review_status = "official_candidate_coordinate_missing"
        station_rows.append({
            "stationId": station["id"],
            "name": station["name"],
            "lineIds": station["lineIds"],
            "osmCoordinate": point,
            "osmSourceUrl": station.get("sourceUrl"),
            "osmSourceDate": station.get("sourceDate"),
            "reviewStatus": review_status,
            "officialCandidateRows": candidates,
        })

    anomalies = route_evidence.get("stationAnomalies")
    if not isinstance(anomalies, list):
        raise ValueError("route-mapping-evidence.stationAnomalies is missing")
    anomaly_rows = []
    for anomaly in anomalies:
        original_matches = _source_row_matches(anomaly, records, "officialCoordinate")
        corrected_matches = (_source_row_matches(anomaly, records, "correctedCoordinate")
                             if anomaly.get("correctedSource") else [])
        anomaly_rows.append({
            **anomaly,
            "officialSourceRowMatchCount": len(original_matches),
            "officialSourceRowVerified": bool(original_matches),
            "correctedSourceRowMatchCount": len(corrected_matches),
            "correctedSourceRowVerified": bool(corrected_matches) if anomaly.get("correctedSource") else None,
            "officialCoordinateStatus": _coordinate_status(anomaly.get("officialCoordinate")),
            "correctedCoordinateStatus": _coordinate_status(anomaly.get("correctedCoordinate"))
            if "correctedCoordinate" in anomaly else None,
        })
    if any(not row["officialSourceRowVerified"] for row in anomaly_rows):
        raise ValueError("An anomaly's official coordinate does not match its pinned source row")
    if any(row["correctedSourceRowVerified"] is False for row in anomaly_rows):
        raise ValueError("An anomaly's corrected coordinate does not match its pinned source row")

    review_counts = Counter(row["reviewStatus"] for row in station_rows)
    anomaly_resolution_counts = Counter(
        "official_correction" if row.get("correctedSource") else
        "osm_fallback" if str(row.get("resolution", "")).startswith("OSM node ") else
        "coordinate_null" if row.get("resolution") == "coordinate:null" else "other"
        for row in anomaly_rows
    )
    exact_station_ids = {row["stationId"] for row in station_rows if row["officialCandidateRows"]}
    candidate_station_distances = [min(candidate["distanceFromOsmPointM"] for candidate in row["officialCandidateRows"]
                                       if candidate["distanceFromOsmPointM"] is not None)
                                   for row in station_rows
                                   if any(candidate["distanceFromOsmPointM"] is not None
                                          for candidate in row["officialCandidateRows"])]
    summary = {
        "osmSourcedStationCount": len(station_rows),
        "sameLineNormalizedNameCandidateStationCount": len(exact_station_ids),
        "sameLineNormalizedNameCandidateRowCount": sum(len(row["officialCandidateRows"]) for row in station_rows),
        "noSameLineNameSourceStationCount": review_counts["no_same_line_name_source"],
        "candidateCoordinateAvailableStationCount": review_counts["official_candidate_coordinate_available"],
        "candidateCoordinateMissingStationCount": review_counts["official_candidate_coordinate_missing"],
        "candidateCoordinateInvalidStationCount": review_counts["official_candidate_coordinate_invalid"],
        "candidateCoordinateWithin300MOfOsmPointStationCount": sum(distance <= 300 for distance in candidate_station_distances),
        "candidateCoordinateBeyond300MOfOsmPointStationCount": sum(distance > 300 for distance in candidate_station_distances),
        "officialCoordinateAnomalyCount": len(anomaly_rows),
        "officialCoordinateAnomalySourceRowsVerified": sum(row["officialSourceRowVerified"] for row in anomaly_rows),
        "correctedCoordinateSourceRowsVerified": sum(row["correctedSourceRowVerified"] is True for row in anomaly_rows),
        "anomalyResolutionCounts": dict(sorted(anomaly_resolution_counts.items())),
    }
    return {
        "schemaVersion": 1,
        "matchingRule": "same normalized station name and exact baseline lineId; parenthetical labels, spaces, and trailing 역 are normalized",
        "coordinateUseNotice": "Comparison candidates do not replace baseline coordinates; exact station and coordinate authority require independent review.",
        "officialSourceFiles": source_hashes or [],
        "inputSha256": {
            STATIONS_PATH: _digest(station_bytes),
            ROUTE_EVIDENCE_PATH: _digest(route_evidence_bytes),
        },
        "summary": summary,
        "osmStations": station_rows,
        "officialCoordinateAnomalies": anomaly_rows,
    }


def render_markdown(report):
    summary = report["summary"]
    lines = [
        "# 공식 역 좌표와 OSM 출처 시설 대조",
        "",
        f"- 대조 규칙: `{report['matchingRule']}`",
        f"- OSM 출처 기준역: {summary['osmSourcedStationCount']}개",
        f"- 같은 노선·정규화 역명 공식 후보: {summary['sameLineNormalizedNameCandidateStationCount']}개 역, "
        f"원천 행 {summary['sameLineNormalizedNameCandidateRowCount']}개",
        f"- 같은 노선·역명 후보 없음: {summary['noSameLineNameSourceStationCount']}개",
        f"- 후보 좌표 유효 {summary['candidateCoordinateAvailableStationCount']}개, "
        f"누락 {summary['candidateCoordinateMissingStationCount']}개, "
        f"범위 오류 {summary['candidateCoordinateInvalidStationCount']}개",
        f"- 유효 후보의 현 OSM 표시점 거리: 300m 이내 {summary['candidateCoordinateWithin300MOfOsmPointStationCount']}개, "
        f"300m 초과 {summary['candidateCoordinateBeyond300MOfOsmPointStationCount']}개 (후보 거리 통계이며 자동 채택 기준 아님)",
        f"- 저장된 좌표 이상 {summary['officialCoordinateAnomalyCount']}건: "
        f"공식 원천 행 검증 {summary['officialCoordinateAnomalySourceRowsVerified']}건, "
        f"정정 원천 행 검증 {summary['correctedCoordinateSourceRowsVerified']}건",
        "",
        "## 같은 노선·역명 공식 후보",
        "",
        "| 역 | 노선 | 공식 원천 후보 | 공식 좌표 | OSM 좌표와 거리 | 검토 상태 |",
        "| --- | --- | --- | --- | ---: | --- |",
    ]
    for row in report["osmStations"]:
        if not row["officialCandidateRows"]:
            continue
        candidates = []
        for source in row["officialCandidateRows"]:
            candidates.append(f"[{source['datasetId']}]({source['sourceUrl']}) `{source['coordinate']}`")
        distances = [source["distanceFromOsmPointM"] for source in row["officialCandidateRows"]
                     if source["distanceFromOsmPointM"] is not None]
        distance = f"{min(distances)}m" if distances else "측정 불가"
        lines.append(f"| {row['name']} | `{', '.join(row['lineIds'])}` | {'<br>'.join(candidates)} | "
                     f"`{row['osmCoordinate']}` | {distance} | `{row['reviewStatus']}` |")
    lines.extend([
        "",
        "## 저장된 좌표 이상 검증",
        "",
        "| 역 | 노선 | 공식 좌표 상태 | 기존 처리 | 원천 행 확인 |",
        "| --- | --- | --- | --- | --- |",
    ])
    for row in report["officialCoordinateAnomalies"]:
        source_state = "원천 일치" if row["officialSourceRowVerified"] else "원천 불일치"
        if row.get("correctedSource"):
            source_state += "; 정정 원천 일치" if row["correctedSourceRowVerified"] else "; 정정 원천 불일치"
        lines.append(f"| {row['name']} | `{row['lineId']}` | `{row['officialCoordinateStatus']}` | "
                     f"{row.get('resolution', '')} | {source_state} |")
    lines.extend([
        "",
        "## 판정과 제한",
        "",
        "- OSM 출처 역 전체와 22개 SHA256 고정 공식 역 파일을 같은 시설 후보 기준으로 비교했습니다. 후보가 없다는 결과는 공식 좌표가 없다는 증명이 아니라, 이 고정 자료의 같은 노선·같은 정규화 역명 행에서 찾지 못했다는 뜻입니다.",
        "- 좌표 후보는 일치하는 역 시설과 공식 대표좌표를 입증하지 않습니다. 특히 다른 노선의 동명 역 좌표와 관광·주소 시설 좌표는 대체값으로 쓰지 않았습니다.",
        "- 범위 밖·결측 좌표는 원천 오류 또는 미제공으로 기록했습니다. 좌표를 임의 보정하지 않았으며 기존 공식 정정·OSM 대체·좌표 null 결정을 검증했습니다.",
        f"- {report['coordinateUseNotice']}",
        "",
    ])
    return "\n".join(lines)


def write_reports(root=ROOT, station_cache_dir=None):
    root = Path(root)
    cache = Path(station_cache_dir) if station_cache_dir else root.parent / "data-cache" / "stations"
    source_hashes = []
    for dataset_id, expected, _kind, _line_id, publisher, date in station_sources.SOURCES:
        path = station_sources.file_path(cache, dataset_id)
        actual = station_sources.sha256(path)
        if actual != expected:
            raise ValueError(f"Changed official station source {path.name}: {actual}")
        source_hashes.append({"datasetId": dataset_id, "sourceName": publisher, "sourceDate": date,
                              "sourceUrl": station_sources.DATA_GO.format(dataset_id), "sha256": actual})
    report = build_report(root, station_sources.load(cache), source_hashes)
    (root / "docs/audit/station-coordinate-comparison.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (root / "docs/audit/station-coordinate-comparison.md").write_text(
        render_markdown(report), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stations-dir", type=Path, help="Directory containing raw<dataset id> official source files")
    arguments = parser.parse_args()
    result = write_reports(station_cache_dir=arguments.stations_dir)
    print(json.dumps(result["summary"], ensure_ascii=False, sort_keys=True))
