import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main as face_main


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(face_main, "INTERNAL_SERVICE_TOKEN", None)
    monkeypatch.setattr(
        face_main,
        "extract_face_embeddings",
        lambda image_bytes: [],
    )

    with TestClient(face_main.app) as test_client:
        yield test_client


def test_health_endpoint_is_public(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_face_endpoint_allows_local_development_without_token(client):
    response = client.post(
        "/face-embeddings",
        files={"file": ("sample.jpg", b"fake-image", "image/jpeg")},
    )

    assert response.status_code == 200
    assert response.json()["success"] is True
    assert response.json()["total_faces"] == 0


def test_face_endpoint_rejects_missing_token(client, monkeypatch):
    monkeypatch.setattr(face_main, "INTERNAL_SERVICE_TOKEN", "expected-secret")

    response = client.post(
        "/face-embeddings",
        files={"file": ("sample.jpg", b"fake-image", "image/jpeg")},
    )

    assert response.status_code == 401


def test_face_endpoint_rejects_invalid_token(client, monkeypatch):
    monkeypatch.setattr(face_main, "INTERNAL_SERVICE_TOKEN", "expected-secret")

    response = client.post(
        "/face-embeddings",
        headers={"X-Internal-Service-Token": "wrong-secret"},
        files={"file": ("sample.jpg", b"fake-image", "image/jpeg")},
    )

    assert response.status_code == 401


def test_face_endpoint_accepts_valid_token(client, monkeypatch):
    monkeypatch.setattr(face_main, "INTERNAL_SERVICE_TOKEN", "expected-secret")

    response = client.post(
        "/face-embeddings",
        headers={"X-Internal-Service-Token": "expected-secret"},
        files={"file": ("sample.jpg", b"fake-image", "image/jpeg")},
    )

    assert response.status_code == 200
    assert response.json()["success"] is True


def test_production_requires_internal_service_token():
    face_service_dir = Path(__file__).resolve().parents[1]
    environment = os.environ.copy()
    environment["ENVIRONMENT"] = "production"
    environment.pop("INTERNAL_SERVICE_TOKEN", None)
    environment["PYTHONPATH"] = str(face_service_dir)

    result = subprocess.run(
        [sys.executable, "-c", "import main"],
        cwd=face_service_dir,
        env=environment,
        capture_output=True,
        text=True,
        timeout=30,
    )

    assert result.returncode != 0
    assert "INTERNAL_SERVICE_TOKEN is required in production" in result.stderr
