"""New cities keep OSM coordinates and service/facility identities separate."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from rail_line_ledger import match_rules, public_lines
from station_sources import parse


class NewCitySourcesTest(unittest.TestCase):
    def station_rows(self, name, related):
        return [
            ["", "위도좌표", "", "관련노선", "", "역이름", "", "", "경도좌표"],
            ["", "35.165", "", related, "", name, "", "", "126.909"],
        ]

    def test_city_services_are_unambiguous_and_numbered(self):
        lines = {item["id"]: item for item in public_lines()}
        rules = match_rules()
        for region, numbers in (("gwangju", (1,)), ("daegu", (1, 2, 3)), ("busan", (1, 2, 3, 4))):
            for number in numbers:
                ident = f"{region}-metro-{number}"
                self.assertEqual(lines[ident]["kind"], "service")
                self.assertEqual(lines[ident]["regionId"], region)
                self.assertEqual(lines[ident]["number"], str(number))
                self.assertEqual(rules[ident]["ref"], str(number))
                self.assertEqual(len(rules[ident]["prefixes"]), 1)
                self.assertNotIn("서울", rules[ident]["prefixes"][0])

    def test_daegyeong_service_is_separate_from_gyeongbu_facility(self):
        lines = {item["id"]: item for item in public_lines()}
        self.assertEqual(lines["korail-daegyeong"]["kind"], "service")
        self.assertEqual(match_rules()["korail-daegyeong"]["prefixes"], ["대경선:"])
        self.assertEqual(lines["korail-gyeongbu"]["kind"], "infrastructure")

    def test_new_facilities_use_exact_operating_names(self):
        rules = match_rules()
        expected = {
            "korail-jeolla-line": ["전라선"],
            "korail-gyeongjeon-line": ["경전선"],
            "korail-donghae-line": ["동해선", "동해본선"],
            "korail-yeongdong-line": ["영동선", "영동본선"],
            "korail-taebaek-line": ["태백선", "태백본선"],
            "korail-gyeongbuk-line": ["경북선"],
            "korail-daegu-line": ["대구선"],
            "korail-gwangju-line": ["광주선"],
            "kr-honam-high-speed": ["호남고속선"],
        }
        for ident, names in expected.items():
            self.assertEqual(rules[ident]["method"], "way_name")
            self.assertEqual(rules[ident]["names"], names)
        self.assertEqual(rules["korail-daegu-line"]["ref"], "30210")
        self.assertEqual(rules["korail-gwangju-line"]["ref"], "30704")

    def test_related_high_speed_services_do_not_infer_facilities(self):
        rows = self.station_rows("서울역", "전라선(고속),호남선(고속),대경선")
        self.assertEqual(parse("kr_stations", rows, None), [])

    def test_gwangju_branch_is_not_inferred_as_honam(self):
        for station in ("광주역", "극락강역"):
            rows = self.station_rows(station, "호남선,광주-광주송정 셔틀")
            records = parse("kr_stations", rows, None)
            self.assertNotIn("korail-honam-line", [r["lineId"] for r in records])
            if station == "광주역":
                self.assertEqual([r["lineId"] for r in records], ["korail-gwangju-line"])
                self.assertIn("ktdb.go.kr", records[0]["nameSourceUrl"])
            else:
                self.assertEqual(records, [])
        records = parse("kr_stations", self.station_rows("장성역", "호남선"), None)
        self.assertEqual([r["lineId"] for r in records], ["korail-honam-line"])

    def test_donghae_aliases_emit_one_facility_candidate(self):
        rows = self.station_rows("포항역", "동해선,동해남부선,동해본선")
        records = parse("kr_stations", rows, None)
        self.assertEqual([r["lineId"] for r in records], ["korail-donghae-line"])

    def test_exact_related_facility_labels_are_supported(self):
        for label, ident in (("전라선", "korail-jeolla-line"),
                             ("경전선", "korail-gyeongjeon-line"),
                             ("영동선", "korail-yeongdong-line"),
                             ("태백선", "korail-taebaek-line"),
                             ("경북선", "korail-gyeongbuk-line"),
                             ("대구선", "korail-daegu-line")):
            records = parse("kr_stations", self.station_rows("검증역", label), None)
            self.assertEqual([r["lineId"] for r in records], [ident])

    def test_honam_high_speed_membership_is_explicit(self):
        for name in ("오송", "공주", "익산", "정읍", "광주송정"):
            records = parse("kr_stations", self.station_rows(name + "역", ""), None)
            self.assertEqual([r["lineId"] for r in records], ["kr-honam-high-speed"])
            self.assertEqual(records[0]["nameSourceUrl"], "https://www.kr.or.kr/sub/info.do?m=05010202")
        self.assertEqual(parse("kr_stations", self.station_rows("나주역", "호남선(고속)"), None), [])

    def test_national_services_do_not_match_generic_facilities(self):
        rules = match_rules()
        self.assertEqual(rules["busan-gimhae-lrt"]["ref"], "BGL")
        self.assertEqual(rules["korail-donghae-metro"]["prefixes"], ["동해선 광역전철:"])
        self.assertEqual(rules["korail-donghae-line"]["method"], "way_name")

    def test_national_facilities_and_notes(self):
        lines = {item["id"]: item for item in public_lines()}
        rules = match_rules()
        self.assertEqual(rules["korail-jeongseon-line"]["ref"], "31502")
        self.assertEqual(rules["korail-jinhae-line"]["ref"], "30701")
        self.assertEqual(rules["kr-mokpo-boseong-line"]["ref"], "30711")
        for ident in ("korail-gyeongbu", "korail-chungbuk-line", "korail-jungbunaeryuk-line", "korail-honam-line"):
            self.assertNotIn("까지 확장", lines[ident]["note"])
            self.assertNotIn("300km", lines[ident]["note"])


if __name__ == "__main__":
    unittest.main()
