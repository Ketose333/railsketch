"""Shared national source scope; bbox is only the aligned tile envelope."""
import json
import math
from pathlib import Path
from shapely.geometry import Point, shape
from shapely.prepared import prep

SCOPE = json.loads((Path(__file__).resolve().parents[1] / "src/data/coverage-scope.json").read_text(encoding="utf-8"))
BBOX = tuple(SCOPE["bbox"])
CENTER = tuple(SCOPE["center"])
EARTH_RADIUS = SCOPE["earthRadiusMetres"]
SOURCE_BOUNDARY = json.loads((Path(__file__).resolve().parents[1] / "src/data/source-boundary.json").read_text(encoding="utf-8"))
SOURCE_EXTENT = shape(SOURCE_BOUNDARY["geometry"])
_SOURCE = prep(SOURCE_EXTENT)

def distance(coordinate):
    lon1, lat1 = map(math.radians, CENTER)
    lon2, lat2 = map(math.radians, coordinate)
    a = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 2 * EARTH_RADIUS * math.asin(min(1, math.sqrt(a)))

def inside(coordinate, tolerance=0):
    return coordinate is not None and (SOURCE_EXTENT.buffer(tolerance / 111195).covers(Point(coordinate)) if tolerance else _SOURCE.covers(Point(coordinate)))

def extent():
    return SOURCE_EXTENT

def project(x, y):
    """Spherical azimuthal equidistant projection centred on Seoul Station."""
    lon0, lat0 = map(math.radians, CENTER)
    lon, lat = map(math.radians, (x, y))
    delta = lon - lon0
    cosine = max(-1, min(1, math.sin(lat0)*math.sin(lat)+math.cos(lat0)*math.cos(lat)*math.cos(delta)))
    angular = math.acos(cosine)
    scale = angular / math.sin(angular) if angular > 1e-12 else 1
    return (EARTH_RADIUS*scale*math.cos(lat)*math.sin(delta),
            EARTH_RADIUS*scale*(math.cos(lat0)*math.sin(lat)-math.sin(lat0)*math.cos(lat)*math.cos(delta)))
