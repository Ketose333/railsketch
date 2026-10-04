"""Validate conservative routing references and ordered physical track geometry."""
import argparse
import json
from pathlib import Path


def validate(network, lines, stations, tracks, coverage):
    assert network['schemaVersion'] == 1 and network['dataVersion'] == coverage['asOf']
    def indexed(rows):
        result = {r['id']: r for r in rows}
        assert len(result) == len(rows), 'Duplicate id'
        return result
    line_map, station_map, track_map = indexed(lines), indexed(stations), indexed(tracks)
    services, patterns = indexed(network['services']), indexed(network['patterns'])
    indexed(network['rideEdges']); indexed(network['transfers'])
    def evidence(row):
        assert row['sourceName'] and row['sourceUrl'].startswith(('https://', 'http://'))
        assert isinstance(row['sourceDate'], str) or row['sourceDate'] is None
    for service in services.values():
        assert service['lineIds'] and all(line_map[l]['status'] == 'operating' for l in service['lineIds'])
    for pattern in patterns.values():
        evidence(pattern)
        assert len(set(pattern['stationIds'])) == len(pattern['stationIds']), 'Repeated station occurrence unsupported'
        assert pattern['serviceId'] in services and len(pattern['stationIds']) >= 2
        assert all(station_map[s]['coordinate'] for s in pattern['stationIds'])
        assert len(pattern['stopRefs']) == len(pattern['stationIds'])
        assert all(r['stationId'] == s and isinstance(r['nodeId'],int) and r['nodeId']>0 and r['role'] in ['stop','stop_position','stop_entry_only','stop_exit_only'] for r,s in zip(pattern['stopRefs'],pattern['stationIds']))
    for edge in network['rideEdges']:
        evidence(edge)
        pattern = patterns[edge['patternId']]
        order = pattern['stationIds']
        assert any(a == edge['fromStationId'] and b == edge['toStationId'] for a, b in zip(order, order[1:]))
        stop_nodes = {ref['stationId']: ref['nodeId'] for ref in pattern['stopRefs']}
        assert edge['trackPath'] and edge['trackPath'][0]['fromNodeId'] == stop_nodes[edge['fromStationId']]
        assert edge['trackPath'][-1]['toNodeId'] == stop_nodes[edge['toStationId']]
        coordinates = []
        previous_node = None
        for traversal in edge['trackPath']:
            assert isinstance(traversal['fromNodeId'],int) and isinstance(traversal['toNodeId'],int) and traversal['fromNodeId']>0 and traversal['toNodeId']>0
            assert previous_node is None or previous_node == traversal['fromNodeId'], 'Disconnected original OSM nodes'
            previous_node=traversal['toNodeId']
            track = track_map[traversal['trackSegmentId']]['geometry']['coordinates']
            start, end = traversal['fromIndex'], traversal['toIndex']
            assert 0 <= start < len(track) and 0 <= end < len(track) and start != end
            forward = traversal['direction'] == 'forward'
            assert forward == (end > start)
            path = track[start:end+1] if forward else list(reversed(track[end:start+1]))
            assert not coordinates or coordinates[-1] == path[0], 'Disconnected track traversal'
            coordinates.extend(path[1:] if coordinates else path)
        assert coordinates == edge['geometry']['coordinates'], 'Geometry must equal ordered physical traversal'
    supported, unsupported = network['coverage']['supportedStationIds'], network['coverage']['unsupportedStationIds']
    assert len(set(supported)) == len(supported) and len(set(unsupported)) == len(unsupported)
    assert not set(supported) & set(unsupported)
    assert set(supported) | set(unsupported) == set(station_map)
    assert set(supported) == {s for p in patterns.values() for s in p['stationIds']}
    for transfer in network['transfers']:
        evidence(transfer)
        assert transfer['fromStationId'] in supported and transfer['toStationId'] in supported
    for continuation in network['continuations']:
        evidence(continuation)
        assert all(continuation['stationId'] in patterns[p]['stationIds'] for p in [continuation['fromPatternId'], continuation['toPatternId']])
    return True


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', type=Path, default=Path(__file__).resolve().parents[1]/'public'/'data')
    args = parser.parse_args()
    read = lambda name: json.loads((args.data/name).read_text(encoding='utf-8'))
    validate(*[read(n) for n in ['routing-network.json', 'rail-lines.json', 'stations.json', 'track-segments.json', 'coverage.json']])
    print('routing network validation PASS')
