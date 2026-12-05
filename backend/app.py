"""NavAble FastAPI service."""
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import json, uuid
from typing import Optional
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from PIL import Image, UnidentifiedImageError
from backend.search import search_places, SearchRateLimited
from backend.profiles import HAZARD_TYPES, PROFILE_SETTINGS, OpenAIInterpretationError, custom_profile, recommend_profile, recommend_profile_openai
from backend.graph import ROOT, GRAPH_FILE, load_graph, compare, refresh_hazards, warm_profile_routes, _active

DATA=ROOT/"data"; HAZARDS=DATA/"hazards.json"; PLACES=DATA/"places.json"; SEED=DATA/"hazards_seed.json"
app=FastAPI(title="NavAble API",version="1.0.0")
app.add_middleware(CORSMiddleware,allow_origins=["*"],allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
app.mount("/photos",StaticFiles(directory=DATA/"photos",check_dir=False),name="photos")

@app.on_event("startup")
def precompute_campus_walking_routes():
    if GRAPH_FILE.exists():
        print("Precomputing routes to saved campus destinations for every preset profile...")
        try:
            snapped=refresh_hazards(read_json(HAZARDS,[]))
            count=warm_profile_routes(read_json(PLACES,[]),PROFILE_SETTINGS,snapped)
            print(f"Routes ready for {count} destination/profile combinations.")
        except Exception as error:
            print(f"Route precompute failed; routes will be calculated on demand: {error}")

def read_json(path, default):
    try:return json.loads(path.read_text(encoding="utf-8"))
    except (OSError,ValueError):return default
def write_hazards(items):
    HAZARDS.write_text(json.dumps(items,indent=2,ensure_ascii=False)+"\n",encoding="utf-8"); refresh_hazards(items)
def resolve(value):
    for p in read_json(PLACES,[]):
        if p["name"].casefold()==value.strip().casefold():return float(p["lat"]),float(p["lon"])
    try:
        lat,lon=(float(x.strip()) for x in value.split(","))
        if -90<=lat<=90 and -180<=lon<=180:return lat,lon
    except (ValueError,TypeError):pass
    raise HTTPException(400,detail=f"Unknown place or invalid coordinate: {value}")
class CustomRoute(BaseModel):
    start:str
    end:str
    multipliers:dict
    speed:float=Field(gt=0,le=5)

class RecommendedRoute(BaseModel):
    start:str
    end:str
    description:str=Field(min_length=2,max_length=500)

@app.get("/health")
def health():return {"ok":True}
@app.get("/places")
def places():return read_json(PLACES,[])
@app.get("/places/search")
def place_search(q:str=Query(min_length=2,max_length=200)):
    if len(q.strip())<2:raise HTTPException(400,detail="Enter at least two characters to search.")
    try:return search_places(q)
    except SearchRateLimited as error:raise HTTPException(429,detail=str(error)) from error
    except Exception as error:raise HTTPException(502,detail="Place search is unavailable. Try again or choose a saved campus destination.") from error
@app.get("/profiles")
def profiles():return PROFILE_SETTINGS
@app.get("/hazards")
def hazards():return [h for h in read_json(HAZARDS,[]) if _active(h)]
@app.get("/route")
def get_route(start:str,end:str,profile:str="walking"):
    if profile not in PROFILE_SETTINGS:raise HTTPException(400,detail=f"Unknown profile: {profile}")
    try:
        origin,destination=resolve(start),resolve(end)
        return compare(load_graph(),origin,destination,PROFILE_SETTINGS[profile])
    except HTTPException:raise
    except ValueError as e:raise HTTPException(400,detail=str(e)) from e
    except Exception as e:raise HTTPException(503,detail=f"Routing unavailable: {e}") from e
@app.post("/route/custom")
def custom_route(body:CustomRoute):
    try:p=custom_profile(body.multipliers,body.speed)
    except ValueError as e:raise HTTPException(400,detail=str(e)) from e
    try:
        origin,destination=resolve(body.start),resolve(body.end)
        return compare(load_graph(),origin,destination,p)
    except HTTPException:raise
    except ValueError as e:raise HTTPException(400,detail=str(e)) from e
    except Exception as e:raise HTTPException(503,detail=f"Routing unavailable: {e}") from e
@app.post("/route/recommend")
def recommend_route(body:RecommendedRoute):
    try:
        if os.environ.get("OPENAI_API_KEY"):
            profile,details=recommend_profile_openai(body.description)
        else:
            profile,details=recommend_profile(body.description)
    except ValueError as e:raise HTTPException(400,detail=str(e)) from e
    except OpenAIInterpretationError as e:raise HTTPException(502,detail=str(e)) from e
    try:
        origin,destination=resolve(body.start),resolve(body.end)
        result=compare(load_graph(),origin,destination,profile)
        result["recommendation"]=details
        return result
    except HTTPException:raise
    except ValueError as e:raise HTTPException(400,detail=str(e)) from e
    except Exception as e:raise HTTPException(503,detail=f"Routing unavailable: {e}") from e
@app.post("/report")
async def report(lat:float=Form(...),lon:float=Form(...),hazard_type:str=Form(...),severity:int=Form(...),wheelchair_passable:bool=Form(...),description:str=Form(""),measured_slope_pct:Optional[float]=Form(None),expires_in_hours:Optional[float]=Form(None),source:str=Form("app"),photo:Optional[UploadFile]=File(None)):
    if not -90<=lat<=90 or not -180<=lon<=180:raise HTTPException(400,detail="Coordinates are out of range")
    if hazard_type not in HAZARD_TYPES:raise HTTPException(400,detail=f"Unknown hazard type: {hazard_type}")
    if not 1<=severity<=5:raise HTTPException(400,detail="Severity must be between 1 and 5")
    if expires_in_hours is not None and expires_in_hours<=0:raise HTTPException(400,detail="Expiry must be positive")
    if source not in ("app","web","plugin","seed"):raise HTTPException(400,detail="Unknown source")
    items=read_json(HAZARDS,[]); ident="h_"+uuid.uuid4().hex[:10]; photo_path=None
    if photo and photo.filename:
        target=DATA/"photos"/(ident+".jpg"); target.parent.mkdir(parents=True,exist_ok=True)
        try:
            im=Image.open(photo.file); im.load(); im.thumbnail((1280,1280))
            if im.mode!="RGB":im=im.convert("RGB")
            im.save(target,"JPEG",quality=88,optimize=True); photo_path="photos/"+target.name
        except (UnidentifiedImageError,OSError,ValueError) as e:raise HTTPException(400,detail="Photo must be a valid image") from e
    now=datetime.now(timezone.utc)
    item={"id":ident,"lat":lat,"lon":lon,"hazard_type":hazard_type,"severity":severity,"wheelchair_passable":wheelchair_passable,"description":description,"photo":photo_path,"measured_slope_pct":measured_slope_pct,"source":source,"reported_at":now.isoformat(timespec="seconds"),"expires_at":(now+timedelta(hours=expires_in_hours)).isoformat(timespec="seconds") if expires_in_hours else None}
    items.append(item);write_hazards(items);return item
@app.delete("/hazards/{hazard_id}")
def delete_hazard(hazard_id:str):
    items=read_json(HAZARDS,[]); filtered=[h for h in items if h.get("id")!=hazard_id]
    if len(filtered)==len(items):raise HTTPException(404,detail="Hazard not found")
    write_hazards(filtered);return {"deleted":hazard_id}
@app.post("/admin/reset")
def reset():
    items=read_json(SEED,[]);write_hazards(items);return {"ok":True,"hazards":items}
@app.get("/",include_in_schema=False)
def dashboard():
    page=ROOT/"web"/"index.html"
    if not page.exists():raise HTTPException(404,detail="Dashboard not found")
    return FileResponse(page)
