"""Campus walking graph, hazard snapping, route comparison and spoken steps."""
from __future__ import annotations
from datetime import datetime, timezone
from math import isfinite, atan2, cos, degrees, radians, sin, sqrt
from pathlib import Path
from collections import OrderedDict
from threading import RLock
import osmnx as ox
import networkx as nx
from backend.profiles import HAZARD_MULTIPLIER

ROOT = Path(__file__).resolve().parents[1]
GRAPH_FILE = ROOT / "data" / "umd_walk.graphml"
HAZARD_COST_METERS = HAZARD_MULTIPLIER
BLOCK_COST = 1e9
_GRAPH = None
_SNAPPED = []
_SNAP_SOURCE = None
_ROUTE_GRAPH_CACHE = OrderedDict()
_ROUTE_GRAPH_CACHE_LOCK = RLock()
_ROUTE_GRAPH_CACHE_LIMIT = 8
_PROFILE_TREE_CACHE = OrderedDict()
_PROFILE_TREE_CACHE_LIMIT = 128

def haversine(lat1, lon1, lat2, lon2):
    r=6371000; p1,p2=radians(lat1),radians(lat2); dp=radians(lat2-lat1); dl=radians(lon2-lon1)
    a=sin(dp/2)**2+cos(p1)*cos(p2)*sin(dl/2)**2
    return 2*r*atan2(sqrt(a),sqrt(1-a))

def load_graph():
    global _GRAPH
    if _GRAPH is not None: return _GRAPH
    if GRAPH_FILE.exists():
        _GRAPH=ox.load_graphml(GRAPH_FILE).to_undirected()
    else:
        GRAPH_FILE.parent.mkdir(parents=True, exist_ok=True)
        _GRAPH=ox.graph_from_point((38.9869,-76.9426), dist=1500, network_type="walk", simplify=True)
        _GRAPH=_GRAPH.to_undirected()
        ox.save_graphml(_GRAPH, GRAPH_FILE)
    return _GRAPH

def nearest_node(G, lat, lon):
    return min(G.nodes, key=lambda n: haversine(lat,lon,float(G.nodes[n]["y"]),float(G.nodes[n]["x"])))

def _xy(lat, lon, lat0): return (radians(lon)*6371000*cos(radians(lat0)), radians(lat)*6371000)
def _seg_distance(lat,lon,a,b):
    lat0=lat; px,py=_xy(lat,lon,lat0); ax,ay=_xy(a[1],a[0],lat0); bx,by=_xy(b[1],b[0],lat0)
    dx,dy=bx-ax,by-ay; t=max(0,min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy or 1)))
    return sqrt((px-(ax+t*dx))**2+(py-(ay+t*dy))**2)

def _edge_points(G,u,v,data):
    geom=data.get("geometry")
    if geom is not None:
        pts=[(float(y),float(x)) for x,y in geom.coords]
        u_pt=(float(G.nodes[u]["y"]),float(G.nodes[u]["x"]))
        v_pt=(float(G.nodes[v]["y"]),float(G.nodes[v]["x"]))
        if haversine(*pts[-1],*u_pt)<haversine(*pts[0],*u_pt): pts.reverse()
        return pts
    return [(float(G.nodes[u]["y"]),float(G.nodes[u]["x"])),(float(G.nodes[v]["y"]),float(G.nodes[v]["x"]))]

def _active(h):
    exp=h.get("expires_at")
    if not exp: return True
    try:
        d=datetime.fromisoformat(exp.replace("Z","+00:00"))
        if d.tzinfo is None: d=d.replace(tzinfo=timezone.utc)
        return d>datetime.now(timezone.utc)
    except (ValueError,TypeError): return True

def snap_hazards(G, hazards):
    snapped=[]; missed=[]
    edges=list(G.edges(keys=True,data=True)) if G.is_multigraph() else [(u,v,None,d) for u,v,d in G.edges(data=True)]
    for h in hazards:
        if not _active(h): continue
        best=(float("inf"),None)
        for u,v,k,data in edges:
            pts=_edge_points(G,u,v,data)
            dist=min((_seg_distance(float(h["lat"]),float(h["lon"]), (p1[1],p1[0]), (p2[1],p2[0])) for p1,p2 in zip(pts,pts[1:])), default=haversine(float(h["lat"]),float(h["lon"]),*pts[0]))
            if dist<best[0]: best=(dist,(u,v,k))
        if best[0]>40:
            missed.append({"id":h.get("id"),"distance_m":round(best[0],1)})
        else: snapped.append({**h,"_edge":best[1],"_distance_m":best[0]})
    if missed: print(f"Warning: hazards more than 40 m from a walking path: {missed}")
    return snapped

def _weight(G, u, v, data, profile, hazards, key=None):
    attached=[h for h in hazards if h.get("_edge") and {h["_edge"][0],h["_edge"][1]}=={u,v}]
    return edge_cost({"length":data.get("length",0),"hazards":attached},profile)

def edge_cost(edge, profile):
    """Return base length plus penalties for hazards attached to an edge record."""
    cost=float(edge.get("length",0))
    for h in edge.get("hazards",[]):
        mult=profile["multipliers"].get(h["hazard_type"],0)
        if mult=="block" and not h.get("wheelchair_passable",False): return BLOCK_COST
        if isinstance(mult,(int,float)): cost+=float(h.get("severity",1))*mult*HAZARD_COST_METERS
    return cost

def _edge_data(G,u,v,key=None):
    data=G.get_edge_data(u,v)
    if G.is_multigraph(): return data[key] if key in data else min(data.values(),key=lambda d:float(d.get("length",0)))
    return data

def _route_graph(G,profile,hazards,avoid_blocks=False):
    profile_key=tuple(sorted(profile["multipliers"].items()))
    hazard_key=tuple(sorted((str(h.get("id","")),str(h.get("hazard_type","")),float(h.get("severity",1)),bool(h.get("wheelchair_passable",False)),tuple(str(node) for node in (h.get("_edge") or ()))) for h in hazards))
    cache_key=(id(G),profile_key,hazard_key,avoid_blocks)
    with _ROUTE_GRAPH_CACHE_LOCK:
        H=_ROUTE_GRAPH_CACHE.get(cache_key)
        if H is not None:
            _ROUTE_GRAPH_CACHE.move_to_end(cache_key)
    if H is None:
        H=nx.DiGraph(); H.add_nodes_from(G.nodes(data=True))
        edges=G.edges(keys=True,data=True) if G.is_multigraph() else ((u,v,None,data) for u,v,data in G.edges(data=True))
        for u,v,key,data in edges:
            cost=_weight(G,u,v,data,profile,hazards,key)
            if avoid_blocks and cost>=BLOCK_COST: continue
            length=float(data.get("length",0))
            directions=((u,v),(v,u)) if not G.is_directed() else ((u,v),)
            for a,b in directions:
                if not H.has_edge(a,b) or cost<H[a][b]["cost"]:
                    H.add_edge(a,b,cost=cost,length=length,data=data,key=key)
        with _ROUTE_GRAPH_CACHE_LOCK:
            existing=_ROUTE_GRAPH_CACHE.get(cache_key)
            if existing is None:
                _ROUTE_GRAPH_CACHE[cache_key]=H
                while len(_ROUTE_GRAPH_CACHE)>_ROUTE_GRAPH_CACHE_LIMIT:
                    _ROUTE_GRAPH_CACHE.popitem(last=False)
            else:
                H=existing
                _ROUTE_GRAPH_CACHE.move_to_end(cache_key)
    return H


def _profile_tree(G,target,profile,hazards):
    """Return next-hop routes to target for one mobility profile and hazard snapshot."""
    if all(value==0 for value in profile["multipliers"].values()): hazards=[]
    profile_key=tuple(sorted(profile["multipliers"].items()))
    hazard_key=tuple(sorted((str(h.get("id","")),str(h.get("hazard_type","")),float(h.get("severity",1)),bool(h.get("wheelchair_passable",False)),tuple(str(node) for node in (h.get("_edge") or ()))) for h in hazards))
    key=(id(G),target,profile_key,hazard_key)
    with _ROUTE_GRAPH_CACHE_LOCK:
        parent=_PROFILE_TREE_CACHE.get(key)
        if parent is not None:
            _PROFILE_TREE_CACHE.move_to_end(key)
            return parent
    H=_route_graph(G,profile,hazards)
    predecessors,_=nx.dijkstra_predecessor_and_distance(H,target,weight="cost")
    parent={node:previous[0] for node,previous in predecessors.items() if previous}
    with _ROUTE_GRAPH_CACHE_LOCK:
        _PROFILE_TREE_CACHE[key]=parent
        while len(_PROFILE_TREE_CACHE)>_PROFILE_TREE_CACHE_LIMIT:
            _PROFILE_TREE_CACHE.popitem(last=False)
    return parent


def warm_profile_routes(places,profiles,hazards=None):
    """Precompute destination trees for every saved place and preset profile."""
    G=load_graph()
    hazards=hazards if hazards is not None else _SNAPPED
    targets=set()
    for place in places:
        try: targets.add(nearest_node(G,float(place["lat"]),float(place["lon"])))
        except (KeyError,TypeError,ValueError): continue
    for profile in profiles.values():
        for target in targets: _profile_tree(G,target,profile,hazards)
    return len(targets)*len(profiles)


def warm_walking_routes(places):
    """Compatibility wrapper for warming walking routes."""
    return warm_profile_routes(places,{"walking":{"speed":1.3,"multipliers":{}}},[])

def _route_nodes(G,start,end,profile,hazards,avoid_blocks=False):
    is_walking=all(value==0 for value in profile["multipliers"].values())
    route_hazards=[] if is_walking else hazards
    H=_route_graph(G,profile,route_hazards,avoid_blocks)
    try:
        origin=nearest_node(G,*start); target=nearest_node(G,*end)
        parents=_profile_tree(G,target,profile,route_hazards)
        nodes=[origin]
        while nodes[-1]!=target:
            next_node=parents.get(nodes[-1])
            if next_node is None or len(nodes)>len(G): return [],0,False,{}
            nodes.append(next_node)
    except (nx.NetworkXNoPath,nx.NodeNotFound): return [],0,False,{}
    length=sum(float(H[a][b]["length"]) for a,b in zip(nodes,nodes[1:]))
    edge_map={(a,b):H[a][b]["data"] for a,b in zip(nodes,nodes[1:])}
    return nodes,length,any(H[a][b]["cost"]>=BLOCK_COST for a,b in zip(nodes,nodes[1:])),edge_map

def _points_for(G,nodes,edge_map=None):
    pts=[]
    for u,v in zip(nodes,nodes[1:]):
        data=(edge_map or {}).get((u,v),_edge_data(G,u,v)); geom=_edge_points(G,u,v,data)
        if pts and haversine(*pts[-1],*geom[0])<1: geom=geom[1:]
        pts.extend(geom)
    if len(nodes)==1: pts=[(float(G.nodes[nodes[0]]["y"]),float(G.nodes[nodes[0]]["x"]))]
    return [[a,b] for a,b in pts]

def _path_hazards(G,nodes,hazards):
    pairs={frozenset((u,v)) for u,v in zip(nodes,nodes[1:])}
    return [h for h in hazards if h.get("_edge") and frozenset(h["_edge"][:2]) in pairs]

def route(G,start,end,profile,hazards=None):
    hazards=hazards if hazards is not None else _SNAPPED
    nodes,length,blocked,edge_map=_route_nodes(G,start,end,profile,hazards)
    if not nodes: return {"points":[],"length_m":0,"minutes":0,"hazards":[],"blocked":True,"message":"No route found"}
    on_route=_path_hazards(G,nodes,hazards)
    edge_info={}
    for u,v in zip(nodes,nodes[1:]):
        data=edge_map[(u,v)];edge_info[(u,v)]={"name":data.get("name"),"length":float(data.get("length",0)),"points":_edge_points(G,u,v,data)}
    coords={n:(float(G.nodes[n]["y"]),float(G.nodes[n]["x"])) for n in nodes}
    return {"points":_points_for(G,nodes,edge_map),"length_m":round(length,1),"minutes":round(length/profile["speed"]/60,1),"hazards":[{k:v for k,v in h.items() if not k.startswith("_")} for h in on_route],"_route_hazards":on_route,"_edge_info":edge_info,"_coords":coords,"blocked":blocked,"message":"no accessible route found" if blocked else None,"_nodes":nodes}

def _bearing(a,b):
    lat1,lat2=radians(a[0]),radians(b[0]); dl=radians(b[1]-a[1]); y=sin(dl)*cos(lat2); x=cos(lat1)*sin(lat2)-sin(lat1)*cos(lat2)*cos(dl)
    return (degrees(atan2(y,x))+360)%360

def steps(route_data):
    nodes=route_data.get("_nodes",[]); pts=route_data.get("points",[]); hazards=route_data.get("_route_hazards",[])
    if len(nodes)<2 or len(pts)<2:return []
    out=[]; accum=0.0; last_b=None; previous_name=None; last_loc=pts[0]
    hazard_edges={}
    for h in hazards:
        edge=h.get("_edge")
        if edge:hazard_edges.setdefault(frozenset(edge[:2]),[]).append(h)
    for u,v in zip(nodes,nodes[1:]):
        # Route data retains edge names and geometry without exposing the graph in the API response.
        edge_info=route_data.get("_edge_info",{}).get((u,v),{})
        name=edge_info.get("name")
        if isinstance(name,(tuple,list)):name=name[0] if name else None
        name=str(name) if name else None
        geometry=edge_info.get("points") or [last_loc,[float(route_data["_coords"][v][0]),float(route_data["_coords"][v][1])]]
        bearing=_bearing(geometry[0],geometry[-1]); delta=0 if last_b is None else (bearing-last_b+180)%360-180
        turned=last_b is not None and abs(delta)>25
        if turned:
            instruction=("Slight " if abs(delta)<45 else "Turn ")+ ("left" if delta<0 else "right")
            if name and name!=previous_name:instruction+=f" onto {name}"
            out.append({"instruction":instruction,"distance_m":round(accum,1),"lat":last_loc[0],"lon":last_loc[1]});accum=0
        elif last_b is None:
            instruction="Continue"+(f" on {name}" if name else " straight")
            out.append({"instruction":instruction,"distance_m":0,"lat":last_loc[0],"lon":last_loc[1]})
        for h in hazard_edges.get(frozenset((u,v)),[]):
            kind=h["hazard_type"].replace("_"," ").title()
            out.append({"instruction":f"{kind} ahead in about 20 m","distance_m":20,"lat":h["lat"],"lon":h["lon"],"hazard_id":h["id"]})
        accum+=float(edge_info.get("length",haversine(*geometry[0],*geometry[-1])))
        last_b=bearing;last_loc=geometry[-1];previous_name=name
    out.append({"instruction":"You have arrived","distance_m":round(accum,1),"lat":pts[-1][0],"lon":pts[-1][1]})
    return out

def compare(G,start,end,profile):
    global _SNAPPED,_SNAP_SOURCE
    # Never silently relocate an off-campus GPS fix to the edge of our map.
    for label, point in (("Starting location", start), ("Destination", end)):
        if not all(isfinite(value) for value in point):
            raise ValueError(f"{label} has invalid coordinates.")
        nearest = nearest_node(G, *point)
        node = G.nodes[nearest]
        if haversine(*point, float(node["y"]), float(node["x"])) > 500:
            raise ValueError(f"{label} is outside the supported UMD College Park walking map. Choose a location on campus.")
    if _SNAP_SOURCE is None:
        _SNAPPED=snap_hazards(G,_read_hazards());_SNAP_SOURCE=object()
    else:
        _SNAPPED=[h for h in _SNAPPED if _active(h)]
    walking_profile={"speed":1.3,"multipliers":{}}
    walking=route(G,start,end,walking_profile,_SNAPPED)
    accessible=route(G,start,end,profile,_SNAPPED)
    route_ids={h["id"] for h in accessible["hazards"]}
    avoided=[h for h in walking["hazards"] if h["id"] not in route_ids]
    accessible["steps"]=steps(accessible)
    for result in (accessible,walking):
        for key in ("_nodes","_route_hazards","_edge_info","_coords"):result.pop(key,None)
    return {"walking":walking,"profile_route":accessible,"hazards_avoided":avoided,"extra_minutes":round(max(0,accessible["minutes"]-walking["minutes"]),1),"steps":accessible["steps"],"summary":("No accessible route found. " if accessible["blocked"] else "Accessible route ready. ")+f"{accessible['minutes']} minutes, {len(avoided)} hazards avoided.","hazards":[h for h in _read_hazards() if _active(h)]}

def _read_hazards():
    import json
    p=ROOT/"data"/"hazards.json"
    try:return [h for h in json.loads(p.read_text(encoding="utf-8")) if _active(h)]
    except (OSError,ValueError):return []

def refresh_hazards(hazards=None):
    global _SNAPPED,_SNAP_SOURCE
    _SNAPPED=snap_hazards(load_graph(), hazards if hazards is not None else _read_hazards()); _SNAP_SOURCE=object(); return _SNAPPED
