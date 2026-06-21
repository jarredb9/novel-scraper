"""Unit tests for the FastAPI web server backend endpoints."""

import os
import shutil
import pytest
from fastapi.testclient import TestClient
from src.cli import parse_args


@pytest.fixture
def test_args():
    """Create test arguments for configuring the server."""
    return parse_args(["--cache-dir", "./test_web_cache", "--port", "8000"])


@pytest.fixture
def client(test_args):
    """Create a FastAPI TestClient fixture with clean test cache directory."""
    from src.web.server import create_app

    # Ensure test cache dir is clean
    if os.path.exists("./test_web_cache"):
        shutil.rmtree("./test_web_cache")
    os.makedirs("./test_web_cache", exist_ok=True)

    yield TestClient(create_app(test_args))

    if os.path.exists("./test_web_cache"):
        shutil.rmtree("./test_web_cache")


def test_api_config(client):
    """Test retrieving server config."""
    response = client.get("/api/config")
    assert response.status_code == 200
    data = response.json()
    assert "start" in data
    assert "end" in data
    assert "delay" in data
    assert "cache_dir" in data
    assert data["cache_dir"] == "./test_web_cache"


def test_api_cache_scan_empty(client):
    """Test scanning cache when empty."""
    response = client.get("/api/cache/scan")
    assert response.status_code == 200
    data = response.json()
    assert data["cached_chapters"] == []
    assert data["gaps"] == []


def test_api_cache_scan_with_chapters(client):
    """Test scanning cache when chapters exist."""
    os.makedirs("./test_web_cache", exist_ok=True)
    with open("./test_web_cache/chapter_800.html", "w", encoding="utf-8") as f:
        f.write("Chapter 800")
    with open("./test_web_cache/chapter_802.html", "w", encoding="utf-8") as f:
        f.write("Chapter 802")

    response = client.get("/api/cache/scan")
    assert response.status_code == 200
    data = response.json()
    assert data["cached_chapters"] == [800, 802]
    assert data["gaps"] == [[801, 801]]


def test_api_cache_clear(client):
    """Test clearing the cache directory."""
    os.makedirs("./test_web_cache", exist_ok=True)
    with open(
        "./test_web_cache/chapter_800.html", "w", encoding="utf-8"
    ) as f:
        f.write("Chapter 800")
    with open(
        "./test_web_cache/chapter_801.html", "w", encoding="utf-8"
    ) as f:
        f.write("Chapter 801")
    with open("./test_web_cache/cover.jpg", "w", encoding="utf-8") as f:
        f.write("Keep this cover")

    # Verify chapters are seen before clear
    response = client.get("/api/cache/scan")
    assert response.status_code == 200
    assert len(response.json()["cached_chapters"]) == 2

    # Clear cache
    response = client.delete("/api/cache/clear")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["deleted_count"] == 2

    # Verify cache is empty now but cover remains
    response = client.get("/api/cache/scan")
    assert response.status_code == 200
    assert response.json()["cached_chapters"] == []
    assert os.path.exists("./test_web_cache/cover.jpg")


def test_api_cover_get_missing(client):
    """Test get cover returns 404 if missing."""
    response = client.get("/api/cover")
    assert response.status_code == 404


def test_api_cover_upload_and_delete(client):
    """Test uploading and deleting cover image."""
    # Upload cover
    files = {"file": ("cover.jpg", b"fake_image_data", "image/jpeg")}
    response = client.post("/api/cover/upload", files=files)
    assert response.status_code == 200
    assert response.json()["success"] is True

    # Get cover
    response = client.get("/api/cover")
    assert response.status_code == 200
    assert response.content == b"fake_image_data"

    # Delete cover
    response = client.delete("/api/cover")
    assert response.status_code == 200
    assert response.json()["success"] is True

    # Get cover again
    response = client.get("/api/cover")
    assert response.status_code == 404


def test_api_cover_update_url(client, monkeypatch):
    """Test updating cover via URL download."""
    class DummyResponse:
        content = b"downloaded_image_data"

        def raise_for_status(self):
            pass

    monkeypatch.setattr(
        "requests.get", lambda *args, **kwargs: DummyResponse()
    )

    response = client.post(
        "/api/cover/url", json={"url": "https://example.com/cover.jpg"}
    )
    assert response.status_code == 200
    assert response.json()["success"] is True

    response = client.get("/api/cover")
    assert response.status_code == 200
    assert response.content == b"downloaded_image_data"


def test_api_compile_trigger(client, monkeypatch):
    """Test compilation trigger and output downloads."""
    compiled_formats = []

    def mock_run_orchestrator(**kwargs):
        compiled_formats.append(kwargs.get("format"))
        out = kwargs.get("output", "novel")
        fmt = kwargs.get("format", "both")
        os.makedirs("./test_web_cache", exist_ok=True)
        if fmt in ("epub", "both"):
            with open(f"./test_web_cache/{out}.epub", "w") as f:
                f.write("epub data")
        if fmt in ("pdf", "both"):
            with open(f"./test_web_cache/{out}.pdf", "w") as f:
                f.write("pdf data")

    monkeypatch.setattr(
        "src.web.server.run_orchestrator", mock_run_orchestrator
    )

    payload = {
        "start": 800,
        "end": 802,
        "format": "both",
        "output": "test_novel",
    }
    response = client.post("/api/compile", json=payload)
    assert response.status_code == 200
    assert response.json()["success"] is True
    assert "both" in compiled_formats

    # Try downloading the compiled files
    response = client.get("/api/download/epub?filename=test_novel.epub")
    assert response.status_code == 200
    assert response.content == b"epub data"

    response = client.get("/api/download/pdf?filename=test_novel.pdf")
    assert response.status_code == 200
    assert response.content == b"pdf data"


def test_api_stream_events(client):
    """Test real-time status and logs SSE streaming."""
    with client.stream("GET", "/api/stream/events?test=true") as response:
        assert response.status_code == 200
        lines = []
        for line in response.iter_lines():
            if line:
                lines.append(line)
            if len(lines) >= 1:
                break
        assert len(lines) > 0
        assert "data:" in lines[0]


def test_api_download_path_traversal(client):
    """Verify that path traversal is blocked on downloads."""
    response = client.get("/api/download/epub?filename=../../nonexistent")
    assert response.status_code == 404

    response = client.get("/api/download/pdf?filename=../../nonexistent")
    assert response.status_code == 404


def test_static_assets_serving(client):
    """Test that static assets index.html, index.css, and index.js are served."""
    # Test root path redirects/serves index.html
    response = client.get("/")
    assert response.status_code == 200
    assert b"<!DOCTYPE html>" in response.content

    # Test index.css
    response = client.get("/index.css")
    assert response.status_code == 200

    # Test index.js
    response = client.get("/index.js")
    assert response.status_code == 200


def test_ui_components_present(client):
    """Test that all required UI elements are present in the served index.html."""
    response = client.get("/")
    assert response.status_code == 200
    html_content = response.content.decode("utf-8")

    required_ids = [
        "btn-start",
        "btn-stop",
        "btn-scan-cache",
        "btn-compile",
        "logs-terminal",
        "gaps-list",
        "cache-ranges-map",
        "progress-bar-fill",
        "btn-input-start-auto",
        "btn-input-end-auto",
        "btn-compile-start-auto",
        "btn-compile-end-auto",
        "quick-links-container"
    ]
    for element_id in required_ids:
        assert f'id="{element_id}"' in html_content


def test_api_compile_scope_presets(client, monkeypatch):
    """Test that compile endpoint resolves scope presets to cache bounds correctly."""
    resolved_ranges = []

    def mock_run_orchestrator(**kwargs):
        resolved_ranges.append((kwargs.get("start"), kwargs.get("end")))

    monkeypatch.setattr(
        "src.web.server.run_orchestrator", mock_run_orchestrator
    )

    # Populate cache directory with dummy chapters
    os.makedirs("./test_web_cache", exist_ok=True)
    with open("./test_web_cache/chapter_800.html", "w", encoding="utf-8") as f:
        f.write("Ch 800")
    with open("./test_web_cache/chapter_805.html", "w", encoding="utf-8") as f:
        f.write("Ch 805")

    # 1. Entire scope
    response = client.post("/api/compile", json={"scope": "entire", "format": "epub"})
    assert response.status_code == 200
    assert resolved_ranges[-1] == (800, 805)

    # 2. Beginning to X scope
    response = client.post("/api/compile", json={"scope": "beg_to_x", "end": 803, "format": "epub"})
    assert response.status_code == 200
    assert resolved_ranges[-1] == (800, 803)

    # 3. X to End scope
    response = client.post("/api/compile", json={"scope": "x_to_end", "start": 802, "format": "epub"})
    assert response.status_code == 200
    assert resolved_ranges[-1] == (802, 805)


def test_api_scrape_stop_endpoint(client):
    """Test calling the stop scraping endpoint."""
    # 1. Calling when no scraping is in progress returns 400
    response = client.post("/api/scrape/stop")
    assert response.status_code == 400
    assert "No scraping process in progress" in response.json()["detail"]

    # 2. Simulate scraping in progress and stop
    client.app.state.scrape_in_progress = True
    client.app.state.scrape_cancelled = False

    response = client.post("/api/scrape/stop")
    assert response.status_code == 200
    assert response.json()["success"] is True
    assert client.app.state.scrape_cancelled is True


def test_api_sanitizer_patterns_endpoints(client):
    """Test retrieving and updating custom ad/branding filter patterns."""
    # 1. Retrieve initial patterns
    response = client.get("/api/sanitizer/patterns")
    assert response.status_code == 200
    data = response.json()
    assert "default_boilerplate" in data
    assert "default_branding" in data
    assert "custom" in data
    assert len(data["default_boilerplate"]) > 0
    assert len(data["default_branding"]) > 0
    assert data["custom"] == []

    # 2. Update custom patterns
    payload = {"patterns": ["test_ad_pattern", "another_brand_regex"]}
    response = client.post("/api/sanitizer/patterns", json=payload)
    assert response.status_code == 200
    assert response.json()["success"] is True
    assert response.json()["custom"] == [
        "test_ad_pattern",
        "another_brand_regex",
    ]

    # 3. Retrieve updated patterns and verify custom matches what was posted
    response = client.get("/api/sanitizer/patterns")
    assert response.status_code == 200
    data = response.json()
    assert data["custom"] == ["test_ad_pattern", "another_brand_regex"]




