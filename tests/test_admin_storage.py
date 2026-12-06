import json
from pathlib import Path

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from backend import api as api_module
from backend import config, storage


def request_from(host):
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/admin/reset",
            "headers": [],
            "client": (host, 12345),
            "server": ("test", 80),
            "scheme": "http",
            "query_string": b"",
        }
    )


def test_admin_is_localhost_only_without_token(monkeypatch):
    monkeypatch.delenv("NAVABLE_ADMIN_TOKEN", raising=False)
    api_module.require_admin(request_from("127.0.0.1"), None)
    with pytest.raises(HTTPException) as error:
        api_module.require_admin(request_from("192.168.1.20"), None)
    assert error.value.status_code == 403


def test_admin_requires_matching_configured_token(monkeypatch):
    monkeypatch.setenv("NAVABLE_ADMIN_TOKEN", "secret-token")
    with pytest.raises(HTTPException):
        api_module.require_admin(request_from("127.0.0.1"), None)
    with pytest.raises(HTTPException):
        api_module.require_admin(request_from("127.0.0.1"), "wrong")
    api_module.require_admin(request_from("192.168.1.20"), "secret-token")


def test_hazard_write_replaces_file_atomically(monkeypatch, tmp_path):
    target = tmp_path / "hazards.json"
    target.write_text("[]", encoding="utf-8")
    monkeypatch.setattr(config, "HAZARDS_FILE", target)
    items = [{"id": "written", "reported_at": "now"}]
    storage.write_hazards(items)
    assert json.loads(target.read_text(encoding="utf-8")) == items
    assert list(Path(tmp_path).iterdir()) == [target]
