import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest


SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
spec = importlib.util.spec_from_file_location("validate_baseline", SCRIPTS / "validate_baseline.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
sys.path.insert(0, str(SCRIPTS))
from rail_line_ledger import LEDGER, GYEONGGI_NET2, INCHEON_NET2, SEOUL_NET2_NOTICE, public_lines  # noqa: E402
from route_classifier import classify, facility_lines  # noqa: E402
import station_sources  # noqa: E402
import build_baseline  # noqa: E402
import audit_unassigned_tracks  # noqa: E402

BBOX = list(build_baseline.BBOX)


def lines_by_id():
    return {line["id"]: line for line in module.read("rail-lines.json")}


class BaselineDataTest(unittest.TestCase):
    def test_station_freshness_overrides_are_in_committed_baseline(self):
        stations = module.read("stations.json")
        gyeongju = [s for s in stations if s["id"] == "kr15067652-kr-gyeongbu-high-speed-신경주"]
        bukulsan = [s for s in stations if s["id"] == f"osm-korail-donghae-line-way-{build_baseline.KORAIL_BUKULSAN_AREA}"]
        self.assertEqual(len(gyeongju), 1)
        self.assertEqual(gyeongju[0]["name"], "경주역")
        self.assertEqual(gyeongju[0]["nameSourceDate"], "2025-12-15")
        self.assertEqual(len(bukulsan), 1)
        self.assertEqual(bukulsan[0]["name"], "북울산역")
        self.assertEqual(bukulsan[0]["lineIds"], ["korail-donghae-line"])

    def test_current_korail_major_stations_use_their_canonical_facilities(self):
        stations = {s["id"]: s for s in module.read("stations.json")}
        expected = {
            "osm-korail-donghae-line-9044855253": ("포항역", "korail-donghae-line", [129.342678, 36.071233]),
            "osm-korail-gangneung-line-8223919750": ("강릉역", "korail-gangneung-line", [128.899398, 37.76452]),
            "osm-kr-gyeongbu-high-speed-1657629122": ("울산역", "kr-gyeongbu-high-speed", [129.13793, 35.551314]),
            "osm-kr-gyeongbu-high-speed-2847440772": ("광명역", "kr-gyeongbu-high-speed", [126.884698, 37.41638]),
        }
        for station_id, (name, line_id, coordinate) in expected.items():
            with self.subTest(station=station_id):
                station = stations[station_id]
                self.assertEqual(station["name"], name)
                self.assertEqual(station["lineIds"], [line_id])
                self.assertEqual(station["coordinate"], coordinate)
                self.assertEqual(station["sourceUrl"], f"https://www.openstreetmap.org/node/{station_id.rsplit('-', 1)[1]}")
                self.assertEqual(station["nameSourceName"], "한국철도공사")
                self.assertEqual(station["nameSourceUrl"], build_baseline.KORAIL_KTX_MAJOR_STATIONS_SOURCE[0])
                self.assertEqual(station["nameSourceDate"], "2026-07-13")

        routing = module.read("routing-network.json")
        expected_ids = set(expected)
        self.assertTrue(expected_ids <= set(routing["coverage"]["unsupportedStationIds"]))
        self.assertFalse(any(expected_ids.intersection(pattern["stationIds"]) for pattern in routing["patterns"]))

    def test_committed_data_contract(self):
        result = module.validate(include_building=False)
        self.assertGreaterEqual(result["lines"], 60)
        self.assertGreaterEqual(result["operating"], 30)
        self.assertGreaterEqual(result["stations"], 500)
        self.assertGreaterEqual(result["tracks"], 5000)
        self.assertLessEqual(result["initialLoadBytes"], 15_000_000)
        self.assertLess(result["staticFiles"], 20_000)
        self.assertLessEqual(result["obstacles"]["waterway"]["bytes"], 100_000_000)

    def test_coverage_is_national_draft(self):
        coverage = module.read("coverage.json")
        self.assertEqual(coverage["regionId"], "south-korea")
        self.assertEqual(coverage["completeness"], "draft")
        self.assertEqual(coverage["asOf"], max(line["verifiedAt"] for line in lines_by_id().values()))
        west, south, east, north = coverage["bbox"]
        # 춘천(경춘선)·신창(1호선)까지 수도권 전철 운행 구간을 포함한다.
        self.assertTrue(west <= 126.44 and east >= 127.73 and south <= 36.77 and north >= 38.1)

    def test_track_does_not_claim_route_identity(self):
        tracks = module.read("track-segments.json")
        self.assertTrue(all("lineId" not in item for item in tracks))
        self.assertIn("monorail", {item["railway"] for item in tracks})

    def test_candidate_lines_have_no_fabricated_alignment(self):
        lines = lines_by_id()
        self.assertTrue(all(line["geometry"] is None for line in lines.values()))
        self.assertTrue(all(line["trackSegmentIds"] == [] for line in lines.values() if line["status"] != "operating"))
        self.assertEqual(lines["molit-susaek-gwangmyeong-high-speed"]["status"], "basic_plan")
        self.assertEqual(lines["sinansan-yeouido-seoul-phase-2"]["status"], "network_plan")
        self.assertEqual(lines["sinansan-phase-1"]["status"], "construction")
        self.assertEqual(lines["gtx-b-seoul"]["status"], "construction")
        self.assertEqual(lines["gtx-c"]["status"], "construction")
        daejang = lines["daejang-hongdae"]
        self.assertEqual(daejang["status"], "construction")
        self.assertEqual(daejang["sourceName"], "국가철도공단")
        self.assertEqual(daejang["sourceUrl"], "https://www.kr.or.kr/sub/info.do?m=05010402")
        self.assertIsNone(daejang["sourceDate"])
        self.assertEqual(daejang["verifiedAt"], "2026-09-30")
        self.assertIn("공정률 9.7%('26.6월 기준)", daejang["note"])
        cheonan = lines["cheonan-cheongju-airport-double-track"]
        self.assertEqual((cheonan["mode"], cheonan["status"]), ("conventional", "construction"))
        self.assertEqual(cheonan["sourceUrl"], "https://www.kr.or.kr/sub/info.do?m=05010302")
        self.assertIsNone(cheonan["sourceDate"])
        self.assertEqual(cheonan["verifiedAt"], "2026-09-30")
        self.assertIsNone(cheonan["geometry"])
        self.assertEqual(cheonan["trackSegmentIds"], [])
        self.assertEqual(cheonan["geometryQuality"], "unknown")
        self.assertIn("공정률 7.7%('26.6월 기준)", cheonan["note"])
        for line_id in ("gg-wolgot-baegot", "gg-deokjeong-okjeong", "ic-circular-3", "ic-gajwa-songdo",
                        "ic-line-1-songdo-8", "seoul-wirye-sinsa"):
            self.assertEqual(lines[line_id]["status"], "network_plan")
        northwest = lines["shinbundang-northwest-yongsan-samsong"]
        self.assertEqual(northwest["status"], "network_plan")
        self.assertIn("확정 경유지가 아님", northwest["note"])

    def test_pilot_color_keys_survive(self):
        lines = lines_by_id()
        for line_id in ("seoul-metro-1", "seoul-metro-6", "korail-gyeongui-jungang-main", "korail-gyeongui-seoul-branch", "arex-airport-railroad", "gtx-a-north"):
            self.assertEqual(lines[line_id]["status"], "operating")

    def test_design_projects_keep_official_stage_and_no_invented_alignment(self):
        lines = lines_by_id()
        design_projects = {
            "chungbuk-line-speed-up": ("청주공항~봉양", "85.5km", "신설선 44.8km", "기존선 개량 40.7km", "설계 중"),
            "seokmun-industrial-access": ("합덕~석문산단", "31.2km", "기본설계 중", "1.0%", "실제 공사 착수 근거로 해석하지 않음"),
        }
        ledger = {row["id"]: row for row in public_lines()}
        for line_id, note_parts in design_projects.items():
            with self.subTest(line_id=line_id):
                line = lines[line_id]
                self.assertEqual(line, ledger[line_id])
                self.assertEqual((line["mode"], line["status"]), ("conventional", "basic_plan"))
                self.assertEqual((line["sourceName"], line["sourceUrl"]),
                                 ("국가철도공단", "https://www.kr.or.kr/sub/info.do?m=05010302"))
                self.assertIsNone(line["sourceDate"])
                expected_verified_at = "2026-10-05" if line_id == "seokmun-industrial-access" else "2026-09-30"
                self.assertEqual(line["verifiedAt"], expected_verified_at)
                self.assertIsNone(line["geometry"])
                self.assertEqual(line["geometryQuality"], "unknown")
                self.assertEqual(line["trackSegmentIds"], [])
                self.assertTrue(all(part in line["note"] for part in note_parts))
                self.assertIn("정확한 선형은 확인되지 않아", line["note"])
        self.assertEqual(lines["korail-chungbuk-line"]["status"], "operating")
        self.assertTrue(lines["korail-chungbuk-line"]["trackSegmentIds"])
        self.assertEqual(lines["cheonan-cheongju-airport-double-track"]["status"], "construction")

    def test_operating_routes_share_physical_tracks_without_copying_geometry(self):
        lines = {line_id: set(line["trackSegmentIds"]) for line_id, line in lines_by_id().items()}
        self.assertTrue(lines["seoul-metro-1"] & lines["korail-gyeongbu"])
        self.assertTrue(lines["korail-ktx-gyeongbu-seoul"] & lines["kr-gyeongbu-high-speed"])
        self.assertTrue(lines["korail-gyeongchun"] & lines["korail-gyeongchun-line"])

    def test_chungbuk_facility_owns_named_tracks_and_official_stations(self):
        line = lines_by_id()["korail-chungbuk-line"]
        self.assertEqual((line["mode"], line["status"]), ("conventional", "operating"))
        self.assertEqual(line["sourceUrl"], "https://www.data.go.kr/data/15067652/fileData.do")
        self.assertEqual(line["sourceDate"], "2025-07-11")
        self.assertEqual(line["verifiedAt"], "2026-09-30")
        self.assertGreaterEqual(len(line["trackSegmentIds"]), 100)
        stations = [station for station in module.read("stations.json")
                    if "korail-chungbuk-line" in station["lineIds"]]
        self.assertTrue({"조치원역", "오송역", "청주역", "오근장역", "청주공항역", "증평역", "음성역", "주덕역", "충주역"}
                        <= {station["name"] for station in stations})
        self.assertEqual([station["name"] for station in stations if station["coordinate"] is None], ["삼탄역"])
        evidence = {row["lineId"]: row for row in module.read("route-mapping-evidence.json")["rows"]}
        self.assertEqual(evidence["korail-chungbuk-line"]["osmWayNames"], ["충북선"])
        self.assertLessEqual(evidence["korail-chungbuk-line"]["stationDistanceMaxM"], 300)

    def test_airport_maglev_keeps_six_separate_stations_and_named_tracks(self):
        line = lines_by_id()["incheon-airport-maglev"]
        self.assertEqual((line["mode"], line["status"]), ("urban", "operating"))
        self.assertEqual(line["sourceUrl"], "https://www.airport.kr/ap_ko/985/subview.do")
        self.assertIsNone(line["sourceDate"])
        self.assertEqual(line["verifiedAt"], "2026-09-30")
        self.assertIn("15041332", line["note"])
        self.assertNotIn("역 좌표는 OSM", line["note"])
        self.assertEqual(len(line["trackSegmentIds"]), 9)
        stations = module.read("stations.json")
        maglev = [station for station in stations if "incheon-airport-maglev" in station["lineIds"]]
        self.assertEqual({station["name"] for station in maglev}, {
            "인천공항 제1 여객터미널", "장기주차장", "합동청사", "파라다이스시티", "워터파크", "용유",
        })
        self.assertEqual(len(maglev), 6)
        # 좌표는 국가철도공단 자기부상 역위치(15041332), 표시명은 공항공사 안내를 따른다.
        self.assertTrue(all(station["id"].startswith("kr15041332-incheon-airport-maglev-") for station in maglev))
        self.assertTrue(all(station["sourceName"] == "국가철도공단"
                            and station["sourceUrl"] == "https://www.data.go.kr/data/15041332/fileData.do"
                            and station["sourceDate"] == "2024-10-15"
                            for station in maglev))
        self.assertTrue(all(station["nameSourceName"] == "인천국제공항공사"
                            and station["nameSourceUrl"] == "https://www.airport.kr/ap_ko/985/subview.do"
                            for station in maglev))
        arex = [station for station in stations if "arex-airport-railroad" in station["lineIds"]
                and station_sources.normalize(station["name"]) == "인천공항1터미널"]
        self.assertEqual(len(arex), 1)
        first = next(station for station in maglev if station["name"] == "인천공항 제1 여객터미널")
        self.assertNotEqual(first["id"], arex[0]["id"])
        self.assertNotEqual(first["coordinate"], arex[0]["coordinate"])
        evidence = {row["lineId"]: row for row in module.read("route-mapping-evidence.json")["rows"]}
        maglev_evidence = evidence["incheon-airport-maglev"]
        self.assertEqual(maglev_evidence["routeRelationIds"], [7701183, 9931363])
        self.assertEqual(maglev_evidence["osmWayNames"], ["인천공항 자기부상철도"])
        self.assertEqual(maglev_evidence["trackWayCount"], 9)
        self.assertLessEqual(maglev_evidence["stationDistanceMaxM"], 300)

    def test_gangneung_line_expands_beyond_old_bbox_edge(self):
        line = lines_by_id()["korail-gangneung-line"]
        self.assertEqual((line["mode"], line["status"]), ("conventional", "operating"))
        self.assertEqual(line["sourceUrl"], "https://info.korail.com/info/contents.do?key=1612")
        self.assertIsNone(line["sourceDate"])
        self.assertEqual(line["verifiedAt"], "2026-09-30")
        self.assertGreaterEqual(len(line["trackSegmentIds"]), 34)
        tracks = {track["id"]: track for track in module.read("track-segments.json")}
        coords = [point for track_id in line["trackSegmentIds"]
                  for point in tracks[track_id]["geometry"]["coordinates"]]
        self.assertTrue(all(BBOX[0] <= x <= BBOX[2] and BBOX[1] <= y <= BBOX[3] for x, y in coords))
        self.assertTrue(all(x >= 127.83 for x, _ in coords))
        evidence = {row["lineId"]: row for row in module.read("route-mapping-evidence.json")["rows"]}
        self.assertEqual(evidence["korail-gangneung-line"]["osmWayNames"], ["경강선"])
        self.assertGreaterEqual(evidence["korail-gangneung-line"]["trackWayCount"], 34)
        self.assertIn("만종", [station["name"] for station in module.read("stations.json")
                          if "korail-gangneung-line" in station["lineIds"]])
        self.assertGreater(max(x for x, _ in coords), 128.8)

    def test_route_mapping_evidence_matches_ledger_method(self):
        rows = {row["lineId"]: row for row in module.read("route-mapping-evidence.json")["rows"]}
        rules = {item["id"]: item["_match"] for item in LEDGER if item["_match"]}
        self.assertEqual(set(rows), set(rules))
        for line_id, rule in rules.items():
            self.assertEqual(rows[line_id]["method"], rule["method"], line_id)

    def test_approved_local_network_lists_are_all_present_as_plans(self):
        lines = lines_by_id().values()
        self.assertEqual({line["name"] for line in lines if line["sourceUrl"] == GYEONGGI_NET2[0]}, {
            "월곶배곧선", "용인선 광교연장", "수원도시철도 1호선", "모란판교선", "성남도시철도 1호선", "성남도시철도 2호선",
            "김포골드라인 학운연장", "판교오포선", "동백신봉선", "가좌식사선", "대곡고양시청식사선", "덕정옥정선",
        })
        self.assertEqual({line["name"] for line in lines if line["sourceUrl"] == INCHEON_NET2[0]}, {
            "인천 순환3호선", "용현서창선", "송도트램", "부평연안부두선", "인천2호선 논현 연장", "영종트램", "가좌송도선",
        })
        self.assertTrue(all(line["status"] == "network_plan" and line["geometry"] is None
                            for line in lines if line["sourceUrl"] in {GYEONGGI_NET2[0], INCHEON_NET2[0]}))

    def test_seoul_second_network_notice_and_third_draft_stay_distinct(self):
        lines = lines_by_id()
        second = {
            "seoul-net2-gangbuk-hoengdan": "강북횡단선",
            "seoul-net2-mokdong": "목동선",
            "seoul-net2-nangok": "난곡선",
            "seoul-net2-seobu-south": "서부선 남부연장",
            "seoul-net2-sillim-north": "신림선 북부연장",
        }
        for line_id, name in second.items():
            row = lines[line_id]
            self.assertTrue(row["name"].startswith(name), line_id)
            self.assertIn("서울 2차", row["name"])
            self.assertEqual((row["mode"], row["status"]), ("urban", "network_plan"))
            self.assertEqual((row["sourceUrl"], row["sourceName"], row["sourceDate"]), SEOUL_NET2_NOTICE)
            self.assertEqual(row["verifiedAt"], "2026-09-30")
            self.assertIsNone(row["geometry"])
            self.assertEqual(row["trackSegmentIds"], [])
            self.assertEqual(row["geometryQuality"], "unknown")
        existing = {
            "seobu-line", "seoul-myeonmok", "ui-sinseol-banghak-extension",
            "seoul-line-4-express", "seoul-line-5-direct-link",
        }
        self.assertEqual(len(existing | set(second)), 10)
        self.assertTrue(existing <= lines.keys())
        self.assertTrue(all("제2차" in lines[line_id]["note"] for line_id in existing))
        third = {
            "seoul-net3-gangbuk-hoengdan", "seoul-net3-nangok", "seoul-net3-seonam",
            "seoul-net3-seobu-south", "seoul-net3-sillim-north",
        }
        self.assertTrue(all(lines[line_id]["status"] == "concept" for line_id in third))
        self.assertTrue(all("3차" in lines[line_id]["name"] for line_id in third))
        self.assertNotIn("seoul-line-9-phase-4-extra", lines)

    def test_molit_station_counts_and_official_stops_are_present(self):
        stations = module.read("stations.json")
        def names(line_id):
            return {station["name"] for station in stations if line_id in station["lineIds"]}
        # 국토교통부 광역철도·도시철도 운영현황(2025-01): 우이신설 13역.
        self.assertEqual(len(names("ui-sinseol")), 13)
        self.assertIn("보문", names("ui-sinseol"))
        self.assertEqual(names("gtx-a-suseo-dongtan"), {"수서", "성남", "구성", "동탄"})
        seongnam = next(s for s in stations if s["id"] == "osm-gtx-a-suseo-dongtan-10787176950")
        self.assertEqual((seongnam["nameSourceName"], seongnam["nameSourceUrl"]),
                         ("국토교통부", "https://www.korea.kr/news/policyNewsView.do?newsId=148927267"))

    def test_renamed_stations_are_one_facility_with_new_name_source(self):
        stations = module.read("stations.json")
        by_id = {station["id"]: station for station in stations}
        self.assertEqual(by_id["seoul-metro-4-409"]["name"], "불암산")
        self.assertEqual(by_id["seoul-metro-7-2730"]["name"], "자양(뚝섬한강공원)")
        self.assertEqual(by_id["seoul-metro-7-2730"]["nameSourceUrl"], "https://www.data.go.kr/data/15041306/fileData.do")
        for old in ("당고개", "뚝섬유원지"):
            self.assertFalse([s for s in stations if s["name"] == old])
        seen = {}
        for station in stations:
            if station["coordinate"] is None:
                continue
            for line_id in station["lineIds"]:
                key = (line_id, tuple(station["coordinate"]))
                self.assertNotIn(key, seen, f"{station['id']} duplicates {seen.get(key)}")
                seen[key] = station["id"]

    def test_station_anomalies_never_keep_the_rejected_coordinate(self):
        stations = {item["id"]: item for item in module.read("stations.json")}
        anomalies = module.read("route-mapping-evidence.json")["stationAnomalies"]
        self.assertTrue(anomalies)
        for anomaly in anomalies:
            if anomaly["stationId"] in stations and anomaly["officialCoordinate"] is not None:
                self.assertNotEqual(stations[anomaly["stationId"]]["coordinate"], anomaly["officialCoordinate"])
        yongdap = [a for a in anomalies if a["lineId"] == "seoul-metro-2" and a["name"] == "용답"]
        self.assertEqual(len(yongdap), 1)

    def test_station_distance_evidence_covers_every_located_line_station(self):
        stations = [
            {"id": "s1", "lineIds": ["line-a"], "coordinate": [126.1, 36.7]},
            {"id": "s2", "lineIds": ["line-a"], "coordinate": [126.2, 36.8]},
            {"id": "s3", "lineIds": ["line-a"], "coordinate": None},
            {"id": "s4", "lineIds": ["line-b"], "coordinate": [126.3, 36.9]},
        ]
        row = {"lineId": "line-a", "stationDistancesM": {"s1": 10.0, "s2": 20.0}, "stationDistanceMaxM": 20.0}
        module.validate_station_distances(row, stations)
        for distances in ({"s1": 10.0}, {"s1": 10.0, "s2": 20.0, "s3": 3.0},
                          {"s1": 10.0, "s2": 20.0, "s4": 3.0}):
            with self.assertRaises(AssertionError):
                module.validate_station_distances({**row, "stationDistancesM": distances}, stations)


class LedgerAndClassifierTest(unittest.TestCase):
    def test_ledger_rows_are_public_and_sourced(self):
        rows = public_lines()
        self.assertEqual(len({row["id"] for row in rows}), len(rows))
        for row in rows:
            self.assertNotIn("_match", row)
            self.assertTrue(row["sourceUrl"].startswith("https://"), row["id"])
        operating = {item["id"] for item in LEDGER if item["status"] == "operating"}
        self.assertEqual(operating, {item["id"] for item in LEDGER if item["_match"]})

    def test_route_classification_requires_matching_service(self):
        self.assertEqual(classify({"route": "subway", "ref": "2", "name": "서울 지하철 2호선: 내선순환"}), "seoul-metro-2")
        self.assertEqual(classify({"route": "train", "ref": "GTX-A", "name": "수도권 광역급행철도 A선: 운정중앙 → 서울역"}), "gtx-a-north")
        self.assertEqual(classify({"route": "train", "ref": "GTX-A", "name": "수도권 광역급행철도 A선: 수서 → 동탄"}), "gtx-a-suseo-dongtan")
        self.assertEqual(classify({"route": "train", "ref": "경의·중앙", "name": "경의·중앙선: 서울역 → 문산"}), "korail-gyeongui-seoul-branch")
        self.assertEqual(classify({"route": "train", "ref": "경의·중앙", "name": "경의·중앙선: 문산 → 용문"}), "korail-gyeongui-jungang-main")
        self.assertIsNone(classify({"route": "railway", "ref": "1", "name": "수도권 전철 1호선"}))
        self.assertIsNone(classify({"route": "train", "ref": "GTX-D", "name": "GTX-D 서울역 구상"}))
        self.assertEqual(classify({"route": "monorail", "ref": "AM", "name": "인천공항 자기부상철도"}), "incheon-airport-maglev")

    def test_facility_lines_use_exact_way_names(self):
        self.assertEqual(facility_lines("경부선"), ["korail-gyeongbu"])
        self.assertEqual(facility_lines("경부고속선"), ["kr-gyeongbu-high-speed"])
        self.assertEqual(facility_lines("경부선-과천선 연결선로"), [])
        self.assertEqual(facility_lines("충북선"), ["korail-chungbuk-line"])
        self.assertEqual(facility_lines("충북선 연결선"), [])
        self.assertEqual(facility_lines("경강선", "201"), ["korail-gangneung-line"])
        self.assertEqual(facility_lines("경강선", "323"), [])
        self.assertEqual(facility_lines("경강선"), [])
        self.assertEqual(facility_lines(None), [])


class StationSourceTest(unittest.TestCase):
    def test_normalize_keeps_distinct_facilities_distinct(self):
        self.assertEqual(station_sources.normalize("서울역"), "서울")
        self.assertEqual(station_sources.normalize("판교(판교테크노밸리)"), "판교")
        self.assertEqual(station_sources.normalize("역곡"), "역곡")

    def test_parsers_map_rows_to_ledger_lines(self):
        seoul = station_sources.parse("seoul_metro", [
            ["연번", "호선", "고유역번호(외부역코드)", "역명", "위도", "경도", "작성일자", "작성기준일"],
            ["1", "1", "150", "서울역", "37.55315", "126.972533", "1974-02-28", "2025-08-14"],
        ], None)
        self.assertEqual(seoul, [{"lineId": "seoul-metro-1", "name": "서울역", "code": "150", "coordinate": [126.972533, 37.55315]}])
        gyeongui = station_sources.parse("kr_line", [
            ["철도운영기관", "선명", "역명", "경도", "위도"],
            ["코레일", "경의중앙", "신촌", "126.94", "37.56"],
            ["코레일", "경의중앙", "공덕", "126.95", "37.54"],
            ["코레일", "경의중앙", "상현", "", ""],
        ], "korail-gyeongui-jungang-main")
        self.assertEqual([row["lineId"] for row in gyeongui], ["korail-gyeongui-seoul-branch", "korail-gyeongui-jungang-main", "korail-gyeongui-jungang-main"])
        self.assertIsNone(gyeongui[2]["coordinate"])
        national = station_sources.parse("kr_stations", [
            ["주소", "위도좌표", "역등급", "관련노선", "열차정차횟수", "역이름", "소속지사", "역연혁", "경도좌표"],
            ["서울", "37.55", "1", "경부선,경부선(고속),호남선", "", "서울역", "", "", "126.97"],
        ], None)
        self.assertEqual({row["lineId"] for row in national}, {"korail-gyeongbu", "kr-gyeongbu-high-speed", "korail-honam-line"})
        chungbuk = station_sources.parse("kr_stations", [
            ["주소", "위도좌표", "역등급", "관련노선", "열차정차횟수", "역이름", "소속지사", "역연혁", "경도좌표"],
            ["충북", "36.721644", "1", "충북선", "", "청주공항역", "", "", "127.489648"],
        ], None)
        self.assertEqual(chungbuk, [{"lineId": "korail-chungbuk-line", "name": "청주공항역",
                                     "code": None, "coordinate": [127.489648, 36.721644]}])

    def test_anomalous_coordinate_needs_same_line_relation_stop(self):
        class Handler:
            stops = {
                1: {"name": "가역", "coordinate": [126.11, 36.71]},
                2: {"name": "가역", "coordinate": [126.111, 36.711]},
            }
            relations = [
                {"tags": {"route": "subway", "ref": "2", "name": "서울 지하철 2호선: 내선순환"}, "stops": [1]},
                {"tags": {"route": "subway", "ref": "1", "name": "수도권 전철 1호선"}, "stops": [2]},
            ]

        class Geometry:
            def distance(self, line_id, coordinate):
                return 0 if coordinate is not None else None

        record = {"lineId": "seoul-metro-2", "name": "가역", "code": "200", "coordinate": None,
                  "datasetId": 15099316, "sourceName": "공식", "sourceUrl": "https://example.com", "sourceDate": None}
        stations, anomalies = build_baseline.build_stations([record], Handler(), Geometry(), extra_stops={})
        self.assertEqual(stations[0]["coordinate"], [126.11, 36.71])
        self.assertEqual(anomalies[0]["resolution"], "OSM node 1")
        Handler.relations = [Handler.relations[1]]
        stations, anomalies = build_baseline.build_stations([record], Handler(), Geometry(), extra_stops={})
        self.assertIsNone(stations[0]["coordinate"])
        self.assertEqual(anomalies[0]["resolution"], "coordinate:null")
        suspect = {**record, "coordinate": [126.5, 37.5]}
        stations, anomalies = build_baseline.build_stations([suspect], Handler(), Geometry(), extra_stops={})
        self.assertIsNone(stations[0]["coordinate"])
        self.assertIn("같은 이름 OSM 역과", anomalies[0]["problems"][0])


    def test_renamed_station_keeps_old_record_id_in_either_order(self):
        class Handler:
            stops, relations = {}, []

        class Geometry:
            def distance(self, line_id, coordinate):
                return 0

        base = {"lineId": "seoul-metro-7", "coordinate": [127.0, 37.5], "sourceDate": None}
        old = {**base, "name": "뚝섬유원지", "code": "2730", "datasetId": 15099316,
               "sourceName": "서울교통공사", "sourceUrl": "https://example.com/seoul"}
        new = {**base, "name": "자양(뚝섬한강공원)", "code": None, "datasetId": 15041306,
               "sourceName": "국가철도공단", "sourceUrl": "https://example.com/kr"}
        for records in ([old, new], [new, old]):
            stations, _ = build_baseline.build_stations(records, Handler(), Geometry(), extra_stops={})
            self.assertEqual(len(stations), 1)
            self.assertEqual(stations[0]["id"], "seoul-metro-7-2730")
            self.assertEqual(stations[0]["name"], "자양(뚝섬한강공원)")
            self.assertEqual(stations[0]["nameSourceUrl"], "https://example.com/kr")
        far = {**new, "coordinate": [127.01, 37.5]}
        with self.assertRaises(ValueError):
            build_baseline.build_stations([old, far], Handler(), Geometry(), extra_stops={})
        alone, _ = build_baseline.build_stations([old], Handler(), Geometry(), extra_stops={})
        self.assertEqual(alone[0]["name"], "뚝섬유원지")
        self.assertNotIn("nameSourceUrl", alone[0])

    def test_gyeongju_station_name_uses_current_korail_name_source(self):
        class Handler:
            stops, relations = {}, []

        class Geometry:
            def distance(self, line_id, coordinate):
                return 0

        record = {"lineId": "kr-gyeongbu-high-speed", "name": "신경주역", "code": None,
                  "coordinate": [129.138925, 35.798341], "datasetId": 15067652,
                  "sourceName": station_sources.KR, "sourceUrl": station_sources.DATA_GO.format(15067652),
                  "sourceDate": "2025-07-11"}
        stations, _ = build_baseline.build_stations([record], Handler(), Geometry(), extra_stops={})
        self.assertEqual(stations[0]["id"], "kr15067652-kr-gyeongbu-high-speed-신경주")
        self.assertEqual(stations[0]["name"], "경주역")
        self.assertEqual(stations[0]["sourceDate"], "2025-07-11")
        self.assertEqual(stations[0]["nameSourceName"], "한국철도공사")
        self.assertEqual(stations[0]["nameSourceUrl"], build_baseline.KORAIL_GYEONGJU_NAME_SOURCE[0])
        self.assertEqual(stations[0]["nameSourceDate"], "2025-12-15")

    def test_buramsan_display_name_is_facility_specific_and_preserves_sources(self):
        class Handler:
            stops, relations = {}, []

        class Geometry:
            def distance(self, line_id, coordinate):
                return 0

        base = {"lineId": "seoul-metro-4", "coordinate": [127.079574, 37.670272],
                "sourceDate": "2024-12-31"}
        old = {**base, "name": "당고개", "code": "409", "datasetId": 15099316,
               "sourceName": "서울교통공사", "sourceUrl": "https://example.com/seoul"}
        new = {**base, "name": "불암산(당고개)", "code": None, "datasetId": 15041303,
               "sourceName": "국가철도공단", "sourceUrl": "https://example.com/kr"}
        expected = {"id": "seoul-metro-4-409", "name": "불암산", "lineIds": ["seoul-metro-4"],
                    "coordinate": base["coordinate"], "sourceDate": base["sourceDate"],
                    "sourceName": old["sourceName"], "sourceUrl": old["sourceUrl"],
                    "nameSourceName": new["sourceName"], "nameSourceUrl": new["sourceUrl"]}
        for records in ([old, new], [new, old]):
            stations, anomalies = build_baseline.build_stations(records, Handler(), Geometry(), extra_stops={})
            self.assertEqual(stations, [expected])
            self.assertEqual(anomalies, [])
            self.assertEqual(old["name"], "당고개")
            self.assertEqual(new["name"], "불암산(당고개)")

        other = {**old, "name": "불암산(당고개)", "code": "999"}
        stations, _ = build_baseline.build_stations([other], Handler(), Geometry(), extra_stops={})
        self.assertEqual(stations[0]["name"], "불암산(당고개)")
        self.assertEqual(stations[0]["id"], "seoul-metro-4-999")
        self.assertNotIn("nameSourceUrl", stations[0])
        with self.assertRaises(ValueError):
            build_baseline.build_stations([old, {**new, "coordinate": [127.1, 37.67]}],
                                          Handler(), Geometry(), extra_stops={})

    def test_stop_name_falls_back_to_korean_name_tag(self):
        class Location:
            lon, lat = 127.0195, 37.585
            def valid(self):
                return True

        class Node:
            def __init__(self, node_id, tags):
                self.id, self.tags, self.location = node_id, tags, Location()

        handler = build_baseline.OsmHandler()
        handler.node(Node(1, {"railway": "stop", "light_rail": "yes", "name:ko": "보문"}))
        handler.node(Node(2, {"railway": "stop", "light_rail": "yes", "name": "보문", "name:ko": "무시"}))
        handler.node(Node(3, {"railway": "stop", "light_rail": "yes", "name:en": "Bomun"}))
        self.assertEqual({k: v["name"] for k, v in handler.stops.items()}, {1: "보문", 2: "보문"})


    def test_official_extra_stop_is_added_with_its_name_source(self):
        class Handler:
            stops = {7: {"name": "성남", "coordinate": [127.12, 37.39]}}
            relations = []

        class Geometry:
            def distance(self, line_id, coordinate):
                return 10

        source = ("https://example.com/molit", "국토교통부", "2024-03-21")
        stations, _ = build_baseline.build_stations([], Handler(), Geometry(),
                                                    extra_stops={"gtx-a-suseo-dongtan": {7: ("성남", source)}})
        self.assertEqual([(s["id"], s["name"], s["nameSourceName"]) for s in stations],
                         [("osm-gtx-a-suseo-dongtan-7", "성남", "국토교통부")])
        with self.assertRaises(ValueError):
            build_baseline.build_stations([], Handler(), Geometry(), extra_stops={"gtx-a-suseo-dongtan": {8: ("성남", source)}})
        with self.assertRaises(ValueError):
            build_baseline.build_stations([], Handler(), Geometry(), extra_stops={"gtx-a-suseo-dongtan": {7: ("수서", source)}})

    def test_added_korail_major_station_requires_canonical_operator_station_tags(self):
        class Geometry:
            def distance(self, line_id, coordinate):
                return 2 if line_id == "korail-donghae-line" else None

        def handler(tags):
            return type("Handler", (), {"stops": {7: {"name": "포항", "coordinate": [129.342678, 36.071233], "tags": tags}}, "relations": []})()

        stop = {"railway": "station", "public_transport": "station", "train": "yes", "operator": "한국철도공사"}
        stations, anomalies = build_baseline.build_stations(
            [], handler(stop), Geometry(),
            extra_stops={"korail-donghae-line": {7: ("포항역", build_baseline.KORAIL_DONGHAE_KTX_SOURCE)}},
        )
        self.assertEqual(anomalies, [])
        self.assertEqual(stations[0]["name"], "포항역")
        self.assertEqual(stations[0]["lineIds"], ["korail-donghae-line"])
        self.assertEqual(stations[0]["nameSourceDate"], "2026-07-13")
        with self.assertRaises(ValueError):
            build_baseline.build_stations(
                [], handler({**stop, "operator": "다른 운영자"}), Geometry(),
                extra_stops={"korail-donghae-line": {7: ("포항역", build_baseline.KORAIL_DONGHAE_KTX_SOURCE)}},
            )


class FacilityStationTest(unittest.TestCase):
    def test_bukulsan_station_area_is_added_only_with_reviewed_identity_and_track(self):
        from types import SimpleNamespace

        center = (129.371775, 35.614725)
        ring = [(center[0] - 0.0001, center[1] - 0.0001), (center[0] + 0.0001, center[1] - 0.0001),
                (center[0] + 0.0001, center[1] + 0.0001), (center[0] - 0.0001, center[1] + 0.0001),
                (center[0] - 0.0001, center[1] - 0.0001)]
        handler = build_baseline.OsmHandler()
        way = SimpleNamespace(id=build_baseline.KORAIL_BUKULSAN_AREA,
                              tags={"building": "train_station", "name": "북울산역"},
                              nodes=[SimpleNamespace(lon=x, lat=y) for x, y in ring])
        handler.way(way)
        self.assertIn(build_baseline.KORAIL_BUKULSAN_AREA, handler.station_areas)

        class Geometry:
            def distance(self, line_id, coordinate):
                return 62 if line_id == "korail-donghae-line" else None

        stations, anomalies = build_baseline.build_stations([], handler, Geometry(), extra_stops={})
        self.assertEqual(anomalies, [])
        self.assertEqual(len(stations), 1)
        self.assertEqual(stations[0]["name"], "북울산역")
        self.assertEqual(stations[0]["lineIds"], ["korail-donghae-line"])
        self.assertEqual(stations[0]["sourceUrl"], f"https://www.openstreetmap.org/way/{build_baseline.KORAIL_BUKULSAN_AREA}")
        self.assertEqual(stations[0]["nameSourceName"], "한국철도공사")
        self.assertEqual(stations[0]["nameSourceDate"], "2025-12-15")

        bad = build_baseline.OsmHandler()
        with self.assertRaises(ValueError):
            bad.way(SimpleNamespace(id=build_baseline.KORAIL_BUKULSAN_AREA,
                                    tags={"building": "train_station", "name": "다른 역"},
                                    nodes=[SimpleNamespace(lon=x, lat=y) for x, y in ring]))

        class FarGeometry:
            def distance(self, line_id, coordinate):
                return 1000

        with self.assertRaises(ValueError):
            build_baseline.build_stations([], handler, FarGeometry(), extra_stops={})

    def test_nationwide_coordinate_parser_uses_only_evidenced_memberships(self):
        names = ["가남", "감곡장호원", "앙성온천", "만종", "서원주", "부발", "서울", "합덕"]
        rows = [["지역본부", "역명", "위도", "경도", "출입구 개수"]]
        rows.extend(["본부", name, "37.1", "127.5", "2"] for name in names)
        records = station_sources.parse("korail_facility", rows, None)
        self.assertEqual([r["name"] for r in records], names[:5])
        self.assertEqual([r["lineId"] for r in records], ["korail-jungbunaeryuk-line"] * 3 + ["korail-gangneung-line", "korail-jungang-line"])
        self.assertTrue(all(r["nameSourceName"] == "한국철도공사" for r in records[:4]))
        self.assertEqual(records[4]["nameSourceName"], station_sources.KR)
        self.assertEqual(records[4]["nameSourceUrl"], station_sources.DATA_GO.format(15067652))
        with self.assertRaises(ValueError):
            station_sources.parse("korail_facility", rows + [["다른본부", "가남", "38.1", "127.1", "2"]], None)

    def test_added_facility_stations_and_rejected_official_coordinate(self):
        stations = module.read("stations.json")
        expected = {"korail-jungbunaeryuk-line": {"부발", "가남", "감곡장호원", "앙성온천"},
                    "korail-gangneung-line": {"만종"},
                    "korail-seohae-line": {"서화성", "화성시청", "향남", "안중", "인주", "합덕"}}
        for line, names in expected.items():
            rows = [s for s in stations if line in s["lineIds"]]
            self.assertTrue(names <= {s["name"] for s in rows})
            # Bubal preserves its existing official name/coordinate source;
            # the added stations still require their separate name evidence.
            self.assertTrue(all(s["coordinate"] is not None for s in rows))
            self.assertTrue(all(s["nameSourceUrl"] for s in rows
                                if s["id"] != "kr15041486-korail-gyeonggang-부발" and not s["id"].startswith("kr15067652-")))
        official = [s for s in stations if s["id"].startswith("kr15127532-")]
        self.assertGreaterEqual(len(official), 5)
        gamgok = next(s for s in official if s["name"] == "감곡장호원")
        self.assertEqual(gamgok["coordinate"], [127.63562, 37.127043])
        self.assertEqual(gamgok["sourceUrl"], "https://www.openstreetmap.org/node/9104562711")
        self.assertGreaterEqual(sum(s["sourceName"] == "한국철도공사" for s in official), 4)
        anomalies = module.read("route-mapping-evidence.json")["stationAnomalies"]
        anomaly = next(a for a in anomalies if a["stationId"] == gamgok["id"])
        self.assertEqual(anomaly["officialCoordinate"], [127.3803, 37.0727])
        self.assertEqual(anomaly["resolution"], "OSM node 9104562711")
        seohae = [s for s in stations if "korail-seohae-line" in s["lineIds"] and s["id"] != "kr15067652-korail-janghang-line-홍성"]
        self.assertTrue(all(s["sourceName"] == build_baseline.OSM_NAME for s in seohae))
        self.assertEqual({s["nameSourceName"] for s in seohae}, {"한국철도공사", "아산시"})

    def test_canonical_facility_node_excludes_relation_stop_position(self):
        source = station_sources.KORAIL_JUNGBU_SOURCE
        class Handler:
            stops = {
                9104562711: {"name": "감곡장호원", "coordinate": [127.63562, 37.127043],
                             "tags": {"railway": "station", "public_transport": "station", "train": "yes", "operator": "한국철도공사"}},
                8: {"name": "감곡장호원", "coordinate": [127.63, 37.12]},
            }
            relations = [{"tags": {"route": "train", "name": "중부내륙선", "ref": None}, "stops": [8]}]
        class Geometry:
            def distance(self, line_id, coordinate):
                return 20_000 if coordinate == [127.3803, 37.0727] else (9 if coordinate == [127.63562, 37.127043] else 1)
        record = {"lineId": "korail-jungbunaeryuk-line", "name": "감곡장호원", "code": None,
                  "coordinate": [127.3803, 37.0727], "datasetId": 15127532,
                  "sourceName": "한국철도공사", "sourceUrl": station_sources.DATA_GO.format(15127532), "sourceDate": "2024-04-01"}
        rows, _ = build_baseline.build_stations([record], Handler(), Geometry(),
                  extra_stops={"korail-jungbunaeryuk-line": {9104562711: ("감곡장호원", source)}})
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["coordinate"], Handler.stops[9104562711]["coordinate"])
        Handler.stops[9104562711]["tags"]["operator"] = "다른 시설"
        with self.assertRaises(ValueError):
            build_baseline.build_stations([record], Handler(), Geometry(),
                  extra_stops={"korail-jungbunaeryuk-line": {9104562711: ("감곡장호원", source)}})


class SeowonjuStationTest(unittest.TestCase):
    def setUp(self):
        from types import SimpleNamespace
        self.official = {"datasetId": 15067652, "lineId": "korail-jungang-line", "name": "서원주역",
                         "code": None, "coordinate": None, "sourceName": station_sources.KR,
                         "sourceUrl": station_sources.DATA_GO.format(15067652), "sourceDate": "2025-07-11"}
        self.coordinate = {"datasetId": 15127532, "lineId": "korail-jungang-line", "name": "서원주",
                           "code": None, "coordinate": [127.839965, 37.349082], "sourceName": "한국철도공사",
                           "sourceUrl": station_sources.DATA_GO.format(15127532), "sourceDate": "2024-04-01",
                           "nameSourceName": station_sources.KR, "nameSourceUrl": station_sources.DATA_GO.format(15067652)}
        self.handler = SimpleNamespace(stops={4826452445: {"name": "서원주", "coordinate": [127.839395, 37.34853],
                           "tags": {"railway": "station", "public_transport": "station", "train": "yes", "operator": "한국철도공사"}}}, relations=[])
        self.geometry = SimpleNamespace(distance=lambda line, coordinate: None if coordinate is None else 78.46)

    def test_only_reviewed_official_coordinate_becomes_one_central_station(self):
        stations, anomalies = build_baseline.build_stations([self.official, self.coordinate], self.handler, self.geometry, extra_stops={})
        self.assertEqual(anomalies, [])  # rejected national null row is not a new anomaly history
        self.assertEqual(len(stations), 1)
        self.assertEqual(stations[0], {"id": "kr15127532-korail-jungang-line-서원주", "name": "서원주",
                         "lineIds": ["korail-jungang-line"], "coordinate": self.coordinate["coordinate"],
                         **{field: self.coordinate[field] for field in ("sourceName", "sourceUrl", "sourceDate", "nameSourceName", "nameSourceUrl")}})

    def test_official_facility_and_coordinate_identity_mismatches_fail(self):
        from copy import deepcopy
        mutations = [(0, "lineId", "korail-gangneung-line"), (0, "coordinate", [127.8, 37.3]),
                     (0, "sourceName", "다른 기관"), (0, "sourceUrl", "https://example.com"), (0, "sourceDate", "2026-01-01"),
                     (1, "datasetId", 1234), (1, "datasetId", 15067652), (1, "lineId", "korail-gangneung-line"), (1, "name", "다른역"), (1, "code", "different"),
                     (1, "coordinate", [127.839966, 37.349082]), (1, "sourceName", "다른 기관"),
                     (1, "sourceUrl", "https://example.com"), (1, "sourceDate", "2026-01-01"),
                     (1, "nameSourceName", "다른 기관"), (1, "nameSourceUrl", "https://example.com")]
        for index, field, value in mutations:
            with self.subTest(index=index, field=field):
                records = deepcopy([self.official, self.coordinate])
                records[index][field] = value
                with self.assertRaises(ValueError):
                    build_baseline.build_stations(records, self.handler, self.geometry, extra_stops={})
        for records in ([self.official], [self.coordinate], [self.official, self.official, self.coordinate], [self.official, self.coordinate, self.coordinate]):
            with self.assertRaises(ValueError):
                build_baseline.build_stations(records, self.handler, self.geometry, extra_stops={})
        self.assertEqual(build_baseline.build_stations([], self.handler, self.geometry, extra_stops={}), ([], []))

    def test_canonical_identity_tags_and_distances_must_agree(self):
        from copy import deepcopy
        from types import SimpleNamespace
        for field, value in (("railway", "stop"), ("public_transport", "stop_position"), ("train", "no"), ("operator", "다른 시설")):
            with self.subTest(field=field):
                handler = deepcopy(self.handler)
                handler.stops[4826452445]["tags"][field] = value
                with self.assertRaises(ValueError):
                    build_baseline.verify_seowonju([self.official, self.coordinate], handler, self.geometry)
        for stops in ({}, {1: self.handler.stops[4826452445]}, {**self.handler.stops, 2: self.handler.stops[4826452445]}):
            with self.assertRaises(ValueError):
                build_baseline.verify_seowonju([self.official, self.coordinate], SimpleNamespace(stops=stops), self.geometry)
        handler = deepcopy(self.handler)
        handler.stops[4826452445]["coordinate"] = [127.85, 37.35]
        with self.assertRaises(ValueError):
            build_baseline.verify_seowonju([self.official, self.coordinate], handler, self.geometry)
        for distance in (None, 301):
            with self.assertRaises(ValueError):
                build_baseline.verify_seowonju([self.official, self.coordinate], self.handler, SimpleNamespace(distance=lambda *args: distance))

    def test_committed_seowonju_has_only_central_facility_and_official_coordinate(self):
        stations = [s for s in module.read("stations.json") if station_sources.normalize(s["name"]) == "서원주"]
        self.assertEqual(len(stations), 1)
        self.assertEqual(stations[0]["id"], "kr15127532-korail-jungang-line-서원주")
        self.assertEqual(stations[0]["lineIds"], ["korail-jungang-line"])
        self.assertEqual(stations[0]["coordinate"], self.coordinate["coordinate"])
        self.assertEqual(stations[0]["sourceUrl"], self.coordinate["sourceUrl"])
        self.assertEqual(stations[0]["nameSourceUrl"], self.coordinate["nameSourceUrl"])


class UnassignedTrackAuditTest(unittest.TestCase):
    def test_every_unassigned_track_has_one_category(self):
        report = json.loads((SCRIPTS.parent / "docs" / "audit" / "unassigned-tracks.json").read_text(encoding="utf-8"))
        tracks = module.read("track-segments.json")
        mapped = {track_id for line in module.read("rail-lines.json") for track_id in line["trackSegmentIds"]}
        unassigned = {track["id"] for track in tracks if track["id"] not in mapped}
        ids = [row["trackId"] for row in report["rows"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(set(ids), unassigned)
        self.assertEqual(report["unassignedTracks"], len(unassigned))
        self.assertEqual(report["totalTracks"], len(tracks))
        self.assertEqual(list(report["counts"]), audit_unassigned_tracks.CATEGORY_ORDER)
        self.assertEqual(sum(report["counts"].values()), len(unassigned))
        for row in report["rows"]:
            self.assertIn(row["category"], audit_unassigned_tracks.CATEGORY_ORDER)
            self.assertTrue(row["reason"].strip())
            if row["category"] == "facility_track":
                self.assertIn(row["tags"].get("service"), audit_unassigned_tracks.FACILITY_SERVICES)

    def test_stored_categories_match_current_rules(self):
        report = json.loads((SCRIPTS.parent / "docs" / "audit" / "unassigned-tracks.json").read_text(encoding="utf-8"))
        for row in report["rows"]:
            relations = [{"id": rid, "route": None, "name": name} for rid, name in row.get("relations", [])]
            expected = audit_unassigned_tracks.classify(row["tags"], relations, row.get("nearLines", []))
            self.assertEqual((row["category"], row["reason"]), expected, row["trackId"])

    def test_classification_never_guesses_a_line(self):
        classify = audit_unassigned_tracks.classify
        self.assertEqual(classify({"service": "yard"}, [], [])[0], "facility_track")
        self.assertEqual(classify({"name": "수색직결선"}, [], [])[0], "connector")
        self.assertEqual(classify({}, [{"id": 1, "route": "monorail", "name": "월미바다열차"}], [])[0], "out_of_scope_service")
        self.assertEqual(classify({"usage": "military"}, [], [])[0], "non_public")
        self.assertEqual(classify({"name": "새 이름"}, [], ["seoul-metro-1"])[0], "unresolved")
        self.assertEqual(classify({}, [], ["seoul-metro-1"])[0], "unnamed_adjacent_to_mapped")
        self.assertEqual(classify({}, [], [])[0], "unresolved")
        unledgered = [{"id": 2, "route": "train", "name": "경강선 (원주~강릉)"}]
        self.assertEqual(classify({}, unledgered, [])[0], "unresolved")


def write_set(root: Path, kind: str, tiles: dict, clipped: bool) -> None:
    (root / "tiles").mkdir(parents=True)
    index_tiles = {}
    for key, items in tiles.items():
        if not items:
            index_tiles[key] = {"count": 0}
            continue
        data = (json.dumps(items) + "\n").encode("utf-8")
        (root / "tiles" / f"{key}.json").write_bytes(data)
        index_tiles[key] = {"count": len(items), "bytes": len(data)}
    index = {"schemaVersion": 1, "kind": kind, "tileSize": 0.02, "origin": [126.0, 36.5], "clipped": clipped,
             "sourceName": "OpenStreetMap contributors", "sourceUrl": "https://download.geofabrik.de/asia/south-korea.html",
             "sourceDate": "2026-09-28", "tiles": index_tiles}
    (root / "index.json").write_text(json.dumps(index), encoding="utf-8")


class ObstacleSetTest(unittest.TestCase):
    # Tile 5_10 covers lon 126.10~126.12, lat 36.70~36.72.
    LINE = {"id": "w1#0", "kind": "waterway", "geometry": {"type": "LineString", "coordinates": [[126.101, 36.701], [126.119, 36.719]]}}
    SQUARE = [[126.115, 36.715], [126.125, 36.715], [126.125, 36.725], [126.115, 36.725], [126.115, 36.715]]
    SMALL_BBOX = [126.1, 36.7, 126.14, 36.74]

    def check(self, kind, tiles, clipped):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / kind
            tiles = {**{key: [] for key in ("5_10", "6_10", "5_11", "6_11")}, **tiles}
            write_set(root, kind, tiles, clipped)
            return module.validate_obstacle_set(root, kind, self.SMALL_BBOX)

    def test_valid_clipped_set_with_explicit_empty_tile(self):
        result = self.check("waterway", {"5_10": [self.LINE], "6_10": [], "5_11": [], "6_11": []}, True)
        self.assertEqual((result["files"], result["features"]), (1, 1))

    def test_missing_empty_tile_index_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "waterway"
            write_set(root, "waterway", {"5_10": [self.LINE], "6_10": [], "5_11": []}, True)
            with self.assertRaises(AssertionError):
                module.validate_obstacle_set(root, "waterway", self.SMALL_BBOX)

    def test_clipped_piece_outside_its_tile_fails(self):
        outside = {**self.LINE, "geometry": {"type": "LineString", "coordinates": [[126.101, 36.701], [126.13, 36.719]]}}
        with self.assertRaises(AssertionError):
            self.check("waterway", {"5_10": [outside]}, True)

    def test_unclipped_building_may_repeat_in_overlapping_tiles(self):
        building = {"id": "w9", "kind": "building", "geometry": {"type": "Polygon", "coordinates": [self.SQUARE]}}
        result = self.check("building", {"5_10": [building], "6_10": [building], "5_11": [building], "6_11": [building]}, False)
        self.assertEqual(result["features"], 4)

    def test_wrong_kind_or_missing_file_fails(self):
        with self.assertRaises(AssertionError):
            self.check("waterway", {"5_10": [{**self.LINE, "kind": "building"}]}, True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "waterway"
            write_set(root, "waterway", {"5_10": [self.LINE], "6_10": [], "5_11": [], "6_11": []}, True)
            (root / "tiles" / "5_10.json").unlink()
            with self.assertRaises(FileNotFoundError):
                module.validate_obstacle_set(root, "waterway", self.SMALL_BBOX)

    def test_tile_outside_coverage_fails(self):
        with self.assertRaises(AssertionError):
            self.check("waterway", {"4_10": []}, True)


if __name__ == "__main__":
    unittest.main()
