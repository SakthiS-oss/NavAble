# Campus routing data and attribution

## Included

- **OpenStreetMap contributors**: the existing `data/umd_walk.graphml` walking network (6,527 nodes, 8,935 undirected edges). Stairs use `highway=steps` where mapped. This is not a complete stair inventory. [Copyright and ODbL](https://www.openstreetmap.org/copyright). Keep attribution visible in distributed maps/data; distribution of derived databases must comply with ODbL share-alike requirements. `data/path_grades.json` indexes this graph and should be distributed with the same attribution and ODbL notice.
- **USGS 3D Elevation Program**: 1-meter bare-earth terrain tile [USGS_1M_18_x33y432_MD_Central_Processing_D24.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/MD_Central_Processing_D24/TIFF/USGS_1M_18_x33y432_MD_Central_Processing_D24.tif). Public-domain USGS data; credit USGS 3DEP. Published April 4, 2026; acquisition date has not been verified. Source URL, graph hash, generation date, CRS, and method are embedded in `data/path_grades.json`.

There are estimates for 7,941 edges. The remaining 994 have no estimate. Grades sample terrain along each path, approximately every 5 m with an approximately 10 m comparison baseline. Short segments and covered/bridge/tunnel segments remain unknown. Direction reversal exchanges uphill and downhill values. Partial-edge routes conservatively retain the whole edge's maxima.

These are **terrain estimates, not surveyed sidewalk slopes**. DEM resolution, vegetation/buildings, positional offsets, and smoothing may miss ramps or short steep sections. They do not establish cross-slope, curb height, width, surface condition, or accessibility. The routing engine never fills missing grades with zero. No path has been marked accessibility-assessed merely because it has elevation data.

To reproduce after downloading the source tile:

```sh
python scripts/prepare_elevation.py /path/to/USGS_1M_18_x33y432_MD_Central_Processing_D24.tif
```

The large source TIFF is not committed. Rebuild estimates when changing the graph; a graph-hash mismatch disables stale estimates.

## Investigated but not incorporated

- **Project Sidewalk**: public DC API checks for bbox `-76.960,38.975,-76.925,39.005` returned no campus raw labels, clusters, or streets; a DC control query returned data. This does not rule out unpublished campus data. Do not claim UMD coverage. [API](https://sidewalk-dc.cs.washington.edu/api), [source](https://github.com/ProjectSidewalk/SidewalkWebpage).
- **Project Sidewalk AI**: [sidewalk-ai-api](https://github.com/ProjectSidewalk/sidewalk-ai-api) is Apache-2.0, with component/model licenses requiring separate review. Its panorama-oriented workflow is not directly validated for handheld photos. No Project Sidewalk code or model weights are bundled. The optional photo assessment is a separate OpenAI integration, not their model.
- **UMD accessible routing**: the GIS DynamicRoutingAccessible service required a token during inspection. Public access to the campus map does not grant data export/reuse rights. No restricted pathways were extracted. Obtain authorized geographic data and reuse terms from UMD before integration. [UMD physical access](https://accessibility.umd.edu/campus-areas/physical-access), [campus map](https://maps.umd.edu/).
- **Team FASTR**: research is useful design context; no verified reusable campus routing dataset has been incorporated.
- **Google Maps**: no Google routing data is ingested. Native map visualization is separate from the local OSMnx/NetworkX routing engine. Google Routes does not expose our arbitrary per-edge capability constraints. Place search currently uses Photon/OSM, not Google Places.

## Reports and AI

Manual reports and reviewed AI suggestions are unverified community observations. The app lets the reporter mark the barrier location. Reports snap to the nearest path within 15 m, which can be ambiguous near parallel sidewalks or intersections; field review and explicit segment selection remain future improvements. Reports further away are not applied and produce a warning. Demo records with `source=seed` are excluded from live routing.

The same report is evaluated using each request's capabilities. `wheelchair_passable` is retained only for legacy clients and is not a universal routing decision. A reported closure affects everyone; measured clear width is compared with the individual's minimum. A slope report without verified direction is conservatively avoided when that user sets slope limits. No compatible route means an empty route, not a fallback that violates hard restrictions.

Photo AI suggests a category and severity with uncertainty; it does not certify safety or physical dimensions. Live inference and on-campus accuracy remain unvalidated. The service currently uses local JSON storage and a single-process write lock; it needs authentication, durable multi-user storage, report moderation/expiry workflows, and field validation before deployment beyond a prototype.

OSMnx is MIT-licensed and NetworkX BSD-licensed. Retain upstream package notices when redistributing them. No external research code has been copied into NavAble in this change.

## Named place directory

`data/campus_places.json` contains 1,923 real named campus-area records from OpenStreetMap map extracts plus the existing ten NavAble destinations. Source URLs, retrieval date, extent, and ODbL attribution are retained. Import with `scripts/import_campus_places.py --from-file data/campus_places.json` into MongoDB. The bbox includes nearby off-campus locations; this is not a complete official UMD directory. Features represented only by incomplete relation geometry were skipped. Polygon locations use an interior representative point and ways use a midpoint; these are search coordinates, not verified entrances or accessible connections. This directory does not add barrier or accessibility observations.
