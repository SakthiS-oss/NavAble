"""Response models for the HTTP API.

The models name the fields clients rely on. They allow extra fields so diagnostic
data added by the planner (terrain profiles, confidence details, and so on) is passed
through unchanged instead of being silently dropped.
"""

from pydantic import BaseModel, ConfigDict


class _OpenModel(BaseModel):
    model_config = ConfigDict(extra="allow")


class Hazard(_OpenModel):
    """A community report, or a barrier mapped in OpenStreetMap (``implicit``)."""

    id: str | int
    lat: float
    lon: float
    hazard_type: str
    severity: int
    description: str | None = None
    photo: str | None = None
    source: str | None = None
    reported_at: str | None = None
    expires_at: str | None = None
    implicit: bool | None = None


class Step(_OpenModel):
    instruction: str
    distance_m: float
    lat: float
    lon: float
    hazard_id: str | int | None = None
    # The instruction as data, for building it in other languages (see guidance.py).
    maneuver: str | None = None
    strength: str | None = None
    side: str | None = None
    street: str | None = None
    hazard_type: str | None = None
    ahead_m: float | None = None


class RouteResult(_OpenModel):
    points: list[list[float]]
    length_m: float
    minutes: float
    hazards: list[Hazard]
    blocked: bool
    steps: list[Step] | None = None
    message: str | None = None
    reason: str | None = None


class CompareResponse(_OpenModel):
    walking: RouteResult
    profile_route: RouteResult
    alternatives: list[RouteResult] = []
    fallback_route: RouteResult | None = None
    hazard_avoiding_route: RouteResult | None = None
    hazard_avoiding_message: str | None = None
    hazards_avoided: list[Hazard] = []
    extra_minutes: float
    steps: list[Step]
    summary: str
    hazards: list[Hazard]
    warnings: list[str]
    recommendation: dict | None = None


class Place(_OpenModel):
    name: str
    lat: float
    lon: float
    id: str | None = None
    address: str | None = None


class Profile(_OpenModel):
    speed: float
    multipliers: dict[str, int | float | str]


class Health(BaseModel):
    ok: bool
    photo_ai_available: bool


class Transcription(_OpenModel):
    text: str


class CapabilityDraft(_OpenModel):
    capabilities: dict
    multipliers: dict[str, int | float | str]
    explanation: str
    summary: str
    notes: list[str] = []
    interpreter: str


class PhotoAssessment(_OpenModel):
    assessment_id: str
    is_barrier: bool
    hazard_type: str
    severity: int
    evidence: str
    confidence: str
    uncertainties: list[str]


class ReportCreated(Hazard):
    """A new report, plus the private key that lets its reporter delete it."""

    delete_token: str


class Deleted(BaseModel):
    deleted: str


class ResetResult(BaseModel):
    ok: bool
    hazards: list[Hazard]
