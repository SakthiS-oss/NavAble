"""Directional, evidence-aware campus routing. No model selects graph edges."""
from collections import Counter
from functools import lru_cache
import hashlib
import json
import math
from pathlib import Path
import networkx as nx
from pyproj import Transformer
from shapely.geometry import LineString, Point
from shapely.ops import substring
from backend.capabilities import profile_with_capabilities
from backend.graph import ROOT, GRAPH_FILE, _edge_points, _active, steps

TO_METERS = Transformer.from_crs(4326,32618,always_xy=True)
TO_WGS = Transformer.from_crs(32618,4326,always_xy=True)
GRADE_FILE = ROOT/'data'/'path_grades.json'

@lru_cache(maxsize=4)
def geometry(graph):
    result=[]
    for a,b,k,data in graph.edges(keys=True,data=True):
        u,v=sorted((a,b)); ident=f'{u}:{v}:{k}'
        pts=_edge_points(graph,u,v,data)
        line=LineString([TO_METERS.transform(lon,lat) for lat,lon in pts])
        if line.length>0:result.append((u,v,k,ident,data,line))
    return result

@lru_cache(maxsize=4)
def _load_grades(path,mtime,graph_mtime):
    try:
        payload=json.loads(Path(path).read_text())
        if payload['metadata']['graph_sha256']!=hashlib.sha256(GRAPH_FILE.read_bytes()).hexdigest():return {},{'status':'graph_mismatch'}
        return payload['edges'],payload['metadata']
    except (OSError,ValueError,KeyError):return {},{'status':'unavailable'}

def grades():
    if not GRADE_FILE.exists():return {},{'status':'unavailable'}
    return _load_grades(str(GRADE_FILE),GRADE_FILE.stat().st_mtime_ns,GRAPH_FILE.stat().st_mtime_ns)

def _tag(value):
    return set(str(x).lower() for x in value) if isinstance(value,list) else {str(value).lower()}

def edge_decision(data,grade,hazards,profile,reverse=False):
    """Return penalty, reasons that prohibit this edge, and unknown properties."""
    caps=profile['capabilities']; multipliers=profile['multipliers']
    penalty=0.0; reasons=[]; unknown=[]
    if 'steps' in _tag(data.get('highway')):
        if caps['stairs']=='block':reasons.append('Mapped stairs conflict with your stair preference')
        elif caps['stairs']=='avoid':penalty+=250
    if grade:
        up=grade['max_downhill_pct'] if reverse else grade['max_uphill_pct']
        down=grade['max_uphill_pct'] if reverse else grade['max_downhill_pct']
        for direction,value in [('uphill',up),('downhill',down)]:
            limit=caps[f'max_{direction}_pct']
            if limit is not None and value>limit:
                reasons.append(f'Estimated {direction} grade {value:.1f}% exceeds your {limit:g}% limit')
    else:unknown.append('grade')
    if caps['min_width_m'] is not None:
        try: width=float(data.get('width'))
        except (ValueError,TypeError):width=None
        if width is None or not math.isfinite(width):unknown.append('clear width')
        elif width<caps['min_width_m']:reasons.append('Mapped width is below your required width')
    rough=bool(_tag(data.get('surface')) & {'gravel','ground','dirt','sand','cobblestone','unpaved'})
    if rough:
        if caps['rough_surface']=='block':reasons.append('Mapped rough surface conflicts with your preference')
        elif caps['rough_surface']=='avoid':penalty+=200
    if not data.get('surface'):unknown.append('surface')
    if not data.get('accessibility_assessed'):unknown.append('overall accessibility')
    for report in hazards:
        kind=report['hazard_type']; weight=multipliers.get(kind,0)
        # Physical closure applies to everybody. Device labels do not.
        if report.get('path_closed'):
            reasons.append('Reported path closure');continue
        if weight=='block':reasons.append(f"Reported {kind.replace('_',' ')} conflicts with your preferences")
        elif isinstance(weight,(int,float)):
            penalty+=max(1,min(5,report.get('severity',1)))*weight*40
        if caps['min_width_m'] is not None and report.get('clear_width_m') is not None:
            if report['clear_width_m']<caps['min_width_m']:reasons.append('Reported clear width is below your required width')
        if kind=='steep_slope' and (caps['max_uphill_pct'] is not None or caps['max_downhill_pct'] is not None):
            # A report without a travel direction cannot safely establish signed grade.
            reasons.append('Reported slope has no verified travel direction; avoided with your slope limits')
    if caps['unknown_policy']=='exclude' and unknown:reasons.append('Unassessed path excluded by your uncertainty preference')
    return penalty,reasons,unknown

def _snap(entries,latlon):
    lat,lon=latlon
    if not math.isfinite(lat) or not math.isfinite(lon):raise ValueError('Invalid coordinates')
    point=Point(TO_METERS.transform(lon,lat))
    entry=min(entries,key=lambda e:e[5].distance(point))
    distance=entry[5].distance(point)
    return entry,entry[5].project(point),distance

def _reports(entries,reports):
    assigned={}; unassigned=[]
    for report in reports:
        entry,position,distance=_snap(entries,(float(report['lat']),float(report['lon'])))
        if distance>15:
            unassigned.append(report['id']);continue
        assigned.setdefault(entry[3],[]).append(report)
    return assigned,unassigned

def plan(graph,start,end,profile,reports=None,grade_data=None,avoid_report_ids=None):
    profile=profile_with_capabilities(profile,profile.get('capabilities'))
    entries=geometry(graph)
    if not entries:raise ValueError('Walking map is empty')
    source,sd,sgap=_snap(entries,start); target,td,tgap=_snap(entries,end)
    if max(sgap,tgap)>80:
        raise ValueError('Starting location or destination is outside the supported UMD College Park walking map, or more than 80 m from a mapped path. Choose a point on a mapped campus path.')
    reports=[h for h in (reports or []) if _active(h) and h.get('source')!='seed']
    avoid_report_ids={str(ident) for ident in (avoid_report_ids or [])}
    reports_by_edge,unassigned=_reports(entries,reports)
    grade_records,provenance=grades() if grade_data is None else (grade_data,{'status':'test_fixture'})
    # Split the closest real path at both endpoints instead of jumping to a distant intersection.
    cuts={}
    cuts.setdefault(source[3],[]).append((sd,'origin'))
    cuts.setdefault(target[3],[]).append((td,'destination'))
    H=nx.DiGraph(); walking=nx.DiGraph(); excluded=Counter()
    for u,v,k,ident,data,line in entries:
        grade=grade_records.get(ident)
        if grade is None and 'max_uphill_pct' in data:grade=data  # Explicit surveyed/test edge attributes.
        attached=reports_by_edge.get(ident,[])
        points=[(0,u),*cuts.get(ident,[]),(line.length,v)]
        points.sort(key=lambda x:x[0])
        for (left,a),(right,b) in zip(points,points[1:]):
            part=substring(line,left,right)
            coords=list(part.coords)
            if len(coords)==1:coords=coords*2
            coords=[[TO_WGS.transform(x,y)[1],TO_WGS.transform(x,y)[0]] for x,y in coords]
            for reverse,x,y,shape in [(False,a,b,coords),(True,b,a,list(reversed(coords)))]:
                penalty,reasons,unknown=edge_decision(data,grade,attached,profile,reverse)
                length=max(0,right-left)
                # A projection exactly at an intersection is a node connection, not traversal of this path.
                if length < 1e-6: penalty,reasons,unknown=0,[],[]
                force_avoid=length>=1e-6 and any(str(h.get('id')) in avoid_report_ids for h in attached)
                attrs={'length':length,'cost':length+penalty,'points':shape,'data':data,'reports':attached if length >= 1e-6 else [],
                       'unknown':unknown,'edge_id':ident,'grade':grade,'reverse':reverse}
                if not walking.has_edge(x,y) or length<walking[x][y]['length']:walking.add_edge(x,y,**attrs)
                if reasons or force_avoid:
                    categories=['Estimated '+r.split()[1]+' grade exceeds your limit' if r.startswith('Estimated ') else r for r in reasons]
                    if force_avoid:categories.append('Reported issue excluded for this alternative')
                    excluded.update(categories);continue
                if not H.has_edge(x,y) or attrs['cost']<H[x][y]['cost']:H.add_edge(x,y,**attrs)
    def extract(network,weight):
        try:nodes=nx.shortest_path(network,'origin','destination',weight=weight)
        except (nx.NetworkXNoPath,nx.NodeNotFound):
            return {'points':[],'length_m':0,'minutes':0,'hazards':[],'blocked':True,'steps':[],
                    'message':'No route meets your constraints with the available map evidence.','unknown_segments':0,'terrain_profile':[]}
        points=[];length=0;hazards={};unknown_ids=set();edge_info={};coords={};terrain=[]
        for a,b in zip(nodes,nodes[1:]):
            e=network[a][b];ps=e['points'];length+=e['length']
            points.extend(ps[1:] if points else ps)
            for h in e['reports']:hazards[h['id']]=h
            if e['unknown']:unknown_ids.add(e['edge_id'])
            edge_info[(a,b)]={'name':e['data'].get('name'),'length':e['length'],'points':ps}
            coords[a]=ps[0];coords[b]=ps[-1]
            g=e['grade'];rev=e['reverse']
            terrain.append({'length_m':round(e['length'],1),'max_uphill_pct':g['max_downhill_pct' if rev else 'max_uphill_pct'] if g else None,
                            'max_downhill_pct':g['max_uphill_pct' if rev else 'max_downhill_pct'] if g else None,'status':'terrain_estimate' if g else 'unknown'})
        directions=steps({'_nodes':nodes,'points':points,'_edge_info':edge_info,'_coords':coords,'_route_hazards':[]})
        return {'points':points,'length_m':round(length,1),'minutes':round(length/profile['speed']/60,1),
                'hazards':list(hazards.values()),'blocked':False,'steps':directions,'unknown_segments':len(unknown_ids),
                'terrain_profile':terrain,'assessment':'partially_assessed' if unknown_ids else 'mapped_evidence'}
    selected=extract(H,'cost');baseline=extract(walking,'length')
    endpoint_issues=[]
    if selected['blocked']:
        for label,entry in [('Start',source),('Destination',target)]:
            grade=grade_records.get(entry[3])
            checks=[edge_decision(entry[4],grade,reports_by_edge.get(entry[3],[]),profile,reverse)[1] for reverse in (False,True)]
            if all(checks):
                endpoint_issues.append(f'{label} was matched to a path excluded by your profile: {checks[0][0]}. A nearby alternative entrance or path may work; the connection to it has not been assessed.')

    ids={h['id'] for h in selected['hazards']}
    avoided=[h for h in baseline['hazards'] if h['id'] not in ids]
    warnings=['Map and reports are incomplete. No route is certified accessible. Terrain grades are estimates; cross-slope and curb heights are unassessed.']
    warnings.extend(endpoint_issues)
    if selected['unknown_segments']:warnings.append(f"{selected['unknown_segments']} path segments have unassessed properties.")
    if max(sgap,tgap)>3:warnings.append(f'Start/end are {sgap:.0f} m / {tgap:.0f} m from the mapped path. These approach connections are unassessed and not included in directions.')
    if unassigned:warnings.append(f'{len(unassigned)} reports could not be associated with a path within 15 m.')
    revision=hashlib.sha256(json.dumps(reports,sort_keys=True).encode()).hexdigest()[:16]
    summary='No route meets your selected constraints.' if selected['blocked'] else f"Route matching known constraints: {selected['minutes']} minutes. Review unassessed conditions."
    return {'walking':baseline,'profile_route':selected,'hazards_avoided':avoided,'extra_minutes':round(max(0,selected['minutes']-baseline['minutes']),1),
            'steps':selected['steps'],'summary':summary,'hazards':reports,'warnings':warnings,
            'endpoint_issues':endpoint_issues,'constraints':profile['capabilities'],'excluded_reasons':dict(excluded),'data_revision':revision,
            'grade_source':provenance,'snap_distances_m':{'start':round(sgap,1),'end':round(tgap,1)}}
