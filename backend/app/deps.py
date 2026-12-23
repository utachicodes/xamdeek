"""Shared FastAPI dependencies."""

from __future__ import annotations

from fastapi import Request

from .config import Settings
from .repository import Repository
from .storage import Storage


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_repository(request: Request) -> Repository:
    return request.app.state.repository


def get_storage(request: Request) -> Storage:
    return request.app.state.storage
