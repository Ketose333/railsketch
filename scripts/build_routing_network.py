"""Build conservative passenger routing from pinned OSM topology and route stop roles.

Canonical station ids are matched ONLY by their published OSM node source, or a
stop_area that explicitly contains that node. No name/coordinate proximity join.
Missing stop positions, gaps and clipped tracks split patterns instead of joining.
Usage: python scripts/build_routing_network.py --osm PATH
"""
import argparse
import hashlib
import heapq
import json
import re
from types import SimpleNamespace
from collections import defaultdict
from pathlib import Path

from opened_services import BUKULSAN_STATION_NODE, BUKULSAN_STOPS, DONGHAE_OPENING, extended_members, opened_members, opened_tags

ROOT = Path(__file__).resolve().parents[1]
OSM_SHA = 'caa422d1e8bd544a8531197bc553cdbfeb08a82de9012c61a416d6f19add9bad'
SOURCE_DATE = '2026-12-30'


def evidence(relation_id):
    return dict(sourceName='OpenStreetMap contributors', sourceUrl=f'https://www.openstreetmap.org/relation/{relation_id}', sourceDate=SOURCE_DATE)


def ride_evidence(relation_id, start, end):
    # The pinned relation ends at 태화강, so the extension cites its opening notice.
    if {start, end} & BUKULSAN_STOPS:
        url, name, date = DONGHAE_OPENING
        return dict(sourceName=name, sourceUrl=url, sourceDate=date)
    return evidence(relation_id)


def extract(path, wanted_ways):
    import osmium
    class Handler(osmium.SimpleHandler):
        def __init__(self):
            super().__init__()
            self.ways, self.relations, self.areas, self.facilities, self.facility_points = {}, [], [], {}, {}
        def node(self, node):
            if node.tags.get('railway') == 'station':
                self.facilities[node.id] = dict(node.tags)
                self.facility_points[node.id] = [round(node.location.lon,6),round(node.location.lat,6)]
        def way(self, way):
            if way.id in wanted_ways:
                self.ways[way.id] = [(n.ref, [round(n.lon, 6), round(n.lat, 6)]) for n in way.nodes]
        def relation(self, relation):
            tags = opened_tags(relation.id, dict(relation.tags))
            members = extended_members(relation.id, opened_members(relation.id, [(m.type, m.ref, m.role) for m in relation.members]))
            if tags.get('public_transport') == 'stop_area':
                self.areas.append((relation.id, members))
            elif tags.get('route') in {'train', 'subway', 'light_rail', 'monorail', 'tram'}:
                self.relations.append(dict(id=relation.id, tags=tags, members=members))
    handler = Handler()
    handler.apply_file(str(path), locations=True)
    return handler


def physical_graph(ways, tracks):
    """Preserve original shared node ids; never intersect or nearest-snap ways."""
    graph, by_way = defaultdict(list), defaultdict(list)
    for track in tracks:
        by_way[int(track['osmWayId'])].append(track)
    for way_id, rows in ways.items():
        for track in by_way[way_id]:
            coords = track['geometry']['coordinates']
            # A clipped boundary vertex without an original node isn't attachable.
            indexes = {tuple(c): i for i, c in enumerate(coords)}
            for (a, ca), (b, cb) in zip(rows, rows[1:]):
                ia, ib = indexes.get(tuple(ca)), indexes.get(tuple(cb))
                if ia is None or ib is None or ib != ia + 1 or a == b:
                    continue
                distance = ((ca[0]-cb[0])**2 + (ca[1]-cb[1])**2)**0.5
                graph[a].append((b, way_id, track['id'], ia, ib, ca, cb, distance))
                graph[b].append((a, way_id, track['id'], ib, ia, cb, ca, distance))
    return graph


def path_between(graph, allowed, start, end):
    queue, costs, prev = [(0, start)], {start: 0}, {}
    while queue:
        cost, node = heapq.heappop(queue)
        if cost != costs[node]:
            continue
        if node == end:
            path = []
            while node != start:
                parent, edge = prev[node]
                path.append(edge)
                node = parent
            return list(reversed(path))
        for edge in graph.get(node, []):
            target, way_id, *_ = edge
            if way_id not in allowed:
                continue
            new = cost + edge[-1]
            if new < costs.get(target, float('inf')):
                costs[target], prev[target] = new, (node, edge)
                heapq.heappush(queue, (new, target))
    return None


def build(lines, stations, tracks, coverage, handler):
    from route_classifier import classify
    from rail_line_ledger import match_rules
    rules = match_rules()
    line_map = {line['id']: line for line in lines if line['status'] == 'operating' and line.get('kind') != 'infrastructure' and rules.get(line['id'],{}).get('method') == 'route_relation'}
    node_stations = defaultdict(list)
    reviewed = {'seoul-metro-1-151':5935738063,'seoul-metro-1-152':5863335699,'seoul-metro-1-153':7207442616,'seoul-metro-1-154':3426724598,'seoul-metro-1-159':5916874394,'seoul-metro-1-156':2028051082,'seoul-metro-1-157':355172758,'seoul-metro-1-158':7176735174,'seoul-metro-1-150': 8829280690, 'seoul-metro-4-426': 6036160343, 'seoul-metro-2-234': 6033314425, 'kr15041300-seoul-metro-1-신도림': 11237829305, 'seoul-metro-1-155': 5812233465, 'seoul-metro-4-421': 9454775467}
    # The official points of these stations are now used for display. Their stop
    # identity stays the OSM stop node that was published and reviewed before.
    reviewed_stops = {'kr15041483-korail-gyeongchun-광운대': 5887905555, 'kr15041483-korail-gyeongchun-망우': 3990991809, 'kr15041483-korail-gyeongchun-상봉': 5887905554}
    for station in stations:
        if station['id'] in reviewed_stops:
            node_stations[reviewed_stops[station['id']]].append(station)
            continue
        if station['id'] in reviewed:
            node = reviewed[station['id']]
            if node not in handler.facilities: raise ValueError('Reviewed canonical facility disappeared')
            node_stations[node].append(station)
            continue
        match = re.fullmatch(r'https://www\.openstreetmap\.org/node/(\d+)', station['sourceUrl'])
        if match:
            node_stations[int(match[1])].append(station)
        else:
            # Seoul Metro's published external facility code is an identity
            # cross-check independent of name/proximity. Candidate must ALSO
            # belong to the route-specific stop_area below before boarding.
            code = re.fullmatch(r'seoul-metro-([124])-(\d+)', station['id'])
            if code:
                candidates = [(node, tags) for node, tags in handler.facilities.items()
                              if code[2] in {tags.get('ref'), tags.get('ref:AFC')}
                              and tags.get('name', '').split('(')[0].strip() == station['name'].split('(')[0].strip()]
                if len(candidates) == 1:
                    node_stations[candidates[0][0]].append(station)
    # 북울산 has no mapped stop position; the track nodes beside its platforms are
    # reviewed stops of that one station node.
    for node in BUKULSAN_STOPS:
        node_stations[node].extend(s for s in node_stations.get(BUKULSAN_STATION_NODE, []) if s['lineIds'] == ['korail-donghae-metro'])
    area_nodes, areas_by_node = {}, defaultdict(list)
    for area_id, members in handler.areas:
        nodes = {ref for kind, ref, role in members if kind == 'n'}
        area_nodes[area_id] = nodes
        for node in nodes:
            areas_by_node[node].append(area_id)
    graph = physical_graph(handler.ways, tracks)
    patterns, edges, services, supported = [], [], {}, set()
    skipped = defaultdict(int)
    for relation in sorted(handler.relations, key=lambda r: r['id']):
        line_id = classify(relation['tags'])
        if line_id not in line_map:
            continue
        tags = relation['tags']
        if tags.get('passenger') == 'no' or tags.get('freight') == 'yes' or tags.get('service') in {'freight','yard','siding','spur','storage'} or tags.get('usage') in {'industrial','military','test'}:
            skipped['non_passenger_route'] += 1
            continue
        line = line_map[line_id]
        allowed = {ref for kind, ref, _ in relation['members'] if kind == 'w'}
        # Stop member order is the actual route relation order. Platform roles
        # are deliberately excluded: they need not be on the physical track.
        stops = [(ref, role) for kind, ref, role in relation['members'] if kind == 'n' and role.startswith('stop')]
        pairs = []
        for node, role in stops:
            candidates = list(node_stations.get(node, []))
            for area in areas_by_node.get(node, []):
                for member in area_nodes[area]:
                    candidates.extend(node_stations.get(member, []))
            candidates = {s['id']: s for s in candidates if line_id in s['lineIds'] and s['coordinate'] is not None}
            if len(candidates) != 1 or node not in graph:
                pairs.append(None)
                skipped['unresolved_station_identity' if len(candidates) != 1 else 'stop_not_on_physical_track'] += 1
            else:
                pairs.append((node, next(iter(candidates)), role))
        runs, run = [], []
        for pair in pairs:
            if pair is None:
                if len(run) > 1: runs.append(run)
                run = []
            elif not run or pair[1] != run[-1][1]:
                run.append(pair)
        if len(run) > 1: runs.append(run)
        for run_index, run in enumerate(runs):
            section, section_edges, section_refs, count = [], [], [], 0
            def flush():
                nonlocal section, section_edges, section_refs, count
                if section_edges and len(set(section)) != len(section):
                    skipped['repeated_station_pattern'] += 1
                    section, section_edges, section_refs = [], [], []
                    return
                if section_edges:
                    pid = f'osm-pattern-{relation["id"]}-{run_index}-{count}'
                    service_id = line.get('serviceId', line_id)
                    services.setdefault(service_id, dict(id=service_id, name=line['name'], lineIds=[]))
                    if line_id not in services[service_id]['lineIds']: services[service_id]['lineIds'].append(line_id)
                    patterns.append(dict(id=pid, serviceId=service_id, stationIds=section, stopRefs=section_refs, **evidence(relation['id'])))
                    for edge in section_edges: edge['patternId'] = pid
                    edges.extend(section_edges)
                    supported.update(section)
                    count += 1
                section, section_edges, section_refs = [], [], []
            for (a, sa, ar), (b, sb, br) in zip(run, run[1:]):
                path = path_between(graph, allowed, a, b)
                if not path:
                    skipped['physical_gap'] += 1
                    flush()
                    continue
                geometry, traversal, current_node = [path[0][5]], [], a
                for row in path:
                    _, _, tid, ia, ib, _, cb, _ = row
                    geometry.append(cb)
                    direction = 'forward' if ib > ia else 'reverse'
                    if traversal and traversal[-1]['trackSegmentId'] == tid and traversal[-1]['direction'] == direction and traversal[-1]['toIndex'] == ia:
                        traversal[-1]['toIndex'] = ib
                        traversal[-1]['toNodeId'] = row[0]
                    else:
                        traversal.append(dict(trackSegmentId=tid, direction=direction, fromIndex=ia, toIndex=ib,fromNodeId=current_node,toNodeId=row[0]))
                    current_node = row[0]
                if not section:
                    section.append(sa)
                    section_refs.append(dict(stationId=sa,nodeId=a,role=ar))
                section.append(sb)
                section_refs.append(dict(stationId=sb,nodeId=b,role=br))
                section_edges.append(dict(id=f'ride-{relation["id"]}-{run_index}-{len(edges)}-{len(section_edges)}', patternId='', fromStationId=sa, toStationId=sb, geometry=dict(type='LineString', coordinates=geometry), trackPath=traversal, bidirectional=False, **ride_evidence(relation['id'], a, b)))
            flush()
    # stop_area explicitly groups station facilities; no name/nearby inference.
    transfers = []
    for area_id, nodes in sorted(area_nodes.items()):
        station_ids = sorted({s['id'] for n in nodes for s in node_stations.get(n, []) if s['id'] in supported})
        for i, a in enumerate(station_ids):
            for b in station_ids[i+1:]:
                transfers.append(dict(id=f'transfer-{area_id}-{i}-{station_ids.index(b)}', fromStationId=a, toStationId=b, bidirectional=True, **evidence(area_id)))
        for station_id in station_ids:
            if sum(station_id in p['stationIds'] for p in patterns) > 1:
                transfers.append(dict(id=f'transfer-{area_id}-same-{station_id}', fromStationId=station_id, toStationId=station_id, bidirectional=True, **evidence(area_id)))
    # Official operator expressly documents Dongdaemun line 4 -> line 1 transfer.
    for a,b,url,date in [('seoul-metro-1-155','seoul-metro-4-421','https://news.seoul.go.kr/traffic/archives/36374','2018-10-23')]:
        if a in supported and b in supported:
            transfers.append(dict(id='reviewed-dongdaemun-1-4',fromStationId=a,toStationId=b,bidirectional=True,sourceName='서울교통공사 / 서울특별시',sourceUrl=url,sourceDate=date))
    network = dict(schemaVersion=1, dataVersion=coverage['asOf'], completeness='draft', services=list(services.values()), patterns=patterns, rideEdges=edges, transfers=transfers, continuations=[], coverage=dict(supportedStationIds=sorted(supported), unsupportedStationIds=sorted(s['id'] for s in stations if s['id'] not in supported)))
    return network, dict(skipped)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--osm', type=Path, required=True)
    parser.add_argument('--facts-cache', type=Path)
    parser.add_argument('--data', type=Path, default=ROOT/'public'/'data')
    args = parser.parse_args()
    digest = hashlib.sha256()
    with args.osm.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != OSM_SHA:
        raise ValueError('OSM source hash mismatch')
    read = lambda name: json.loads((args.data/name).read_text(encoding='utf-8'))
    lines, stations, tracks, coverage = [read(name) for name in ['rail-lines.json', 'stations.json', 'track-segments.json', 'coverage.json']]
    if args.facts_cache and args.facts_cache.exists() and 'facility_points' in json.loads(args.facts_cache.read_text(encoding='utf-8')) and {str(t['osmWayId']) for t in tracks}.issubset(json.loads(args.facts_cache.read_text(encoding='utf-8'))['ways']):
        facts = json.loads(args.facts_cache.read_text(encoding='utf-8'))
        if facts['sha256'] != OSM_SHA: raise ValueError('Routing facts hash mismatch')
        handler = SimpleNamespace(ways={int(k):v for k,v in facts['ways'].items()}, facilities={int(k):v for k,v in facts['facilities'].items()},facility_points={int(k):v for k,v in facts['facility_points'].items()},relations=facts['relations'],areas=facts['areas'])
    else:
        handler = extract(args.osm, {int(t['osmWayId']) for t in tracks})
        if args.facts_cache: args.facts_cache.write_text(json.dumps(dict(sha256=OSM_SHA,ways=handler.ways,facilities=handler.facilities,facility_points=handler.facility_points,relations=handler.relations,areas=handler.areas),ensure_ascii=False),encoding='utf-8')
    network, report = build(lines, stations, tracks, coverage, handler)
    from validate_routing_network import validate
    validate(network, lines, stations, tracks, coverage)
    (args.data/'routing-network.json').write_text(json.dumps(network, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8', newline='\n')
    print(json.dumps(dict(patterns=len(network['patterns']), rideEdges=len(network['rideEdges']), transfers=len(network['transfers']), supported=len(network['coverage']['supportedStationIds']), unsupported=len(network['coverage']['unsupportedStationIds']), skipped=report), ensure_ascii=False))


if __name__ == '__main__':
    main()
