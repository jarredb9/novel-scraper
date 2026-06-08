# Specification: Local Web Interface

## Overview
This feature introduces a local, user-friendly Web Interface for the Novel Scraper application. It will run a local web server via a new CLI argument `--web` in `main.py`, providing a modern Single Page Application (SPA) dashboard in the browser. The frontend will be styled using premium Vanilla CSS (with rich aesthetics, dark mode, smooth transitions, and responsive layouts) and Vanilla JavaScript. The backend will be powered by FastAPI to interface directly with the existing scraping, caching, parsing, and compiling pipeline.

## Functional Requirements
1. **CLI Integration**:
   - Add a `--web` option (and shorthand `-w`) to `main.py` which runs a local FastAPI web server.
   - Configure a default port (e.g., `8000`) and support a `--port` argument to customize it.
   - Automatically open the user's default web browser to the server's URL upon startup.

2. **FastAPI Backend Server**:
   - Serve static frontend files (HTML, CSS, JS) from a static assets directory.
   - Expose REST API endpoints to:
     - Get current configuration (default ranges, delay, threads, cover image, etc.).
     - Trigger/stop a scrape session.
     - Scan cache and get gaps/hits.
     - Update, clear, or open the cover image.
     - Trigger compilation (EPUB, PDF, or both).
     - Download compiled EPUB and PDF files directly from the UI.
   - Expose a WebSocket or Server-Sent Events (SSE) endpoint to stream live logs and real-time scraping progress (current/total chapters, hits, successes, ETA).

3. **Frontend SPA (Single Page Application)**:
   - Built with semantic HTML5, Vanilla JavaScript, and Vanilla CSS.
   - **Rich Aesthetics**: Responsive grid layout, elegant dark mode theme (slate/violet/indigo accents), custom typography (Inter), glassmorphic card designs, smooth micro-animations on interactive elements, and clear progress/ETA visualization.
   - **Interactive Scraping Dashboard**:
     - Input fields/sliders for start/end chapters, delay, threads, and source URL.
     - Live progress bar showing active progress, percentage, cache hits, downloaded count, and real-time ETA.
     - Start/Pause/Stop control buttons.
   - **Cache Browser & Gap Scanner**:
     - Visual summary of cached chapters (e.g., blocks representing chapter ranges).
     - Gap detection list (showing which chapters are missing in the cache).
     - Cover Art section showing the current cover thumbnail, with options to download/update from a URL, upload/select a path, view in browser, or clear.
   - **Compilation Panel**:
     - Select target format (`epub`, `pdf`, `both`).
     - Configure cover image options.
     - Start compilation and display a compilation progress indicator.
     - Once compiled, provide direct download links/buttons.
   - **Real-time Log Viewer**:
     - A scrollable terminal-style panel streaming logs from the backend.
     - Toggle autoscroll and filter logs (Info, Warning, Error).

## Non-Functional Requirements
- **Performance**: Async API endpoints to prevent blocking the web server during scraping and compiling.
- **Portability**: Work seamlessly on Windows (user's OS) using standard library and common Python packages (FastAPI, Uvicorn).
- **Usability**: Responsive layout, intuitive navigation, error/success notifications.

## Acceptance Criteria
- Running `python main.py --web` starts the server and opens the browser.
- Real-time progress bar accurately reflects scraping status and ETA, separating cache hits from active downloads.
- Scraping, cache scanning, and compilation work identically to the CLI/TUI modes.
- Scraping logs are successfully piped to the frontend log viewer in real-time.
- The web interface visual design matches modern, high-end web app aesthetics.
- Automated tests cover backend endpoints and logic with >80% coverage.

## Out of Scope
- Hosting the server online or multi-user authentication.
- Scraping sites other than freewebnovel.com.
