"""CORS: tarayıcının Retry-After başlığını okuyabilmesi için expose_headers."""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from fastapi.testclient import TestClient

from app.main import app


def test_retry_after_is_exposed_to_browser():
    origin = os.getenv("FRONTEND_URL", "http://localhost:5173")
    client = TestClient(app)

    response = client.get("/health", headers={"Origin": origin})

    exposed = response.headers.get("access-control-expose-headers", "")
    assert "Retry-After" in exposed