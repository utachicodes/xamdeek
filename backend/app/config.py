"""Runtime configuration for the xamdeek API.

Everything is environment-driven so the API can run against the processed
data in ``public/data`` locally, or a mounted object store in production.
No secret is ever read from a file in the repository.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    """Immutable settings resolved once at process start."""

    data_dir: Path
    var_dir: Path
    database_path: Path
    cors_origins: Tuple[str, ...]
    cors_origin_regex: Optional[str] = None

    @classmethod
    def from_env(cls) -> "Settings":
        data_dir = Path(os.environ.get("XAMDEEK_DATA_DIR", REPO_ROOT / "public" / "data"))
        var_dir = Path(os.environ.get("XAMDEEK_VAR_DIR", REPO_ROOT / "backend" / "var"))
        database_path = Path(os.environ.get("XAMDEEK_DATABASE", var_dir / "xamdeek.sqlite3"))
        raw_origins = os.environ.get(
            "XAMDEEK_CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        )
        origins = tuple(origin.strip() for origin in raw_origins.split(",") if origin.strip())
        # Dev servers pick the next free port (3001, 3010, …); allowing any
        # loopback origin keeps the local workspace usable. Production sets
        # XAMDEEK_CORS_ORIGIN_REGEX="" and an explicit origin list.
        origin_regex = os.environ.get(
            "XAMDEEK_CORS_ORIGIN_REGEX", r"https?://(localhost|127\.0\.0\.1)(:\d+)?$"
        )
        return cls(
            data_dir=data_dir,
            var_dir=var_dir,
            database_path=database_path,
            cors_origins=origins,
            cors_origin_regex=origin_regex or None,
        )

    def ensure_directories(self) -> None:
        self.var_dir.mkdir(parents=True, exist_ok=True)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
