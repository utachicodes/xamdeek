"""Catalogue, communes and 3D asset serving."""

from __future__ import annotations

from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from ..deps import get_repository
from ..models import AssetOut, CommuneOut, LayerOut
from ..repository import Repository

router = APIRouter(tags=["catalogue"])

MEDIA_TYPES = {
    ".geojson": "application/geo+json",
    ".json": "application/json",
    ".bin": "application/octet-stream",
    ".png": "image/png",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".b3dm": "application/octet-stream",
    ".pnts": "application/octet-stream",
}


def media_type_for(path: Path) -> str:
    return MEDIA_TYPES.get(path.suffix.lower(), "application/octet-stream")


@router.get("/layers", response_model=List[LayerOut])
def list_layers(repository: Repository = Depends(get_repository)) -> List[LayerOut]:
    return [LayerOut(**entry) for entry in repository.layers()]


@router.get("/communes", response_model=List[CommuneOut])
def list_communes(repository: Repository = Depends(get_repository)) -> List[CommuneOut]:
    return [CommuneOut(**commune) for commune in repository.communes()]


@router.get("/communes/{commune_id}", response_model=CommuneOut)
def get_commune(commune_id: str, repository: Repository = Depends(get_repository)) -> CommuneOut:
    commune = repository.commune(commune_id)
    if commune is None:
        raise HTTPException(status_code=404, detail=f"Commune inconnue: {commune_id}")
    return CommuneOut(**commune)


@router.get("/3d/assets", response_model=List[AssetOut])
def list_assets(repository: Repository = Depends(get_repository)) -> List[AssetOut]:
    return [AssetOut(**asset) for asset in repository.assets()]


@router.get("/3d/tiles/{asset_path:path}")
def get_asset(asset_path: str, repository: Repository = Depends(get_repository)) -> FileResponse:
    """Serve a binary 3D/terrain asset from the immutable data directory."""
    path = repository.resolve_asset_path(f"/data/{asset_path}")
    return FileResponse(path, media_type=media_type_for(path), filename=path.name)
