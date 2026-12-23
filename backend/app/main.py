"""xamdeek API application factory.

Run locally: ``pnpm backend:dev`` (uvicorn on port 8000).
"""

from __future__ import annotations

from typing import Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import Settings
from .repository import AssetNotFound, DataUnavailable, Repository, UnknownLayer
from .routers import analysis, catalogue, features, reports, scenarios
from .storage import Storage

API_VERSION = "0.1.0"


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    resolved = settings or Settings.from_env()
    resolved.ensure_directories()
    repository = Repository(resolved.data_dir)
    storage = Storage(resolved.database_path)

    app = FastAPI(
        title="xamdeek API",
        version=API_VERSION,
        description=(
            "Jumeau numérique géospatial de Dakar (zone pilote Pikine). "
            "CRS d’affichage EPSG:4326, CRS de travail métrique EPSG:32628. "
            "Aucune donnée géographique n’est inventée: les champs absents restent nuls "
            "et les entrées synthétiques sont étiquetées."
        ),
    )
    app.state.settings = resolved
    app.state.repository = repository
    app.state.storage = storage
    app.state.walk_network = None

    if resolved.cors_origins or resolved.cors_origin_regex:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(resolved.cors_origins),
            allow_origin_regex=resolved.cors_origin_regex,
            allow_methods=["GET", "POST"],
            allow_headers=["*"],
        )

    app.include_router(catalogue.router)
    app.include_router(features.router)
    app.include_router(scenarios.router)
    app.include_router(analysis.router)
    app.include_router(reports.router)

    @app.exception_handler(DataUnavailable)
    def data_unavailable(_request: Request, exc: DataUnavailable) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": str(exc)})

    @app.exception_handler(AssetNotFound)
    def asset_not_found(_request: Request, exc: AssetNotFound) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.exception_handler(UnknownLayer)
    def unknown_layer(_request: Request, exc: UnknownLayer) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.get("/healthz", tags=["catalogue"])
    def healthz() -> dict:
        try:
            repository.manifest
            data_ok = True
        except DataUnavailable:
            data_ok = False
        return {
            "status": "ok" if data_ok else "degraded",
            "service": "xamdeek-api",
            "version": API_VERSION,
            "data": {"manifest": data_ok},
        }

    return app


app = create_app()
