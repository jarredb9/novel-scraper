import os
import shutil
import pytest
from fastapi.testclient import TestClient
from src.cli import parse_args

# Create the test file for web server tests.
# This test suite tests the FastAPI endpoints.

@pytest.fixture
def test_args():
    return parse_args(["--cache-dir", "./test_web_cache", "--port", "8000"])

@pytest.fixture
def client(test_args):
    # We will import the app from src.web.server inside the fixture or globally.
    from src.web.server import create_app
    app = create_app(test_args)
    # Ensure test cache dir is clean
    if os.path.exists("./test_web_cache"):
        shutil.rmtree("./test_web_cache")
    os.makedirs("./test_web_cache", exist_ok=True)
    
    yield TestClient(app)
    
    if os.path.exists("./test_web_cache"):
        shutil.rmtree("./test_web_cache")

def test_api_config(client):
    response = client.get("/api/config")
    assert response.status_code == 200
    data = response.json()
    assert "start" in data
    assert "end" in data
    assert "delay" in data
    assert "cache_dir" in data
    assert data["cache_dir"] == "./test_web_cache"

def test_api_cache_scan_empty(client):
    response = client.get("/api/cache/scan")
    assert response.status_code == 200
    data = response.json()
    assert data["cached_chapters"] == []
    assert data["gaps"] == []

def test_api_cache_scan_with_chapters(client):
    # Create mock chapters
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

def test_api_cover_get_missing(client):
    response = client.get("/api/cover")
    assert response.status_code == 404

def test_api_cover_upload_and_delete(client):
    # Upload cover
    # We send form-data or files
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
    # Monkeypatch requests.get to return a dummy image
    class DummyResponse:
        content = b"downloaded_image_data"
        def raise_for_status(self):
            pass
    monkeypatch.setattr("requests.get", lambda *args, **kwargs: DummyResponse())
    
    response = client.post("/api/cover/url", json={"url": "https://example.com/novel_cover.jpg"})
    assert response.status_code == 200
    assert response.json()["success"] is True
    
    response = client.get("/api/cover")
    assert response.status_code == 200
    assert response.content == b"downloaded_image_data"

def test_api_compile_trigger(client, monkeypatch):
    # Mock compilation function in the orchestrator/compilers
    compiled_formats = []
    def mock_run_orchestrator(**kwargs):
        compiled_formats.append(kwargs.get("format"))
        # Create output files
        out = kwargs.get("output", "novel")
        fmt = kwargs.get("format", "both")
        os.makedirs("./test_web_cache", exist_ok=True)
        if fmt in ("epub", "both"):
            with open(f"./test_web_cache/{out}.epub", "w") as f:
                f.write("epub data")
        if fmt in ("pdf", "both"):
            with open(f"./test_web_cache/{out}.pdf", "w") as f:
                f.write("pdf data")
                
    monkeypatch.setattr("src.web.server.run_orchestrator", mock_run_orchestrator)
    
    # Test triggering compilation
    payload = {
        "start": 800,
        "end": 802,
        "format": "both",
        "output": "test_novel"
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
    # Test real-time logs and status events SSE route
    # We can request /api/stream/events and read some bytes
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


