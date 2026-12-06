"""HTTP routes for the NavAble service."""

import hmac
import logging
import math
import os
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from time import monotonic

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import config, storage
from backend.capabilities import (
    Capabilities,
    CapabilitiesInterpretationError,
    interpret_capabilities,
    interpret_capabilities_openai,
    profile_with_capabilities,
)
from backend.graph import load_graph
from backend.models import (
    CapabilityDraft,
    CompareResponse,
    Deleted,
    Hazard,
    Health,
    PhotoAssessment,
    Place,
    Profile,
    ReportCreated,
    ResetResult,
    Transcription,
)
from backend.photo_assessment import AssessmentUnavailable, assess, lookup, normalized_photo
from backend.profiles import (
    HAZARD_TYPES,
    PROFILE_SETTINGS,
    OpenAIInterpretationError,
    custom_profile,
    recommend_profile,
    recommend_profile_openai,
)
from backend.routing import compare, plan
from backend.search import SearchRateLimited, search_places

load_dotenv(config.ROOT / ".env", override=False)
logger = logging.getLogger(__name__)

# Route payloads only include optional fields the planner actually produced.
ROUTE_RESPONSE = {"response_model": CompareResponse, "response_model_exclude_unset": True}
# Fields the phone does not need in compact responses.
COMPACT_ROUTE_DROPS = ("terrain_profile", "steps")


@asynccontextmanager
async def lifespan(_app):
    if config.GRAPH_FILE.exists():
        from backend.routing import geometry, grades

        geometry(load_graph())
        grades()
        logger.info("Campus path geometry and directional terrain estimates ready.")
    yield


app = FastAPI(title="NavAble API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.add_middleware(GZipMiddleware, minimum_size=500)
app.mount("/photos", StaticFiles(directory=config.PHOTOS_DIR, check_dir=False), name="photos")


GENERIC_FAILURE = "Something went wrong. Please try again."


@app.exception_handler(Exception)
async def unexpected_error(request, error):
    """Log unexpected failures and answer with a plain message, never internal details."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": GENERIC_FAILURE})


@app.middleware("http")
async def request_timing(request, call_next):
    started = monotonic()
    response = await call_next(request)
    elapsed_ms = (monotonic() - started) * 1000
    response.headers["Server-Timing"] = f"app;dur={elapsed_ms:.1f}"
    if request.url.path == "/route/personalized":
        request_id = request.headers.get("x-navable-request-id", "none")
        request_id = "".join(c for c in request_id if c.isalnum() or c == "-")[:64]
        logger.info(
            "Personalized route: request=%s status=%s elapsed_ms=%.0f",
            request_id,
            response.status_code,
            elapsed_ms,
        )
    return response


# --- Helpers -----------------------------------------------------------------------------


def require_admin(
    request: Request,
    token_header: str | None = Header(default=None, alias="X-Navable-Admin-Token"),
):
    """Allow admin actions with the configured token, or from localhost if none is set."""
    configured = os.environ.get("NAVABLE_ADMIN_TOKEN")
    if configured:
        if token_header is None or not hmac.compare_digest(token_header, configured):
            raise HTTPException(403, detail="A valid X-Navable-Admin-Token header is required")
        return
    host = request.client.host if request.client else ""
    if host not in {"127.0.0.1", "::1", "localhost"}:
        raise HTTPException(
            403,
            detail="Admin actions are limited to localhost until NAVABLE_ADMIN_TOKEN is configured",
        )


def resolve(value):
    """Resolve a place name (saved or campus directory) or "lat,lon" to a (lat, lon) tuple."""
    for place in storage.read_places():
        if place["name"].casefold() == value.strip().casefold():
            return float(place["lat"]), float(place["lon"])
    try:
        lat, lon = (float(part.strip()) for part in value.split(","))
    except (ValueError, TypeError):
        lat = lon = None
    if lat is not None and -90 <= lat <= 90 and -180 <= lon <= 180:
        return lat, lon
    place = campus_place(value)
    if place is not None:
        return float(place["lat"]), float(place["lon"])
    raise HTTPException(400, detail=f"Unknown place or invalid coordinate: {value}")


def campus_place(name):
    """The campus directory place for a name: an exact name match, else the best match."""
    from backend.campus_places import local_search, normalize

    matches = local_search(name, limit=8)
    wanted = normalize(name)
    exact = [p for p in matches if normalize(p["name"]) == wanted]
    return (exact or matches or [None])[0]


def _compare_or_error(start, end, profile):
    """Run the planner with stored reports, translating failures into HTTP errors."""
    try:
        return compare(load_graph(), resolve(start), resolve(end), profile)
    except HTTPException:
        raise
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except Exception as error:
        logger.exception("Routing failed")
        raise HTTPException(503, detail="Routing is unavailable right now.") from error


def _require_profile(name):
    if name not in PROFILE_SETTINGS:
        raise HTTPException(400, detail=f"Unknown profile: {name}")
    return PROFILE_SETTINGS[name]


def _without(mapping, keys):
    return {k: v for k, v in mapping.items() if k not in keys}


# --- Request bodies ----------------------------------------------------------------------


class CustomRoute(BaseModel):
    start: str
    end: str
    multipliers: dict
    speed: float = Field(gt=0, le=5)


class RecommendedRoute(BaseModel):
    start: str
    end: str
    description: str = Field(min_length=2, max_length=500)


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


# --- Status, places and profiles ---------------------------------------------------------


@app.get("/health", response_model=Health)
def health():
    return {"ok": True, "photo_ai_available": bool(os.environ.get("OPENAI_API_KEY"))}


@app.get("/places", response_model=list[Place])
def places():
    return storage.read_places()


@app.get("/places/campus", response_model=list[Place])
def campus_catalog():
    from backend.campus_places import catalog

    return catalog()


@app.get("/places/search", response_model=list[Place])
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


@app.get("/profiles", response_model=dict[str, Profile])
def profiles():
    return PROFILE_SETTINGS


# --- Routing -----------------------------------------------------------------------------


@app.get("/route", **ROUTE_RESPONSE)
def get_route(start: str, end: str, profile: str = "walking"):
    return _compare_or_error(start, end, _require_profile(profile))


@app.post("/route/custom", **ROUTE_RESPONSE)
def custom_route(body: CustomRoute):
    try:
        profile = custom_profile(body.multipliers, body.speed)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    return _compare_or_error(body.start, body.end, profile)


@app.post("/route/recommend", **ROUTE_RESPONSE)
def recommend_route(body: RecommendedRoute):
    try:
        if os.environ.get("OPENAI_API_KEY"):
            profile, details = recommend_profile_openai(body.description)
        else:
            profile, details = recommend_profile(body.description)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except OpenAIInterpretationError as error:
        raise HTTPException(502, detail=str(error)) from error
    result = _compare_or_error(body.start, body.end, profile)
    result["recommendation"] = details
    return result


@app.post("/capabilities/interpret", response_model=CapabilityDraft)
def interpret_needs(body: InterpretNeeds):
    _require_profile(body.profile)
    try:
        if os.environ.get("OPENAI_API_KEY"):
            return interpret_capabilities_openai(body.description, body.profile)
        return interpret_capabilities(body.description, body.profile)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except CapabilitiesInterpretationError as error:
        raise HTTPException(502, detail=str(error)) from error


def _hazard_avoiding_route(graph, start, end, profile, reports, result):
    """Add a route that also avoids every community report on the displayed routes."""
    issue_ids = {
        str(h.get("id"))
        for route in (result["walking"], result["profile_route"])
        for h in route["hazards"]
        if h.get("id") and not h.get("implicit")
    }
    result["hazard_avoiding_route"] = None
    result["hazard_avoiding_message"] = ""
    if not issue_ids:
        return
    alternate = plan(graph, start, end, profile, reports, avoid_report_ids=issue_ids)
    alternate = alternate["profile_route"]
    if not alternate["blocked"] and alternate["points"] == result["profile_route"]["points"]:
        result["hazard_avoiding_message"] = "Your mobility route already avoids the reported issue."
        return
    result["hazard_avoiding_route"] = alternate
    if alternate["blocked"]:
        result["hazard_avoiding_message"] = (
            "No alternate route avoiding the reported issue matches your selected restrictions."
        )
    else:
        result["hazard_avoiding_message"] = (
            "This alternate avoids the reported issue on the other displayed routes; "
            "other conditions may be unassessed."
        )


def _compact(result):
    """Drop per-edge diagnostics the phone does not use.

    Route-matched community reports are kept so the phone can warn travelers.
    """
    for name in ("walking", "profile_route"):
        result[name] = _without(result[name], COMPACT_ROUTE_DROPS)
    if result["hazard_avoiding_route"] is not None:
        result["hazard_avoiding_route"] = _without(
            result["hazard_avoiding_route"], ("terrain_profile",)
        )
    result["alternatives"] = [
        _without(option, ("terrain_profile",)) for option in result["alternatives"]
    ]
    result.pop("grade_source", None)
    result.pop("excluded_reasons", None)
    return result


@app.post("/route/personalized", **ROUTE_RESPONSE)
def personalized_route(body: PersonalizedRoute):
    base = _require_profile(body.profile)
    try:
        if body.multipliers is not None:
            base = custom_profile(body.multipliers, base["speed"])
        profile = profile_with_capabilities(base, body.capabilities)
        reports = storage.read_hazards()
        graph = load_graph()
        start, end = resolve(body.start), resolve(body.end)
        result = plan(graph, start, end, profile, reports, max_alternatives=body.max_alternatives)
        _hazard_avoiding_route(graph, start, end, profile, reports, result)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    return _compact(result) if body.compact else result


# --- Hazard reports ----------------------------------------------------------------------


@app.get("/hazards", response_model=list[Hazard])
def hazards():
    return [h for h in storage.read_active_hazards() if h.get("source") != "seed"]


@app.post("/voice/transcribe", response_model=Transcription)
def transcribe_voice(audio: UploadFile = File(...)):
    from backend.voice import VoiceUnavailable, transcribe

    try:
        return transcribe(audio.file, audio.filename or "speech.m4a")
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except VoiceUnavailable as error:
        raise HTTPException(503, detail=str(error)) from error


@app.post("/report/assess", response_model=PhotoAssessment)
def assess_report(photo: UploadFile = File(...), description: str = Form("", max_length=2000)):
    try:
        return assess(photo.file, description)
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    except AssessmentUnavailable as error:
        raise HTTPException(503, detail=str(error)) from error


def _validate_report(
    lat, lon, hazard_type, severity, expires_in_hours, measured_slope_pct, source, clear_width_m
):
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise HTTPException(400, detail="Coordinates are out of range")
    if hazard_type not in HAZARD_TYPES:
        raise HTTPException(400, detail=f"Unknown hazard type: {hazard_type}")
    if not 1 <= severity <= 5:
        raise HTTPException(400, detail="Severity must be between 1 and 5")
    if expires_in_hours is not None and (
        not math.isfinite(expires_in_hours)
        or not 0 < expires_in_hours <= config.MAX_REPORT_EXPIRY_HOURS
    ):
        raise HTTPException(400, detail="Expiry must be positive and at most one year")
    if measured_slope_pct is not None and (
        not math.isfinite(measured_slope_pct) or not -100 <= measured_slope_pct <= 100
    ):
        raise HTTPException(400, detail="Slope must be finite and between -100 and 100 percent")
    if source not in config.REPORT_SOURCES:
        raise HTTPException(400, detail="Unknown source")
    if clear_width_m is not None and not 0 < clear_width_m <= config.MAX_CLEAR_WIDTH_M:
        raise HTTPException(
            400, detail=f"Clear width must be between 0 and {config.MAX_CLEAR_WIDTH_M} meters"
        )


def _save_photo(photo, report_id, assessment_id):
    """Store a normalized copy of the upload; return (relative path, AI assessment)."""
    target = config.PHOTOS_DIR / f"{report_id}.jpg"
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        image, digest = normalized_photo(photo.file)
        assessment = lookup(assessment_id, digest) if assessment_id else None
    except ValueError as error:
        raise HTTPException(400, detail=str(error)) from error
    target.write_bytes(image)
    return f"photos/{target.name}", assessment


@app.post("/report", response_model=ReportCreated)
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
    _validate_report(
        lat,
        lon,
        hazard_type,
        severity,
        expires_in_hours,
        measured_slope_pct,
        source,
        clear_width_m,
    )
    report_id = "h_" + uuid.uuid4().hex[:10]
    photo_path, assessment = None, None
    if photo and photo.filename:
        photo_path, assessment = _save_photo(photo, report_id, assessment_id)
    elif assessment_id:
        raise HTTPException(400, detail="The assessed photo must be attached")

    now = datetime.now(UTC)
    expires_at = None
    if expires_in_hours:
        expires_at = (now + timedelta(hours=expires_in_hours)).isoformat(timespec="seconds")
    item = {
        "id": report_id,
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
        "expires_at": expires_at,
        "assessment": assessment,
        "clear_width_m": clear_width_m,
        "path_closed": path_closed,
        "verification": "community_report",
    }
    storage.add_hazard(item)
    # Returned only here, to the reporter: it lets them delete this report later.
    delete_key = secrets.token_urlsafe(24)
    storage.save_report_key(report_id, delete_key)
    return {**item, "delete_token": delete_key}


@app.delete("/hazards/{hazard_id}", response_model=Deleted)
def delete_hazard(
    hazard_id: str,
    request: Request,
    delete_token: str | None = Header(default=None, alias="X-Navable-Delete-Token"),
    admin_token: str | None = Header(default=None, alias="X-Navable-Admin-Token"),
):
    """Reporters delete their own reports with the key they were given; admins delete any."""
    if not storage.report_key_matches(hazard_id, delete_token):
        require_admin(request, admin_token)
    if storage.delete_hazard(hazard_id) is None:
        raise HTTPException(404, detail="Hazard not found")
    return {"deleted": hazard_id}


@app.post("/admin/reset", response_model=ResetResult)
def reset(_admin=Depends(require_admin)):
    return {"ok": True, "hazards": storage.reset_hazards()}


@app.get("/", include_in_schema=False, response_class=FileResponse)
def dashboard():
    if not config.DASHBOARD_PAGE.exists():
        raise HTTPException(404, detail="Dashboard not found")
    return FileResponse(config.DASHBOARD_PAGE)
