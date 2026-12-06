"""Derive path grades from a real USGS DEM. Run with the downloaded GeoTIFF path.
No accessibility observations are synthesized. Missing/covered terrain stays unknown.
"""

import argparse
import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import LineString

from backend.graph import GRAPH_FILE, ROOT, _edge_points, load_graph

SOURCE = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/MD_Central_Processing_D24/TIFF/USGS_1M_18_x33y432_MD_Central_Processing_D24.tif"


def build(path):
    graph = load_graph()
    edges = {}
    with rasterio.open(path) as dem:
        transform = Transformer.from_crs("EPSG:4326", dem.crs, always_xy=True)
        for a, b, k, data in graph.edges(keys=True, data=True):
            u, v = sorted((a, b))
            ident = f"{u}:{v}:{k}"
            if any(
                str(data.get(t, "no")).lower() not in ("no", "false", "0", "none", "")
                for t in ("bridge", "tunnel", "covered")
            ):
                edges[ident] = None
                continue
            points = _edge_points(graph, u, v, data)
            line = LineString([transform.transform(lon, lat) for lat, lon in points])
            if line.length < 5:
                edges[ident] = None
                continue
            distances = np.linspace(0, line.length, max(3, int(line.length / 5) + 1))
            samples = [line.interpolate(float(d)) for d in distances]
            elevations = list(dem.sample([(p.x, p.y) for p in samples], masked=True))
            if any(np.ma.is_masked(z[0]) or not np.isfinite(z[0]) for z in elevations):
                edges[ident] = None
                continue
            z = np.array([float(value[0]) for value in elevations])
            # A ~10 m baseline reduces noise without hiding the entire path profile.
            stride = min(2, len(z) - 1)
            grades = (
                100
                * (z[stride:] - z[:-stride])
                / (distances[stride:] - distances[:-stride])
            )
            edges[ident] = {
                "max_uphill_pct": round(max(0, float(max(grades))), 2),
                "max_downhill_pct": round(max(0, float(-min(grades))), 2),
                "net_grade_pct": round(100 * float(z[-1] - z[0]) / line.length, 2),
                "start_elevation_m": round(float(z[0]), 2),
                "end_elevation_m": round(float(z[-1]), 2),
                "status": "terrain_estimate",
            }
        metadata = {
            "source": SOURCE,
            "license": "USGS public domain",
            "resolution_m": list(dem.res),
            "crs": str(dem.crs),
            "publication_date": "2026-04-04",
            "acquisition_date": None,
            "generated_at": datetime.now(UTC).isoformat(),
            "graph_sha256": hashlib.sha256(GRAPH_FILE.read_bytes()).hexdigest(),
            "method": "Sample full path geometry at approximately 5 m; grades over approximately 10 m. Reverse direction swaps ascent/descent.",
            "limitations": [
                "Terrain estimate, not a surveyed sidewalk grade.",
                "Cross-slope, individual ramps and curb heights are unassessed.",
                "Covered paths, bridges, tunnels and segments shorter than 5 m remain unknown.",
            ],
        }
    target = ROOT / "data" / "path_grades.json"
    target.write_text(
        json.dumps({"metadata": metadata, "edges": edges}, separators=(",", ":")) + "\n"
    )
    print(
        f"Wrote {target}: {sum(v is not None for v in edges.values())}/{len(edges)} edges with terrain estimates"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dem")
    args = parser.parse_args()
    build(args.dem)
