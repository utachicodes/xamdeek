"""Small helpers shared by routers."""

from __future__ import annotations

from typing import Optional

from fastapi import HTTPException

from ..geo import Bounds, parse_bbox


def bounds_or_422(bbox: Optional[str]) -> Optional[Bounds]:
    try:
        return parse_bbox(bbox)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
