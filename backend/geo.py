"""Small spherical-geometry helpers. Points are (lat, lon) in degrees."""

import itertools
from math import atan2, cos, degrees, radians, sin, sqrt

from backend.config import EARTH_RADIUS_M


def haversine(lat1, lon1, lat2, lon2):
    """Great-circle distance in meters."""
    phi1, phi2 = radians(lat1), radians(lat2)
    d_phi = radians(lat2 - lat1)
    d_lambda = radians(lon2 - lon1)
    a = sin(d_phi / 2) ** 2 + cos(phi1) * cos(phi2) * sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * atan2(sqrt(a), sqrt(1 - a))


def bearing(a, b):
    """Initial compass bearing from point a to point b, in degrees [0, 360)."""
    lat1, lat2 = radians(a[0]), radians(b[0])
    d_lon = radians(b[1] - a[1])
    y = sin(d_lon) * cos(lat2)
    x = cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(d_lon)
    return (degrees(atan2(y, x)) + 360) % 360


def local_xy(lat, lon, origin_lat):
    """Equirectangular projection in meters, accurate over a few hundred meters."""
    x = radians(lon) * EARTH_RADIUS_M * cos(radians(origin_lat))
    y = radians(lat) * EARTH_RADIUS_M
    return x, y


def point_segment_distance(lat, lon, a, b):
    """Distance in meters from (lat, lon) to the segment a-b, where a and b are (lat, lon)."""
    px, py = local_xy(lat, lon, lat)
    ax, ay = local_xy(a[0], a[1], lat)
    bx, by = local_xy(b[0], b[1], lat)
    dx, dy = bx - ax, by - ay
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)
    t = max(0.0, min(1.0, t))
    return sqrt((px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2)


def distance_along_polyline(lat, lon, points, total_length):
    """Distance along ``points`` to where (lat, lon) projects, scaled to ``total_length``.

    The polyline's own geometry length can differ slightly from the edge's recorded
    length, so the projected offset is rescaled to keep announcements consistent.
    """
    if len(points) < 2:
        return 0.0
    origin_lat = float(lat)
    px, py = local_xy(float(lat), float(lon), origin_lat)
    best_distance = float("inf")
    best_offset = 0.0
    walked = 0.0
    for a, b in itertools.pairwise(points):
        ax, ay = local_xy(a[0], a[1], origin_lat)
        bx, by = local_xy(b[0], b[1], origin_lat)
        dx, dy = bx - ax, by - ay
        length = sqrt(dx * dx + dy * dy)
        t = ((px - ax) * dx + (py - ay) * dy) / (length * length or 1.0)
        t = max(0.0, min(1.0, t))
        distance = sqrt((px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2)
        if distance < best_distance:
            best_distance = distance
            best_offset = walked + t * length
        walked += length
    if walked <= 0:
        return 0.0
    return float(total_length) * best_offset / walked
