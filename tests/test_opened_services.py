import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import opened_services as opened


class OpenedServicesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        read = lambda name: json.loads((ROOT / "public/data" / name).read_text(encoding="utf-8"))
        cls.lines = {line["id"]: line for line in read("rail-lines.json")}
        cls.stations = {station["id"]: station for station in read("stations.json")}
        cls.network = read("routing-network.json")

    def patterns(self, line_id):
        return [[self.stations[i]["name"] for i in p["stationIds"]] for p in self.network["patterns"] if p["serviceId"] == line_id]

    def test_only_reviewed_construction_relations_become_routes(self):
        tags = {"route": None, "construction:route": "subway", "name": "양산 밸리라인"}
        self.assertEqual(opened.opened_tags(22229679, tags)["route"], "subway")
        self.assertIsNone(opened.opened_tags(1, tags)["route"])

    def test_only_reviewed_inactive_stops_are_served(self):
        members = [("n", 14351445920, "inactive_stop"), ("n", 7, "inactive_stop"), ("w", 14351445920, "")]
        self.assertEqual(opened.opened_members(2194999, members),
                         [("n", 14351445920, "stop"), ("n", 7, "inactive_stop"), ("w", 14351445920, "")])
        self.assertEqual(opened.opened_members(1, members), members)

    def test_donghae_extension_is_added_once_at_the_taehwagang_end(self):
        members = [("n", 1, "stop"), ("w", 2, "")]
        down = opened.extended_members(6708903, members)
        self.assertEqual((down[:2], down[-1]), (members, ("n", 7860186478, "stop")))
        self.assertEqual(opened.extended_members(6708903, down), down)
        up = opened.extended_members(8272971, members)
        self.assertEqual((up[0], up[-2:]), (("n", 7860186479, "stop"), members))
        self.assertEqual(opened.extended_members(1, members), members)

    def test_yangsan_line_runs_both_ways_over_seven_stations(self):
        names = ["노포", "사송", "내송", "양산시청", "양산중앙", "신기", "북정"]
        line = self.lines["yangsan-line"]
        self.assertEqual((line["status"], line["verifiedAt"]), ("operating", "2026-12-31"))
        self.assertCountEqual(self.patterns("yangsan-line"), [names, names[::-1]])

    def test_line_2_and_donghae_reach_their_new_termini(self):
        for line_id, terminus, before in (("busan-metro-2", "양산중앙", "양산"), ("korail-donghae-metro", "북울산", "태화강")):
            patterns = self.patterns(line_id)
            self.assertIn([before, terminus], [p[-2:] for p in patterns], line_id)
            self.assertIn([terminus, before], [p[:2] for p in patterns], line_id)

    def test_renamed_stations_keep_their_published_ids(self):
        for station_id, name in (("kr15041303-seoul-metro-4-신길온천", "신길온천"), ("kr15041333-korail-suin-bundang-신길온천", "신길온천"),
                                 ("kr15041326-yongin-everline-운동장·송담대", "용인중앙시장(용인예술과학대)"),
                                 ("osm-busan-metro-3-5277755940", "수영")):
            self.assertEqual(self.stations[station_id]["name"], name)


if __name__ == "__main__":
    unittest.main()
