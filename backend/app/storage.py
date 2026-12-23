"""Persistence for scenarios, model runs and citizen reports.

SQLite (stdlib) keeps the pilot deployable without external services. The
PostGIS target schema lives in ``backend/sql/schema.sql``; only this module
touches SQL, so migrating it to Postgres does not change the routers.

A run row stores everything needed to reproduce it: parameters, input
provenance (with file hashes), model version and timestamps.
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

SCHEMA = """
CREATE TABLE IF NOT EXISTS scenarios (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    commune_id TEXT,
    parameters_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
    run_type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    model_version TEXT NOT NULL,
    parameters_json TEXT NOT NULL DEFAULT '{}',
    inputs_json TEXT NOT NULL DEFAULT '{}',
    outputs_json TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT
);
CREATE INDEX IF NOT EXISTS runs_scenario_idx ON runs(scenario_id, created_at);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    lon REAL NOT NULL,
    lat REAL NOT NULL,
    description TEXT NOT NULL,
    observed_at TEXT,
    depth_class TEXT,
    channel TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'received',
    contact TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_created_idx ON reports(created_at);
CREATE INDEX IF NOT EXISTS reports_bbox_idx ON reports(lon, lat);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


class Storage:
    def __init__(self, database_path: Path) -> None:
        self.database_path = Path(database_path)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as connection:
            connection.executescript(SCHEMA)

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(str(self.database_path), timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    # ----------------------------------------------------------------- scenarios

    @staticmethod
    def _scenario(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "name": row["name"],
            "description": row["description"],
            "commune_id": row["commune_id"],
            "parameters": json.loads(row["parameters_json"]),
            "created_at": row["created_at"],
        }

    def create_scenario(
        self,
        name: str,
        description: str,
        commune_id: Optional[str],
        parameters: Dict[str, Any],
    ) -> Dict[str, Any]:
        scenario_id = new_id("scn")
        created_at = now_iso()
        with self.connection() as connection:
            connection.execute(
                "INSERT INTO scenarios (id, name, description, commune_id, parameters_json, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (scenario_id, name, description, commune_id, json.dumps(parameters, ensure_ascii=False), created_at),
            )
        return {
            "id": scenario_id,
            "name": name,
            "description": description,
            "commune_id": commune_id,
            "parameters": parameters,
            "created_at": created_at,
        }

    def list_scenarios(self) -> List[Dict[str, Any]]:
        with self.connection() as connection:
            rows = connection.execute("SELECT * FROM scenarios ORDER BY created_at DESC").fetchall()
        return [self._scenario(row) for row in rows]

    def get_scenario(self, scenario_id: str) -> Optional[Dict[str, Any]]:
        with self.connection() as connection:
            row = connection.execute("SELECT * FROM scenarios WHERE id = ?", (scenario_id,)).fetchone()
        return self._scenario(row) if row else None

    # ---------------------------------------------------------------------- runs

    @staticmethod
    def _run(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "scenario_id": row["scenario_id"],
            "run_type": row["run_type"],
            "status": row["status"],
            "model_version": row["model_version"],
            "parameters": json.loads(row["parameters_json"]),
            "inputs": json.loads(row["inputs_json"]),
            "outputs": json.loads(row["outputs_json"]) if row["outputs_json"] else None,
            "error": row["error"],
            "created_at": row["created_at"],
            "started_at": row["started_at"],
            "finished_at": row["finished_at"],
        }

    def create_run(
        self,
        scenario_id: str,
        run_type: str,
        model_version: str,
        parameters: Dict[str, Any],
        inputs: Dict[str, Any],
    ) -> Dict[str, Any]:
        run_id = new_id("run")
        created_at = now_iso()
        with self.connection() as connection:
            connection.execute(
                "INSERT INTO runs (id, scenario_id, run_type, status, model_version, parameters_json,"
                " inputs_json, created_at) VALUES (?, ?, ?, 'queued', ?, ?, ?, ?)",
                (
                    run_id,
                    scenario_id,
                    run_type,
                    model_version,
                    json.dumps(parameters, ensure_ascii=False),
                    json.dumps(inputs, ensure_ascii=False),
                    created_at,
                ),
            )
        return {
            "id": run_id,
            "scenario_id": scenario_id,
            "run_type": run_type,
            "status": "queued",
            "model_version": model_version,
            "parameters": parameters,
            "inputs": inputs,
            "outputs": None,
            "error": None,
            "created_at": created_at,
            "started_at": None,
            "finished_at": None,
        }

    def mark_run_started(self, run_id: str) -> None:
        with self.connection() as connection:
            connection.execute(
                "UPDATE runs SET status = 'running', started_at = ? WHERE id = ?",
                (now_iso(), run_id),
            )

    def finish_run(
        self,
        run_id: str,
        status: str,
        outputs: Optional[Dict[str, Any]],
        error: Optional[str],
        inputs: Optional[Dict[str, Any]] = None,
    ) -> None:
        if status not in ("succeeded", "failed"):
            raise ValueError(f"finish_run: statut final attendu, reçu {status}")
        with self.connection() as connection:
            if inputs is not None:
                connection.execute(
                    "UPDATE runs SET inputs_json = ? WHERE id = ?",
                    (json.dumps(inputs, ensure_ascii=False), run_id),
                )
            connection.execute(
                "UPDATE runs SET status = ?, outputs_json = ?, error = ?, finished_at = ? WHERE id = ?",
                (
                    status,
                    json.dumps(outputs, ensure_ascii=False) if outputs is not None else None,
                    error,
                    now_iso(),
                    run_id,
                ),
            )

    def get_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        with self.connection() as connection:
            row = connection.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
        return self._run(row) if row else None

    def list_runs(self, scenario_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self.connection() as connection:
            if scenario_id:
                rows = connection.execute(
                    "SELECT * FROM runs WHERE scenario_id = ? ORDER BY created_at DESC", (scenario_id,)
                ).fetchall()
            else:
                rows = connection.execute("SELECT * FROM runs ORDER BY created_at DESC").fetchall()
        return [self._run(row) for row in rows]

    # -------------------------------------------------------------------- reports

    @staticmethod
    def _report(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "category": row["category"],
            "lon": row["lon"],
            "lat": row["lat"],
            "description": row["description"],
            "observed_at": row["observed_at"],
            "depth_class": row["depth_class"],
            "channel": row["channel"],
            "status": row["status"],
            "contact": row["contact"],
            "created_at": row["created_at"],
        }

    def create_report(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        report_id = new_id("rep")
        created_at = now_iso()
        with self.connection() as connection:
            connection.execute(
                "INSERT INTO reports (id, category, lon, lat, description, observed_at, depth_class,"
                " channel, status, contact, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)",
                (
                    report_id,
                    payload["category"],
                    payload["lon"],
                    payload["lat"],
                    payload["description"],
                    payload.get("observed_at"),
                    payload.get("depth_class"),
                    payload["channel"],
                    payload.get("contact"),
                    created_at,
                ),
            )
        return {
            "id": report_id,
            "category": payload["category"],
            "lon": payload["lon"],
            "lat": payload["lat"],
            "description": payload["description"],
            "observed_at": payload.get("observed_at"),
            "depth_class": payload.get("depth_class"),
            "channel": payload["channel"],
            "status": "received",
            "contact": payload.get("contact"),
            "created_at": created_at,
        }

    def list_reports(
        self,
        category: Optional[str] = None,
        status: Optional[str] = None,
        bounds: Optional[Tuple[float, float, float, float]] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Dict[str, Any]], int]:
        clauses: List[str] = []
        values: List[Any] = []
        if category:
            clauses.append("category = ?")
            values.append(category)
        if status:
            clauses.append("status = ?")
            values.append(status)
        if bounds:
            west, south, east, north = bounds
            clauses.append("lon >= ? AND lon <= ? AND lat >= ? AND lat <= ?")
            values.extend([west, east, south, north])
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        with self.connection() as connection:
            total = connection.execute(f"SELECT COUNT(*) AS n FROM reports{where}", values).fetchone()["n"]
            rows = connection.execute(
                f"SELECT * FROM reports{where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
                values + [limit, offset],
            ).fetchall()
        return [self._report(row) for row in rows], int(total)

    def get_report(self, report_id: str) -> Optional[Dict[str, Any]]:
        with self.connection() as connection:
            row = connection.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        return self._report(row) if row else None
