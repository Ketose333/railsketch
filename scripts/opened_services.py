"""Services that opened on 2026-12-31, one day after the pinned OSM extract.

The extract still tags them as under construction (`construction:route`,
`construction:railway`, `inactive_stop`) or ends the route relation at the old
terminus. Every correction names exact OSM ids and an operator source, so no
other construction object is ever read as running.
"""

BUSAN_OPENING = ("https://www.humetro.busan.kr/homepage/cyberstation/map.do", "부산교통공사", None)
DONGHAE_OPENING = ("https://www.kr.or.kr/boardCnts/view.do?boardID=52&boardSeq=1123252", "국가철도공단", "2026-12-30")

# 양산선 노포~북정, both directions.
OPENED_ROUTE_RELATIONS = {22229679, 22229684}
OPENED_STOP_NODES = {
    13483260324, 13483260325, 13483260321, 13483260322, 13483260244, 13483260245,
    13483260242, 13483260243, 13483260239, 13483260240, 13483260237, 13483260238,
}
# 부산 2호선 양산중앙, listed as `inactive_stop` by relations 2194999/8258657.
OPENED_INACTIVE_STOPS = {(2194999, 14351445920), (8258657, 14351445919)}

BUKULSAN_STATION_NODE = 6132712618
# 태화강~북울산: main-line ways from the last 태화강 stop position to the track
# node beside the 북울산 platform, one entry per direction.
DONGHAE_EXTENSION = {
    6708903: {"stop": 7860186478, "ways": (
        816493899, 1066026983, 816493897, 816493900, 536667174, 816493934, 816493935, 816493938, 816493939,
        816493941, 968558037, 816493943, 816493949, 654476543, 842561157, 842561161, 842561162, 654478569,
        842559031, 842559033, 842559030, 842559026, 842559023, 842559025, 968520984)},
    8272971: {"stop": 7860186479, "ways": (
        816493956, 636502838, 816493952, 154286469, 816493936, 816493937, 816493940, 816493942, 143754685,
        143754697, 968520983, 816493947, 816493948, 816493946, 842561158, 842561160, 842561163, 654476547,
        842559032, 1369159421, 842559034, 842559029, 842559028, 842559027, 842559024, 842559020, 842559018)},
}
DONGHAE_EXTENSION_WAYS = tuple(way for row in DONGHAE_EXTENSION.values() for way in row["ways"])
BUKULSAN_STOPS = {row["stop"] for row in DONGHAE_EXTENSION.values()}


def opened_tags(relation_id, tags):
    """Relation tags with the reviewed construction route read as running."""
    result = dict(tags)
    if relation_id in OPENED_ROUTE_RELATIONS and result.get("route") is None and result.get("construction:route"):
        result["route"] = result["construction:route"]
    return result


def opened_members(relation_id, members):
    """(type, ref, role) members with the reviewed inactive stops served."""
    return [(kind, ref, "stop") if kind == "n" and role == "inactive_stop" and (relation_id, ref) in OPENED_INACTIVE_STOPS
            else (kind, ref, role) for kind, ref, role in members]


def extended_members(relation_id, members):
    """Continue the 동해선 광역전철 relation past 태화강, at the end where it stops."""
    extension = DONGHAE_EXTENSION.get(relation_id)
    if extension is None or any(kind == "n" and ref == extension["stop"] for kind, ref, _ in members):
        return list(members)
    stop = [("n", extension["stop"], "stop")]
    ways = [("w", way, "") for way in extension["ways"]]
    # 6708903 runs 부전→태화강, 8272971 runs 태화강→부전.
    return [*members, *ways, *stop] if relation_id == 6708903 else [*stop, *ways, *members]
