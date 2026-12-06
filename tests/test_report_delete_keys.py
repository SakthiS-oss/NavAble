import json

import pytest
from fastapi.testclient import TestClient

from backend import api, config


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "HAZARDS_FILE", tmp_path / "hazards.json")
    monkeypatch.setattr(config, "REPORT_KEYS_FILE", tmp_path / "report_keys.json")
    monkeypatch.setattr(config, "PHOTOS_DIR", tmp_path / "photos")
    monkeypatch.delenv("NAVABLE_ADMIN_TOKEN", raising=False)
    # TestClient requests come from "testclient", not localhost, like a phone on Wi-Fi.
    return TestClient(api.app)


def submit(client):
    response = client.post(
        "/report",
        data={
            "lat": "38.9858",
            "lon": "-76.9426",
            "hazard_type": "stairs",
            "severity": "3",
            "wheelchair_passable": "false",
        },
    )
    assert response.status_code == 200
    return response.json()


def test_reporter_can_delete_their_own_report_from_a_phone(client):
    report = submit(client)
    key = report["delete_token"]
    response = client.delete(f"/hazards/{report['id']}", headers={"X-Navable-Delete-Token": key})
    assert response.status_code == 200
    assert client.get("/hazards").json() == []
    assert json.loads(config.REPORT_KEYS_FILE.read_text()) == {}


def test_others_cannot_delete_a_report(client):
    report = submit(client)
    other = submit(client)
    for headers in (
        {},
        {"X-Navable-Delete-Token": "guess"},
        {"X-Navable-Delete-Token": other["delete_token"]},
    ):
        response = client.delete(f"/hazards/{report['id']}", headers=headers)
        assert response.status_code == 403
    assert {h["id"] for h in client.get("/hazards").json()} == {report["id"], other["id"]}


def test_delete_keys_never_appear_in_report_data(client):
    report = submit(client)
    listed = client.get("/hazards").text
    stored = config.HAZARDS_FILE.read_text()
    for text in (listed, stored):
        assert report["delete_token"] not in text
        assert "delete_token" not in text
    # Only a hash is kept on disk.
    assert report["delete_token"] not in config.REPORT_KEYS_FILE.read_text()
