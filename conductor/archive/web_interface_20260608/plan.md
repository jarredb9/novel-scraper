# Implementation Plan: Local Web Interface

## Phase 1: Backend Setup & API Design [checkpoint: b016f34]
- [x] Task: Design FastAPI server structure & integrate with main CLI. [f00d700]
    - [x] Add `fastapi` and `uvicorn` to `requirements.txt`.
    - [x] Add `--web` and `--port` CLI arguments to `src/cli.py`.
    - [x] Update `main.py` to support launching the FastAPI server via `uvicorn.run()` when `--web` is provided.
    - [x] Implement automatic web browser opening on startup using the standard library `webbrowser`.
- [x] Task: Implement Core API Endpoints in FastAPI. [c31443b]
    - [x] Create a backend server module `src/web/server.py` and instantiate the FastAPI app.
    - [x] Write unit tests in `tests/test_web_server.py` for API routes: `/api/config`, `/api/cache/scan`, `/api/cover` CRUD, and `/api/compile` trigger.
    - [x] Implement routes in `src/web/server.py` to match the test requirements:
        - `/api/config`: returns current config.
        - `/api/cache/scan`: runs `CachingManager.scan_gaps()` and returns ranges.
        - `/api/cover`: supports updating (download/upload), viewing, and clearing.
        - `/api/compile`: triggers EPUB/PDF compilation.
    - [x] Run the tests and verify that they pass (Green phase).
- [x] Task: Implement WebSocket or SSE Event Streaming for Scraping/Logs. [dae8270]
    - [x] Write unit tests in `tests/test_web_server.py` for real-time progress update streaming and log routing.
    - [x] Design a custom log handler that captures log records and forwards them to a queue/broadcaster.
    - [x] Implement SSE `/api/stream/events` endpoint or WebSocket `/api/stream/ws` to stream progress updates (from orchestrator callback) and log messages to clients.
    - [x] Verify tests pass.
- [x] Task: Conductor - User Manual Verification 'Phase 1: Backend Setup & API Design' (Protocol in workflow.md) [b016f34]

## Phase 2: Frontend SPA & Styling
- [x] Task: Build Static Frontend Assets. [c069abf]
    - [x] Set up a static directory in `src/web/static` and configure FastAPI to serve it.
    - [x] Create `src/web/static/index.html` with a semantic HTML5 structure containing four main layouts: Dashboard, Cache, Compiler, and Logs.
    - [x] Create `src/web/static/index.css` defining the CSS variables (dark theme, glassmorphic accents, custom typography) and responsive layout grid.
    - [x] Create `src/web/static/index.js` containing API client logic and state management.
- [x] Task: Implement UI Components and Real-Time Visuals. [4de7bed]
    - [x] Implement log viewer panel with autoscroll, filtering (Info/Warn/Error), and dynamic styling.
    - [x] Implement scraping control panel and progress bar with real-time ETA calculation.
    - [x] Implement cache grid layout and gap detection viewer.
    - [x] Implement compilation trigger and download links for generated PDF/EPUB files.
    - [x] Add premium visual touches: hover transitions, glassmorphism cards, micro-animations on buttons.
- [x] Task: Conductor - User Manual Verification 'Phase 2: Frontend SPA & Styling' (Protocol in workflow.md)

## Phase 3: Integration, E2E Testing & Polish
- [x] Task: E2E Integration and Bug Fixing. [3cb5bd9]
    - [x] Test running the full scraper via the Web UI and verify that progress, cached hits, and downloads match CLI outputs.
    - [x] Test cover art updates from the Web UI and confirm cached files are updated.
    - [x] Verify EPUB/PDF file generation and download from the browser.
- [x] Task: Quality Gates and Final Review. [f192dfb, 466ab42]
    - [x] Run all unit tests and ensure overall coverage remains >80%.
    - [x] Perform linting and formatting checks.
    - [x] Document CLI web options in the main `README.md`.
- [x] Task: Conductor - User Manual Verification 'Phase 3: Integration, E2E Testing & Polish' (Protocol in workflow.md) [3cb5bd9]

## Phase: Review Fixes
- [x] Task: Apply review suggestions [7135019]
- [x] Task: Apply review suggestions [82aa7a8]

