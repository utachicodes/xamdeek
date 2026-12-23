"""Pydantic request/response models for the xamdeek API.

Field constraints are the API contract: invalid geographic coordinates,
unbounded page sizes or unknown enumerations are rejected by the framework
before any handler runs. Responses never invent attributes: optional fields
stay null when the source data does not provide them.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

ReportCategory = Literal["flood", "waste", "water", "lighting", "other"]
ReportChannel = Literal["web", "sms", "ussd"]
ReportStatus = Literal["received", "verified", "rejected"]
DepthClass = Literal["none", "low", "medium", "high"]
AccessMode = Literal["walk", "transit"]


class DataSourceOut(BaseModel):
    id: str
    name: str
    provider: str
    sourceUrl: Optional[str] = None
    licence: str
    retrievedAt: Optional[str] = None
    crs: Optional[str] = None
    verticalDatum: Optional[str] = None
    confidence: float
    description: Optional[str] = None


class CommuneOut(BaseModel):
    id: str
    name: str
    commune: str
    bbox: List[float]
    center: List[float]
    displayCrs: str
    workingCrs: str


class LayerOut(BaseModel):
    id: str
    kind: Literal["vector", "raster", "grid", "basemap"]
    sourceId: Optional[str] = None
    count: Optional[int] = None
    url: Optional[str] = None
    tiled: bool = False
    synthetic: bool = False
    installed: bool
    description: Optional[str] = None


class AssetOut(BaseModel):
    id: str
    layer: str
    kind: Literal["vector", "terrain", "raster-depth", "basemap"]
    lod: int
    bounds: Optional[List[float]] = None
    url: str
    sourceId: Optional[str] = None
    bytes: Optional[int] = None
    synthetic: bool = False


class PageOut(BaseModel):
    """Bounded page envelope. ``next`` is an offset, not a URL."""

    items: List[Dict[str, Any]]
    total: int
    limit: int
    offset: int
    next: Optional[int] = None


class ScenarioCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    commune_id: Optional[str] = Field(default=None, max_length=80)
    parameters: Dict[str, Any] = Field(default_factory=dict)


class ScenarioOut(BaseModel):
    id: str
    name: str
    description: str
    commune_id: Optional[str]
    parameters: Dict[str, Any]
    created_at: str


class RunCreate(BaseModel):
    run_type: str = Field(default="exposure", max_length=60)
    parameters: Dict[str, Any] = Field(default_factory=dict)


class RunOut(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    id: str
    scenario_id: str
    run_type: str
    status: Literal["queued", "running", "succeeded", "failed"]
    model_version: str
    parameters: Dict[str, Any]
    inputs: Dict[str, Any]
    outputs: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    created_at: str
    started_at: Optional[str] = None
    finished_at: Optional[str] = None


class CompareOut(BaseModel):
    a: RunOut
    b: RunOut
    comparable: bool
    reason: Optional[str] = None
    deltas: Dict[str, Any] = Field(default_factory=dict)


class ReportCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    category: ReportCategory
    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)
    description: str = Field(min_length=1, max_length=2000)
    observed_at: Optional[str] = Field(default=None, max_length=40)
    depth_class: Optional[DepthClass] = None
    channel: ReportChannel = "web"
    contact: Optional[str] = Field(default=None, max_length=200)


class ReportOut(BaseModel):
    id: str
    category: ReportCategory
    lon: float
    lat: float
    description: str
    observed_at: Optional[str]
    depth_class: Optional[DepthClass]
    channel: ReportChannel
    status: ReportStatus
    contact: Optional[str]
    inside_pilot: bool
    created_at: str


class AccessFacility(BaseModel):
    id: str
    name: Optional[str]
    category: str
    lon: float
    lat: float
    travel_minutes: float


class AccessResult(BaseModel):
    mode: AccessMode
    minutes: int
    origin: Dict[str, float]
    snapped: Optional[Dict[str, Any]]
    speed_kmh: Optional[float]
    reachable: Dict[str, Any]
    facilities: List[AccessFacility]
    facilities_by_category: Dict[str, int]
    population: Optional[Dict[str, Any]]
    engine: Dict[str, Any]
    caveats: List[str]
    sources: List[str]
