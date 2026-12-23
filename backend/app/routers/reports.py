"""Citizen reports: web now, SMS/USSD-ready channel field."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..deps import get_repository, get_storage
from ..geo import bbox_contains_point
from ..models import PageOut, ReportCategory, ReportCreate, ReportOut, ReportStatus
from ..repository import Repository
from ..storage import Storage
from ._common import bounds_or_422

router = APIRouter(tags=["reports"])


def _with_pilot_flag(report: dict, repository: Repository) -> dict:
    report = dict(report)
    report["inside_pilot"] = bbox_contains_point(repository.pilot_bounds(), report["lon"], report["lat"])
    return report


@router.post("/reports", response_model=ReportOut, status_code=201)
def create_report(
    payload: ReportCreate,
    repository: Repository = Depends(get_repository),
    storage: Storage = Depends(get_storage),
) -> ReportOut:
    report = storage.create_report(payload.model_dump())
    return ReportOut(**_with_pilot_flag(report, repository))


@router.get("/reports", response_model=PageOut)
def list_reports(
    category: Optional[ReportCategory] = Query(default=None),
    status: Optional[ReportStatus] = Query(default=None),
    bbox: Optional[str] = Query(default=None, description="ouest,sud,est,nord (EPSG:4326)"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    repository: Repository = Depends(get_repository),
    storage: Storage = Depends(get_storage),
) -> PageOut:
    bounds = bounds_or_422(bbox)
    rows, total = storage.list_reports(
        category=category, status=status, bounds=bounds, limit=limit, offset=offset
    )
    items = [_with_pilot_flag(row, repository) for row in rows]
    return PageOut(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        next=offset + limit if offset + limit < total else None,
    )


@router.get("/reports/{report_id}", response_model=ReportOut)
def get_report(
    report_id: str,
    repository: Repository = Depends(get_repository),
    storage: Storage = Depends(get_storage),
) -> ReportOut:
    report = storage.get_report(report_id)
    if report is None:
        raise HTTPException(status_code=404, detail=f"Signalement inconnu: {report_id}")
    return ReportOut(**_with_pilot_flag(report, repository))
