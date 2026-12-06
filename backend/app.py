"""NavAble FastAPI service."""

import hmac
import json
import logging
import math
import os
import tempfile
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import RLock
from time import monotonic

from dotenv import load_dotenv
from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.capabilities import (
    Capabilities,
    CapabilitiesInterpretationError,
    interpret_capabilities,
    interpret_capabilities_openai,
    profile_with_capabilities,
)
from backend.graph import GRAPH_FILE, ROOT, _active, compare, load_graph
from backend.photo_assessment import (
    AssessmentUnavailable,
    assess,
    lookup,
    normalized_photo,
)
from backend.profiles import (
    HAZARD_TYPES,
    PROFILE_SETTINGS,
    OpenAIInterpretationError,
    custom_profile,
    recommend_profile,
    recommend_profile_openai,
)
from backend.routing import plan as plan_personalized_route
from backend.search import SearchRateLimited, search_places

load_dotenv(ROOT / ".env", override=False)

DATA = ROOT / "data"
HAZARDS = DATA / "hazards.json"
PLACES = DATA / "places.json"
SEED = DATA / "hazards_seed.json"
_REPORT_LOCK = RLock()
app = FastAPI(title="NavAble API", version="1.0.0")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
)
app.add_middleware(GZipMiddleware, minimum_size=500)
app.mount(
    "/photos", StaticFiles(directory=DATA / "photos", check_dir=False), name="photos"
)


@app.middleware("http")
async def request_timing(request, call_next):
    started = monotonic()
    response = await call_next(request)
    elapsed = (monotonic() - started) * 1000
    response.headers["Server-Timing"] = f"app;dur={elapsed:.1f}"
    if request.url.path == "/route/personalized":
        ident = request.headers.get("x-navable-request-id", "none")
        ident = "".join(c for c in ident if c.isalnum() or c == "-")[:64]
        logging.getLogger("uvicorn.error").info(
            "Personalized route: request=%s status=%s elapsed_ms=%.0f",
            ident,
            response.status_code,
            elapsed,
        )
    return response


@app.on_event("startup")
def precompute_campus_walking_routes():
    if GRAPH_FILE.exists():
        from backend.routing import geometry, grades

        geometry(load_graph())
        grades()
        print("Campus path geometry and directional terrain estimates ready.")


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_hazards(items):
    with _REPORT_LOCK:
        HAZARDS.parent.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=HAZARDS.parent,
                prefix=HAZARDS.name + ".",
                suffix=".tmp",
                delete=False,
            ) as handle:
                temporary = Path(handle.name)
                handle.write(
                    json.dumps(items, indent=2, ensure_ascii=False, allow_nan=False)
                    + "\n"
                )
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, HAZARDS)
        finally:
            if temporary is not None and temporary.exists():
                temporary.unlink()


def require_admin(
    request: Request,
    token_header: str | None = Header(default=None, alias="X-Navable-Admin-Token"),
):
    configured = os.environ.get("NAVABLE_ADMIN_TOKEN")
    if configured:
        if token_header is None or not hmac.compare_digest(token_header, configured):
            raise HTTPException(
                403, detail="A valid X-Navable-Admin-Token header is required"
            )
        return
    host = request.client.host if request.client else ""
    if host not in {"127.0.0.1", "::1", "localhost"}:
        raise HTTPException(
            403,
            detail="Admin actions are limited to localhost until NAVABLE_ADMIN_TOKEN is configured",
        )


def resolve(value):
    for p in read_json(PLACES, []):
        if p["name"].casefold() == value.strip().casefold():
            return float(p["lat"]), float(p["lon"])
    try:
        lat, lon = (float(x.strip()) for x in value.split(","))
        if -90 <= lat <= 90 and -180 <= lon <= 180:
            return lat, lon
    except (ValueError, TypeError):
        pass
    raise HTTPException(400, detail=f"Unknown place or invalid coordinate: {value}")


class CustomRoute(BaseModel):
    start: str
    end: str
    multipliers: dict
    speed: float = Field(gt=0, le=5)


class RecommendedRoute(BaseModel):
    start: str
    end: str
    description: str = Field(min_length=2, max_length=500)


@app.get("/health")
def health():
    return {"ok": True, "photo_ai_available": bool(os.environ.get("OPENAI_API_KEY"))}


@app.post("/voice/transcribe")
def transcribe_voice(audio: UploadFile = File(...)):
    from backend.voice import VoiceUnavailable, transcribe

    try:
        return transcribe(audio.file, audio.filename or "speech.m4a")
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except VoiceUnavailable as error:
        raise HTTPException(503, detail=str(error)) from error


@app.get("/places")
def places():
    return read_json(PLACES, [])


@app.get("/places/campus")
def campus_catalog():
    from backend.campus_places import catalog

    return catalog()


@app.get("/places/search")
def place_search(q: str = Query(min_length=2, max_length=200)):
    if len(q.strip()) < 2:
        raise HTTPException(400, detail="Enter at least two characters to search.")
    try:
        return search_places(q)
    except SearchRateLimited as error:
        raise HTTPException(429, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(
            502,
            detail="Place search is unavailable. Try again or choose a saved campus destination.",
        ) from error


@app.get("/profiles")
def profiles():
    return PROFILE_SETTINGS


@app.get("/hazards")
def hazards():
    return [
        h for h in read_json(HAZARDS, []) if _active(h) and h.get("source") != "seed"
    ]


@app.get("/route")
def get_route(start: str, end: str, profile: str = "walking"):
    if profile not in PROFILE_SETTINGS:
        raise HTTPException(400, detail=f"Unknown profile: {profile}")
    try:
        origin, destination = resolve(start), resolve(end)
        return compare(load_graph(), origin, destination, PROFILE_SETTINGS[profile])
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(503, detail=f"Routing unavailable: {e}") from e


@app.post("/route/custom")
def custom_route(body: CustomRoute):
    try:
        p = custom_profile(body.multipliers, body.speed)
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    try:
        origin, destination = resolve(body.start), resolve(body.end)
        return compare(load_graph(), origin, destination, p)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(503, detail=f"Routing unavailable: {e}") from e


@app.post("/route/recommend")
def recommend_route(body: RecommendedRoute):
    try:
        if os.environ.get("OPENAI_API_KEY"):
            profile, details = recommend_profile_openai(body.description)
        else:
            profile, details = recommend_profile(body.description)
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    except OpenAIInterpretationError as e:
        raise HTTPException(502, detail=str(e)) from e
    try:
        origin, destination = resolve(body.start), resolve(body.end)
        result = compare(load_graph(), origin, destination, profile)
        result["recommendation"] = details
        return result
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(503, detail=f"Routing unavailable: {e}") from e


class PersonalizedRoute(BaseModel):
    start: str
    end: str
    profile: str = "walking"
    capabilities: Capabilities
    compact: bool = False
    max_alternatives: int = Field(default=3, ge=1, le=3)
    multipliers: dict | None = None


class InterpretNeeds(BaseModel):
    description: str = Field(min_length=2, max_length=500)
    profile: str = "walking"


@app.post("/capabilities/interpret")
def interpret_needs(body: InterpretNeeds):
    if body.profile not in PROFILE_SETTINGS:
        raise HTTPException(400, detail="Unknown profile")
    try:
        if os.environ.get("OPENAI_API_KEY"):
            return interpret_capabilities_openai(body.description, body.profile)
        return interpret_capabilities(body.description, body.profile)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except CapabilitiesInterpretationError as error:
        raise HTTPException(502, detail=str(error)) from error


@app.post("/route/personalized")
def personalized_route(body: PersonalizedRoute):
    if body.profile not in PROFILE_SETTINGS:
        raise HTTPException(400, detail="Unknown profile")
    try:
        base = PROFILE_SETTINGS[body.profile]
        if body.multipliers is not None:
            base = custom_profile(body.multipliers, base["speed"])
        profile = profile_with_capabilities(base, body.capabilities)
        reports = read_json(HAZARDS, [])
        graph = load_graph()
        start = resolve(body.start)
        end = resolve(body.end)
        result = plan_personalized_route(
            graph, start, end, profile, reports, max_alternatives=body.max_alternatives
        )
        issue_ids = {
            str(h.get("id"))
            for route in (result["walking"], result["profile_route"])
            for h in route["hazards"]
            if h.get("id") and not h.get("implicit")
        }
        result["hazard_avoiding_route"] = None
        result["hazard_avoiding_message"] = ""
        if issue_ids:
            alternate = plan_personalized_route(
                graph, start, end, profile, reports, avoid_report_ids=issue_ids
            )["profile_route"]
            if (
                not alternate["blocked"]
                and alternate["points"] == result["profile_route"]["points"]
            ):
                result["hazard_avoiding_message"] = (
                    "Your mobility route already avoids the reported issue."
                )
            else:
                result["hazard_avoiding_route"] = alternate
                result["hazard_avoiding_message"] = (
                    "No alternate route avoiding the reported issue matches your selected restrictions."
                    if alternate["blocked"]
                    else "This alternate avoids the reported issue on the other displayed routes; other conditions may be unassessed."
                )
        if body.compact:
            # The phone needs navigation geometry and warnings, not per-edge diagnostics.
            for name in ("walking", "profile_route"):
                # Keep route-matched community reports so the phone can warn
                # travelers about issues on their selected path.
                result[name] = {
                    k: v
                    for k, v in result[name].items()
                    if k not in ("terrain_profile", "steps")
                }
            if result["hazard_avoiding_route"] is not None:
                result["hazard_avoiding_route"] = {
                    k: v
                    for k, v in result["hazard_avoiding_route"].items()
                    if k not in ("terrain_profile",)
                }
            result["alternatives"] = [
                {k: v for k, v in option.items() if k != "terrain_profile"}
                for option in result["alternatives"]
            ]
            result.pop("grade_source", None)
            result.pop("excluded_reasons", None)
        return result
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error


@app.post("/report/assess")
def assess_report(
    photo: UploadFile = File(...), description: str = Form("", max_length=2000)
):
    try:
        return assess(photo.file, description)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except AssessmentUnavailable as error:
        raise HTTPException(503, detail=str(error)) from error


@app.post("/report")
def report(
    lat: float = Form(...),
    lon: float = Form(...),
    hazard_type: str = Form(...),
    severity: int = Form(...),
    wheelchair_passable: bool = Form(...),
    description: str = Form(""),
    measured_slope_pct: float | None = Form(None),
    expires_in_hours: float | None = Form(None),
    source: str = Form("app"),
    assessment_id: str | None = Form(None),
    clear_width_m: float | None = Form(None),
    path_closed: bool = Form(False),
    photo: UploadFile | None = File(None),
):
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise HTTPException(400, detail="Coordinates are out of range")
    if hazard_type not in HAZARD_TYPES:
        raise HTTPException(400, detail=f"Unknown hazard type: {hazard_type}")
    if not 1 <= severity <= 5:
        raise HTTPException(400, detail="Severity must be between 1 and 5")
    if expires_in_hours is not None and (
        not math.isfinite(expires_in_hours) or not 0 < expires_in_hours <= 8760
    ):
        raise HTTPException(400, detail="Expiry must be positive and at most one year")
    if measured_slope_pct is not None and (
        not math.isfinite(measured_slope_pct) or not -100 <= measured_slope_pct <= 100
    ):
        raise HTTPException(
            400, detail="Slope must be finite and between -100 and 100 percent"
        )
    if source not in ("app", "web", "plugin", "seed"):
        raise HTTPException(400, detail="Unknown source")
    if clear_width_m is not None and not 0 < clear_width_m <= 5:
        raise HTTPException(400, detail="Clear width must be between 0 and 5 meters")
    ident = "h_" + uuid.uuid4().hex[:10]
    photo_path = None
    assessment = None
    if photo and photo.filename:
        target = DATA / "photos" / (ident + ".jpg")
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            image, digest = normalized_photo(photo.file)
            if assessment_id:
                assessment = lookup(assessment_id, digest)
            target.write_bytes(image)
            photo_path = "photos/" + target.name
        except ValueError as error:
            raise HTTPException(400, detail=str(error)) from error
    elif assessment_id:
        raise HTTPException(400, detail="The assessed photo must be attached")
    now = datetime.now(UTC)
    item = {
        "id": ident,
        "lat": lat,
        "lon": lon,
        "hazard_type": hazard_type,
        "severity": severity,
        "wheelchair_passable": wheelchair_passable,
        "description": description,
        "photo": photo_path,
        "measured_slope_pct": measured_slope_pct,
        "source": source,
        "reported_at": now.isoformat(timespec="seconds"),
        "expires_at": (now + timedelta(hours=expires_in_hours)).isoformat(
            timespec="seconds"
        )
        if expires_in_hours
        else None,
    }
    item.update(
        {
            "assessment": assessment,
            "clear_width_m": clear_width_m,
            "path_closed": path_closed,
            "verification": "community_report",
        }
    )
    with _REPORT_LOCK:
        items = read_json(HAZARDS, [])
        items.append(item)
        write_hazards(items)
    return item


@app.delete("/hazards/{hazard_id}")
def delete_hazard(hazard_id: str, _admin=Depends(require_admin)):
    with _REPORT_LOCK:
        items = read_json(HAZARDS, [])
        deleted = next((h for h in items if h.get("id") == hazard_id), None)
        filtered = [h for h in items if h.get("id") != hazard_id]
        if len(filtered) == len(items):
            raise HTTPException(404, detail="Hazard not found")
        write_hazards(filtered)
        photo = deleted.get("photo") if deleted else None
        if photo:
            photo_root = (DATA / "photos").resolve()
            photo_path = (DATA / photo).resolve()
            if photo_path.parent == photo_root and photo_path.is_file():
                try:
                    photo_path.unlink()
                except OSError as error:
                    logging.getLogger("uvicorn.error").warning(
                        "Could not remove deleted report photo: %s", error
                    )
    return {"deleted": hazard_id}


@app.post("/admin/reset")
def reset(_admin=Depends(require_admin)):
    with _REPORT_LOCK:
        items = read_json(SEED, [])
        write_hazards(items)
    return {"ok": True, "hazards": items}


@app.get("/", include_in_schema=False)
def dashboard():
    page = ROOT / "web" / "index.html"
    if not page.exists():
        raise HTTPException(404, detail="Dashboard not found")
    return FileResponse(page)
