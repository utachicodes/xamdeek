"""Environment configuration."""

from __future__ import annotations

import re

from app.config import Settings


def test_default_cors_regex_covers_shifted_dev_ports(monkeypatch):
    monkeypatch.delenv("XAMDEEK_CORS_ORIGIN_REGEX", raising=False)
    settings = Settings.from_env()
    assert settings.cors_origin_regex
    for origin in ["http://localhost:3000", "http://localhost:3010", "http://127.0.0.1:3001"]:
        assert re.match(settings.cors_origin_regex, origin), origin
    assert not re.match(settings.cors_origin_regex, "https://evil.example.com")


def test_cors_regex_can_be_disabled(monkeypatch):
    monkeypatch.setenv("XAMDEEK_CORS_ORIGIN_REGEX", "")
    assert Settings.from_env().cors_origin_regex is None
