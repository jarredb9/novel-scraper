"""Local Web Interface Backend Server.

Provides a REST API to trigger scraping, monitor progress, view/update config,
scan caching state, manage covers, and compile PDF/EPUB outputs.
"""

import os
import shutil
import logging
import asyncio
import webbrowser
from typing import Optional, List
from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks, Query
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel
import requests

from src.orchestrator import run_orchestrator
from src.cache import CachingManager
from src.tui import get_cached_chapters, calculate_gaps

logger = logging.getLogger("novel_scraper")


class ConfigUpdate(BaseModel):
    start: Optional[int] = None
    end: Optional[int] = None
    delay: Optional[float] = None
    threads: Optional[int] = None
    cover: Optional[str] = None
    output: Optional[str] = None
    format: Optional[str] = None
    url: Optional[str] = None


class CoverUrlPayload(BaseModel):
    url: str


class CompilePayload(BaseModel):
    start: Optional[int] = None
    end: Optional[int] = None
    delay: Optional[float] = None
    threads: Optional[int] = None
    cover: Optional[str] = None
    output: Optional[str] = None
    format: Optional[str] = None
    url: Optional[str] = None


def create_app(args) -> FastAPI:
    """Create the FastAPI app instance."""
    app = FastAPI(title="Novel Scraper Web Interface")

    # Store configurations in app state
    app.state.config = {
        "start": args.start if args.start is not None else 776,
        "end": args.end if args.end is not None else 1780,
        "delay": args.delay,
        "cache_dir": args.cache_dir,
        "output": args.output,
        "cover": args.cover,
        "format": args.format,
        "threads": args.threads,
        "url": args.url,
        "ad_patterns": args.ad_pattern,
        "port": args.port
    }

    @app.get("/api/config")
    def get_config():
        return app.state.config

    @app.get("/api/cache/scan")
    def scan_cache():
        cache_dir = app.state.config["cache_dir"]
        chapters = get_cached_chapters(cache_dir)
        gaps = calculate_gaps(chapters)
        return {
            "cached_chapters": chapters,
            "gaps": [[g[0], g[1]] for g in gaps]
        }

    @app.get("/api/cover")
    def get_cover():
        cache_dir = app.state.config["cache_dir"]
        cover_path = os.path.join(cache_dir, "cover.jpg")
        if not os.path.exists(cover_path):
            raise HTTPException(status_code=404, detail="Cover image not cached")
        return FileResponse(cover_path, media_type="image/jpeg")

    @app.post("/api/cover/upload")
    async def upload_cover(file: UploadFile = File(...)):
        cache_dir = app.state.config["cache_dir"]
        os.makedirs(cache_dir, exist_ok=True)
        cover_path = os.path.join(cache_dir, "cover.jpg")
        with open(cover_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        return {"success": True}

    @app.post("/api/cover/url")
    def download_cover_from_url(payload: CoverUrlPayload):
        cache_dir = app.state.config["cache_dir"]
        os.makedirs(cache_dir, exist_ok=True)
        cover_path = os.path.join(cache_dir, "cover.jpg")
        try:
            res = requests.get(payload.url, timeout=10)
            res.raise_for_status()
            with open(cover_path, "wb") as buffer:
                buffer.write(res.content)
            return {"success": True}
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to fetch cover: {str(e)}")

    @app.delete("/api/cover")
    def delete_cover():
        cache_dir = app.state.config["cache_dir"]
        cover_path = os.path.join(cache_dir, "cover.jpg")
        if os.path.exists(cover_path):
            try:
                os.remove(cover_path)
                return {"success": True}
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"Failed to delete: {str(e)}")
        raise HTTPException(status_code=404, detail="Cover not found")

    @app.post("/api/compile")
    def compile_chapters(payload: CompilePayload, background_tasks: BackgroundTasks):
        cfg = app.state.config
        
        # Merge payload values into orchestrator execution
        start_val = payload.start if payload.start is not None else cfg["start"]
        end_val = payload.end if payload.end is not None else cfg["end"]
        delay_val = payload.delay if payload.delay is not None else cfg["delay"]
        threads_val = payload.threads if payload.threads is not None else cfg["threads"]
        cover_val = payload.cover if payload.cover is not None else cfg["cover"]
        output_val = payload.output if payload.output is not None else cfg["output"]
        format_val = payload.format if payload.format is not None else cfg["format"]
        url_val = payload.url if payload.url is not None else cfg["url"]
        
        # Determine the paths if compilation finishes successfully.
        # Run orchestrator synchronously or via background tasks?
        # The test requires it to run and create the files so we can verify download.
        # We can run run_orchestrator directly here.
        try:
            run_orchestrator(
                start=start_val,
                end=end_val,
                delay=delay_val,
                cache_dir=cfg["cache_dir"],
                output=output_val,
                update=None,
                cover=cover_val,
                format=format_val,
                threads=threads_val,
                url=url_val,
                ad_patterns=cfg["ad_patterns"]
            )
            return {"success": True}
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Compilation error: {str(e)}")

    @app.get("/api/download/epub")
    def download_epub(filename: str = Query(..., description="The output epub name")):
        cache_dir = app.state.config["cache_dir"]
        # If output filename has no extension, append it
        if not filename.endswith(".epub"):
            filename += ".epub"
        file_path = os.path.join(cache_dir, filename)
        if not os.path.exists(file_path):
            # Try project root too since orchestrator might output to current directory or output option
            file_path = filename
            if not os.path.exists(file_path):
                raise HTTPException(status_code=404, detail=f"EPUB file not found: {filename}")
        return FileResponse(file_path, filename=filename, media_type="application/epub+zip")

    @app.get("/api/download/pdf")
    def download_pdf(filename: str = Query(..., description="The output pdf name")):
        cache_dir = app.state.config["cache_dir"]
        if not filename.endswith(".pdf"):
            filename += ".pdf"
        file_path = os.path.join(cache_dir, filename)
        if not os.path.exists(file_path):
            file_path = filename
            if not os.path.exists(file_path):
                raise HTTPException(status_code=404, detail=f"PDF file not found: {filename}")
        return FileResponse(file_path, filename=filename, media_type="application/pdf")

    return app


def run_server(args) -> None:
    """Run the FastAPI web server."""
    import uvicorn
    app = create_app(args)
    port = args.port if args.port else 8000
    
    # Auto-open browser
    url = f"http://127.0.0.1:{port}"
    print(f"Starting web server at {url} ...")
    
    def open_browser():
        try:
            webbrowser.open(url)
        except Exception as e:
            logger.warning(f"Could not open browser automatically: {str(e)}")
            
    loop = asyncio.get_event_loop()
    loop.call_later(1.0, open_browser)
    
    uvicorn.run(app, host="127.0.0.1", port=port)
