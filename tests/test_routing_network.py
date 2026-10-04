import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from build_routing_network import physical_graph, path_between
from validate_routing_network import validate


class PhysicalRoutingTest(unittest.TestCase):
    def test_real_shared_node_identity_only(self):
        tracks = [dict(id='t1', osmWayId=1, geometry=dict(coordinates=[[127,37],[127.01,37]])), dict(id='t2', osmWayId=2, geometry=dict(coordinates=[[127.01,37],[127.02,37]]))]
        ways = {1: [(1,[127,37]),(2,[127.01,37])], 2:[(9,[127.01,37]),(10,[127.02,37])]}
        graph = physical_graph(ways, tracks)
        self.assertIsNone(path_between(graph,{1,2},1,10))
        ways[2][0] = (2,[127.01,37])
        self.assertEqual(len(path_between(physical_graph(ways,tracks),{1,2},1,10)),2)

    def test_other_route_ways_and_clipped_boundary_not_connected(self):
        tracks = [dict(id='t', osmWayId=1, geometry=dict(coordinates=[[127.005,37],[127.01,37]]))]
        graph = physical_graph({1:[(1,[127,37]),(2,[127.01,37])]}, tracks)
        self.assertIsNone(path_between(graph,{1},1,2))

    def test_geometry_reference_corruption_is_rejected(self):
        source = dict(sourceName='OSM',sourceUrl='https://example.com',sourceDate='2026-10-03')
        tracks = [dict(id='t',geometry=dict(coordinates=[[127,37],[127.01,37]]))]
        stations = [dict(id=s,coordinate=[127,37]) for s in ['a','b']]
        network = dict(schemaVersion=1,dataVersion='v',services=[dict(id='s',lineIds=['l'])],patterns=[dict(id='p',serviceId='s',stationIds=['a','b'],stopRefs=[dict(stationId='a',nodeId=1,role='stop'),dict(stationId='b',nodeId=2,role='stop')],**source)],rideEdges=[dict(id='e',patternId='p',fromStationId='a',toStationId='b',geometry=dict(coordinates=[[127,37],[127.01,37]]),trackPath=[dict(trackSegmentId='t',direction='forward',fromIndex=0,toIndex=1,fromNodeId=1,toNodeId=2)],**source)],transfers=[],continuations=[],coverage=dict(supportedStationIds=['a','b'],unsupportedStationIds=[]))
        validate(network,[dict(id='l',status='operating')],stations,tracks,dict(asOf='v'))
        broken = copy.deepcopy(network); broken['rideEdges'][0]['geometry']['coordinates'][-1]=[128,37]
        with self.assertRaises(AssertionError): validate(broken,[dict(id='l',status='operating')],stations,tracks,dict(asOf='v'))
        broken_endpoint = copy.deepcopy(network); broken_endpoint['rideEdges'][0]['trackPath'][0]['fromNodeId'] = 99
        with self.assertRaises(AssertionError): validate(broken_endpoint,[dict(id='l',status='operating')],stations,tracks,dict(asOf='v'))
        broken_end_endpoint = copy.deepcopy(network); broken_end_endpoint['rideEdges'][0]['trackPath'][-1]['toNodeId'] = 99
        with self.assertRaises(AssertionError): validate(broken_end_endpoint,[dict(id='l',status='operating')],stations,tracks,dict(asOf='v'))


if __name__ == '__main__': unittest.main()
