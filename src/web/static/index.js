// Global State
let config = {};
let eventSource = null;
let customPatterns = [];
let currentScrapeSession = {
    total: 0,
    downloaded: 0,
    hits: 0,
    initialHits: 0,
    startTime: null
};

// DOM Elements
const DOM = {
    // Navigation
    navItems: document.querySelectorAll('.nav-item'),
    views: document.querySelectorAll('.app-view'),
    pageTitle: document.getElementById('page-title'),
    engineStatus: document.getElementById('engine-status'),
    
    // Config Form Inputs
    inputUrl: document.getElementById('input-url'),
    inputStartAuto: document.getElementById('btn-input-start-auto'),
    inputEndAuto: document.getElementById('btn-input-end-auto'),
    inputStart: document.getElementById('input-start'),
    inputEnd: document.getElementById('input-end'),
    inputDelay: document.getElementById('input-delay'),
    inputThreads: document.getElementById('input-threads'),
    
    // Buttons
    btnStart: document.getElementById('btn-start'),
    btnStop: document.getElementById('btn-stop'),
    btnScanCache: document.getElementById('btn-scan-cache'),
    btnClearCache: document.getElementById('btn-clear-cache'),
    btnCoverUrl: document.getElementById('btn-cover-url'),
    btnCoverView: document.getElementById('btn-cover-view'),
    btnCoverClear: document.getElementById('btn-cover-clear'),
    btnCompile: document.getElementById('btn-compile'),
    btnClearLogs: document.getElementById('btn-clear-logs'),
    
    // Scrape Stats
    progressBarFill: document.getElementById('progress-bar-fill'),
    progressPercent: document.getElementById('progress-percent'),
    statHits: document.getElementById('stat-hits'),
    statDownloaded: document.getElementById('stat-downloaded'),
    statCurrent: document.getElementById('stat-current'),
    statTotal: document.getElementById('stat-total'),
    statEta: document.getElementById('stat-eta'),
    scrapeMessage: document.getElementById('scrape-message'),
    
    // Cache
    cacheCount: document.getElementById('cache-count'),
    cacheRangesMap: document.getElementById('cache-ranges-map'),
    gapsList: document.getElementById('gaps-list'),
    
    // Cover
    coverPreview: document.getElementById('cover-preview'),
    coverUrlInput: document.getElementById('cover-url-input'),
    coverFileInput: document.getElementById('cover-file-input'),
    
    // Compiler
    compileStartAuto: document.getElementById('btn-compile-start-auto'),
    compileEndAuto: document.getElementById('btn-compile-end-auto'),
    compileStart: document.getElementById('compile-start'),
    compileEnd: document.getElementById('compile-end'),
    compileOutput: document.getElementById('compile-output'),
    compileFormat: document.getElementById('compile-format'),
    compilerStatusBox: document.getElementById('compiler-status-box'),
    compilerStatusText: document.getElementById('compiler-status-text'),
    downloadLinksCard: document.getElementById('download-links-card'),
    downloadEpubLink: document.getElementById('download-epub-link'),
    downloadPdfLink: document.getElementById('download-pdf-link'),
    inputCustomPattern: document.getElementById('input-custom-pattern'),
    btnAddPattern: document.getElementById('btn-add-pattern'),
    customPatternsList: document.getElementById('custom-patterns-list'),
    builtinBoilerplateList: document.getElementById('builtin-boilerplate-list'),
    builtinBrandingList: document.getElementById('builtin-branding-list'),
    builtinCount: document.getElementById('builtin-count'),
    
    // Logs
    logsTerminal: document.getElementById('logs-terminal'),
    toggleAutoscroll: document.getElementById('toggle-autoscroll'),
    logFilters: document.querySelectorAll('.filter-group button'),
    
    // Toasts
    toastContainer: document.getElementById('toast-container')
};

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    setupNavigation();
    loadConfig();
    setupEventStream();
    setupEventListeners();
    scanCache();
    checkCoverExists();
    renderQuickLinks();
    loadSanitizerPatterns();
});

// 1. Navigation Panel Controller
function setupNavigation() {
    DOM.navItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetView = item.getAttribute('data-target');
            
            // Update active nav button
            DOM.navItems.forEach(btn => btn.classList.remove('active'));
            item.classList.add('active');
            
            // Switch active view
            DOM.views.forEach(view => view.classList.remove('active'));
            document.getElementById(`view-${targetView}`).classList.add('active');
            
            // Update header title
            DOM.pageTitle.textContent = item.querySelector('span').textContent;
        });
    });
}

// 2. Load API Config
async function loadConfig() {
    try {
        const response = await fetch('/api/config');
        if (!response.ok) throw new Error('Failed to load server configuration');
        
        config = await response.json();
        
        // Populate inputs
        DOM.inputUrl.value = config.url || '';
        
        // Initialize dataset values for boundary fields
        DOM.inputStart.dataset.lastVal = config.start || 1;
        DOM.inputEnd.dataset.lastVal = config.end || 100;
        
        if (!DOM.inputStartAuto.classList.contains('active')) {
            DOM.inputStart.value = config.start || 1;
        }
        if (!DOM.inputEndAuto.classList.contains('active')) {
            DOM.inputEnd.value = config.end || 100;
        }
        
        DOM.inputDelay.value = config.delay || 1.0;
        DOM.inputThreads.value = config.threads || 4;
        
        // Compiler defaults
        DOM.compileStart.dataset.lastVal = config.start || 1;
        DOM.compileEnd.dataset.lastVal = config.end || 100;
        
        if (!DOM.compileStartAuto.classList.contains('active')) {
            DOM.compileStart.value = config.start || 1;
        }
        if (!DOM.compileEndAuto.classList.contains('active')) {
            DOM.compileEnd.value = config.end || 100;
        }
        DOM.compileOutput.value = config.output || 'novel';
        if (config.format) {
            DOM.compileFormat.value = config.format;
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// 3. Event Streaming (SSE)
function setupEventStream() {
    if (eventSource) {
        eventSource.close();
    }
    
    eventSource = new EventSource('/api/stream/events');
    
    eventSource.onmessage = (event) => {
        if (!event.data || event.data.trim() === ': heartbeat') return;
        
        try {
            const data = JSON.parse(event.data);
            
            if (data.type === 'log') {
                appendLog(data.message);
            } else if (data.type === 'status') {
                handleStatusUpdate(data);
            }
        } catch (e) {
            console.error('Error parsing SSE event:', e);
        }
    };
    
    eventSource.onerror = () => {
        console.warn('SSE connection lost. Reconnecting...');
        document.querySelector('.sidebar-footer .status-indicator').className = 'status-indicator disconnected';
        document.querySelector('.sidebar-footer .status-text').textContent = 'Disconnected';
    };
    
    eventSource.onopen = () => {
        document.querySelector('.sidebar-footer .status-indicator').className = 'status-indicator connected';
        document.querySelector('.sidebar-footer .status-text').textContent = 'Connected';
    };
}

// Handle real-time scraper progress updates
function handleStatusUpdate(data) {
    const { event, chapter, message } = data;
    
    if (event === 'total') {
        currentScrapeSession.total = chapter;
        currentScrapeSession.downloaded = 0;
        currentScrapeSession.hits = 0;
        currentScrapeSession.initialHits = 0;
        currentScrapeSession.startTime = Date.now();
        
        DOM.btnStart.disabled = true;
        DOM.btnStop.disabled = false;
        setEngineStatus('scraping');
        
        DOM.progressBarFill.style.width = '0%';
        DOM.progressPercent.textContent = '0';
        DOM.statHits.textContent = '0';
        DOM.statDownloaded.textContent = '0';
        DOM.statCurrent.textContent = '-';
        DOM.statTotal.textContent = `0 / ${chapter}`;
        DOM.statEta.textContent = 'Calculating...';
        DOM.scrapeMessage.textContent = 'Initializing scraping pipeline...';
    } 
    else if (event === 'initial_hits') {
        currentScrapeSession.initialHits = chapter;
        DOM.statHits.textContent = '0';
        updateProgress();
    } 
    else if (event === 'success') {
        currentScrapeSession.downloaded++;
        DOM.statDownloaded.textContent = currentScrapeSession.downloaded;
        DOM.statCurrent.textContent = chapter;
        DOM.scrapeMessage.textContent = `Successfully downloaded Chapter ${chapter}: ${message}`;
        updateProgress();
    } 
    else if (event === 'hit') {
        currentScrapeSession.hits++;
        DOM.statHits.textContent = currentScrapeSession.hits;
        DOM.statCurrent.textContent = chapter;
        DOM.scrapeMessage.textContent = `Cache hit for Chapter ${chapter}`;
        updateProgress();
    } 
    else if (event === 'error') {
        DOM.scrapeMessage.textContent = `Error at Chapter ${chapter}: ${message}`;
        showToast(`Chapter ${chapter} error: ${message}`, 'error');
    }
    else if (event === 'complete') {
        DOM.btnStart.disabled = false;
        DOM.btnStop.disabled = true;
        DOM.btnStop.querySelector('span').textContent = 'Stop';
        setEngineStatus('idle');
        DOM.scrapeMessage.textContent = 'Scrape job completed successfully!';
        DOM.statEta.textContent = 'Done';
        showToast('Scraping completed!', 'success');
        scanCache(); // Refresh Cache tab automatically
    }
    else if (event === 'stopped') {
        DOM.btnStart.disabled = false;
        DOM.btnStop.disabled = true;
        DOM.btnStop.querySelector('span').textContent = 'Stop';
        setEngineStatus('idle');
        DOM.scrapeMessage.textContent = 'Scraping process stopped by user.';
        DOM.statEta.textContent = 'Stopped';
        showToast('Scraping stopped.', 'info');
        scanCache();
    }
}

function updateProgress() {
    const total = currentScrapeSession.total;
    if (total <= 0) return;
    
    const processed = currentScrapeSession.downloaded + currentScrapeSession.hits;
    const percent = Math.min(Math.round((processed / total) * 100), 100);
    
    DOM.progressBarFill.style.width = `${percent}%`;
    DOM.progressPercent.textContent = percent;
    DOM.statTotal.textContent = `${processed} / ${total}`;
    
    // Calculate ETA (only for actual network downloads since hits are immediate)
    const activeDownloads = currentScrapeSession.downloaded;
    if (activeDownloads > 0 && currentScrapeSession.startTime) {
        const elapsedSeconds = (Date.now() - currentScrapeSession.startTime) / 1000;
        const avgSecondsPerDownload = elapsedSeconds / activeDownloads;
        
        const remainingDownloads = total - currentScrapeSession.initialHits - activeDownloads;
        if (remainingDownloads <= 0) {
            DOM.statEta.textContent = 'Done';
        } else {
            const etaSeconds = Math.round(remainingDownloads * avgSecondsPerDownload);
            DOM.statEta.textContent = formatDuration(etaSeconds);
        }
    } else if (processed === total) {
        DOM.statEta.textContent = 'Done';
    } else {
        DOM.statEta.textContent = 'Calculating...';
    }
}

function formatDuration(seconds) {
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
}

// 4. Log Management
let currentFilter = 'all';

function appendLog(message) {
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    
    // Style by severity levels
    let lowerMsg = message.toLowerCase();
    if (lowerMsg.includes(' - error - ') || lowerMsg.includes('error:')) {
        entry.classList.add('error');
    } else if (lowerMsg.includes(' - warning - ') || lowerMsg.includes('warning:')) {
        entry.classList.add('warn');
    } else if (lowerMsg.includes(' - info - ') || lowerMsg.includes('info:')) {
        entry.classList.add('info');
    } else {
        entry.classList.add('system');
    }
    
    entry.textContent = message;
    DOM.logsTerminal.appendChild(entry);
    
    // Apply filter state immediately to new entry
    filterEntry(entry);
    
    if (DOM.toggleAutoscroll.checked) {
        DOM.logsTerminal.scrollTop = DOM.logsTerminal.scrollHeight;
    }
}

function filterEntry(entry) {
    if (currentFilter === 'all') {
        entry.style.display = 'block';
    } else {
        const hasClass = entry.classList.contains(currentFilter);
        entry.style.display = hasClass ? 'block' : 'none';
    }
}

function applyLogFilter(filterValue) {
    currentFilter = filterValue;
    
    // Update active tab styling
    DOM.logFilters.forEach(btn => {
        if (btn.getAttribute('data-filter') === filterValue) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    // Re-filter all terminal records
    const entries = DOM.logsTerminal.querySelectorAll('.log-entry');
    entries.forEach(entry => filterEntry(entry));
}

// 5. Cache Scan & Visualization
async function scanCache() {
    try {
        const response = await fetch('/api/cache/scan');
        if (!response.ok) throw new Error('Failed to scan chapter cache');
        
        const data = await response.json();
        const cached = data.cached_chapters || [];
        const gaps = data.gaps || [];
        
        DOM.cacheCount.textContent = cached.length;
        
        // Render cache block map
        DOM.cacheRangesMap.innerHTML = '';
        if (cached.length === 0) {
            DOM.cacheRangesMap.innerHTML = '<p class="placeholder-text">Cache is empty.</p>';
        } else {
            // Group chapters into visual block clusters (e.g. ranges of 20)
            const minChapter = Math.min(...cached);
            const maxChapter = Math.max(...cached);
            
            // To prevent browser lag if range is huge, render blocks representing actual files
            cached.forEach(ch => {
                const block = document.createElement('span');
                block.className = 'cache-block cached';
                block.textContent = ch;
                DOM.cacheRangesMap.appendChild(block);
            });
        }
        
        // Render gaps
        DOM.gapsList.innerHTML = '';
        if (gaps.length === 0) {
            DOM.gapsList.innerHTML = '<li class="placeholder-text">All clear! No missing chapter gaps detected.</li>';
        } else {
            gaps.forEach(gap => {
                const li = document.createElement('li');
                li.className = 'gap-item';
                
                const start = gap[0];
                const end = gap[1];
                const count = (end - start) + 1;
                
                li.innerHTML = `
                    <span>Missing Chapters <span class="gap-range">${start}${start === end ? '' : ` - ${end}`}</span></span>
                    <span class="gap-missing-count">${count} chapter${count > 1 ? 's' : ''}</span>
                `;
                DOM.gapsList.appendChild(li);
            });
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// 6. Cover Management
async function checkCoverExists() {
    try {
        const res = await fetch('/api/cover');
        if (res.status === 200) {
            // Force reload URL with timestamp cache buster
            DOM.coverPreview.innerHTML = `<img src="/api/cover?t=${Date.now()}" alt="Cover Image">`;
            DOM.btnCoverView.disabled = false;
            DOM.btnCoverClear.disabled = false;
        } else {
            setCoverPlaceholder();
        }
    } catch {
        setCoverPlaceholder();
    }
}

function setCoverPlaceholder() {
    DOM.coverPreview.innerHTML = '<span class="cover-placeholder">No Cover Art Loaded</span>';
    DOM.btnCoverView.disabled = true;
    DOM.btnCoverClear.disabled = true;
}

// 7. Event Listeners
function setupEventListeners() {
    // Start Scrape
    DOM.btnStart.addEventListener('click', async () => {
        const startAuto = DOM.inputStartAuto.classList.contains('active');
        const endAuto = DOM.inputEndAuto.classList.contains('active');
        let scope = "custom";
        if (startAuto && endAuto) scope = "entire";
        else if (startAuto) scope = "beg_to_x";
        else if (endAuto) scope = "x_to_end";
        
        const startVal = DOM.inputStart.value.trim();
        const endVal = DOM.inputEnd.value.trim();
        
        const payload = {
            scope: scope,
            url: DOM.inputUrl.value.trim() || null,
            start: startAuto ? null : parseInt(startVal),
            end: endAuto ? null : parseInt(endVal),
            delay: parseFloat(DOM.inputDelay.value) || null,
            threads: parseInt(DOM.inputThreads.value) || null,
            format: 'both',
            output: DOM.compileOutput.value || 'novel'
        };
        
        try {
            // Reset UI progress counters
            DOM.progressBarFill.style.width = '0%';
            DOM.progressPercent.textContent = '0';
            DOM.statEta.textContent = 'Calculating...';
            
            const response = await fetch('/api/scrape/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            const resData = await response.json();
            if (!response.ok) throw new Error(resData.detail || 'Failed to start scraping');
            
            showToast('Scraping process initiated!', 'success');
            
            // Save successful URL to recent novels list
            if (payload.url) {
                addUrlToRecents(payload.url);
            }
            
            setEngineStatus('scraping');
            DOM.btnStart.disabled = true;
            DOM.btnStop.disabled = false;
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // Stop Scrape
    DOM.btnStop.addEventListener('click', async () => {
        try {
            DOM.btnStop.disabled = true;
            DOM.btnStop.querySelector('span').textContent = 'Stopping...';
            
            const response = await fetch('/api/scrape/stop', { method: 'POST' });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || 'Failed to stop scraping');
            
            showToast('Stopping scraping process...', 'info');
        } catch (err) {
            showToast(err.message, 'error');
            DOM.btnStop.disabled = false;
            DOM.btnStop.querySelector('span').textContent = 'Stop';
        }
    });

    // Scan Cache Trigger
    DOM.btnScanCache.addEventListener('click', () => {
        scanCache();
        showToast('Cache scanning complete.', 'success');
    });

    // Clear Cache Trigger
    DOM.btnClearCache.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to delete all cached chapters? This action cannot be undone.')) return;
        
        try {
            const res = await fetch('/api/cache/clear', { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || 'Failed to clear cache');
            
            showToast(`Cache cleared successfully. Deleted ${data.deleted_count || 0} chapter files.`, 'success');
            scanCache();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // Cover Fetch via URL
    DOM.btnCoverUrl.addEventListener('click', async () => {
        const url = DOM.coverUrlInput.value.trim();
        if (!url) {
            showToast('Please enter a cover image URL', 'error');
            return;
        }
        
        DOM.btnCoverUrl.disabled = true;
        DOM.btnCoverUrl.textContent = 'Fetching...';
        
        try {
            const res = await fetch('/api/cover/url', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || 'Failed to download cover art');
            
            showToast('Cover image updated successfully!', 'success');
            DOM.coverUrlInput.value = '';
            checkCoverExists();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            DOM.btnCoverUrl.disabled = false;
            DOM.btnCoverUrl.textContent = 'Fetch';
        }
    });

    // Cover File Upload
    DOM.coverFileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        const formData = new FormData();
        formData.append('file', file);
        
        try {
            const res = await fetch('/api/cover/upload', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || 'Failed to upload cover art');
            
            showToast('Cover image uploaded successfully!', 'success');
            checkCoverExists();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            DOM.coverFileInput.value = ''; // Reset input
        }
    });

    // Cover Clear
    DOM.btnCoverClear.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to clear the cover image?')) return;
        
        try {
            const res = await fetch('/api/cover', { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || 'Failed to clear cover art');
            
            showToast('Cover image cleared.', 'success');
            setCoverPlaceholder();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // View Cover Original
    DOM.btnCoverView.addEventListener('click', () => {
        window.open('/api/cover', '_blank');
    });

    // Compile E-book
    DOM.btnCompile.addEventListener('click', async () => {
        const startAuto = DOM.compileStartAuto.classList.contains('active');
        const endAuto = DOM.compileEndAuto.classList.contains('active');
        let scope = "custom";
        if (startAuto && endAuto) scope = "entire";
        else if (startAuto) scope = "beg_to_x";
        else if (endAuto) scope = "x_to_end";
        
        const startVal = DOM.compileStart.value.trim();
        const endVal = DOM.compileEnd.value.trim();
        const payload = {
            scope: scope,
            start: startAuto ? null : parseInt(startVal),
            end: endAuto ? null : parseInt(endVal),
            output: DOM.compileOutput.value.trim() || 'compiled_novel',
            format: DOM.compileFormat.value
        };
        
        DOM.btnCompile.disabled = true;
        DOM.compilerStatusBox.classList.remove('hide');
        DOM.downloadLinksCard.classList.add('hide');
        DOM.downloadEpubLink.classList.add('hide');
        DOM.downloadPdfLink.classList.add('hide');
        setEngineStatus('compiling');
        
        try {
            const res = await fetch('/api/compile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || 'Failed compiling e-book');
            
            showToast('Compilation completed successfully!', 'success');
            
            // Show Download Links
            DOM.downloadLinksCard.classList.remove('hide');
            const format = DOM.compileFormat.value;
            const outputName = DOM.compileOutput.value.trim();
            
            if (format === 'epub' || format === 'both') {
                DOM.downloadEpubLink.href = `/api/download/epub?filename=${encodeURIComponent(outputName)}`;
                DOM.downloadEpubLink.classList.remove('hide');
            }
            if (format === 'pdf' || format === 'both') {
                DOM.downloadPdfLink.href = `/api/download/pdf?filename=${encodeURIComponent(outputName)}`;
                DOM.downloadPdfLink.classList.remove('hide');
            }
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            DOM.btnCompile.disabled = false;
            DOM.compilerStatusBox.classList.add('hide');
            setEngineStatus('idle');
        }
    });

    // Clear Logs
    DOM.btnClearLogs.addEventListener('click', () => {
        DOM.logsTerminal.innerHTML = '<div class="log-entry system">[SYSTEM] Console logs cleared.</div>';
        showToast('Logs cleared.', 'info');
    });

    // Log Filtering Tabs
    DOM.logFilters.forEach(btn => {
        btn.addEventListener('click', () => {
            const filter = btn.getAttribute('data-filter');
            applyLogFilter(filter);
        });
    });

    // Wire up pill toggles
    setupPillToggle('input');
    setupPillToggle('compile');

    // Wire up marketing phrases event listeners
    DOM.btnAddPattern.addEventListener('click', addCustomPattern);
    DOM.inputCustomPattern.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addCustomPattern();
        }
    });
}

// 8. Utility Functions
function setEngineStatus(status) {
    DOM.engineStatus.textContent = status;
    DOM.engineStatus.className = `status-value ${status}`;
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    // Set appropriate SVG Icon in Toast
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;"><polyline points="20 6 9 17 4 12"/></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    } else {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
    }
    
    toast.innerHTML = `${iconSvg}<span>${message}</span>`;
    DOM.toastContainer.appendChild(toast);
    
    // Automatically fade out after 4 seconds
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

function updateScopeInputs(prefix, scope) {
    // Deprecated in favor of setupPillToggle
}

function setupPillToggle(prefix) {
    const btnStartAuto = document.getElementById(`btn-${prefix}-start-auto`);
    const btnEndAuto = document.getElementById(`btn-${prefix}-end-auto`);
    const startInput = document.getElementById(`${prefix}-start`);
    const endInput = document.getElementById(`${prefix}-end`);
    
    // Initialize dataset values if missing
    if (!startInput.dataset.lastVal) {
        startInput.dataset.lastVal = startInput.value === "Beginning" ? "1" : startInput.value;
    }
    if (!endInput.dataset.lastVal) {
        endInput.dataset.lastVal = endInput.value === "End of Novel" ? "100" : endInput.value;
    }
    
    btnStartAuto.addEventListener('click', () => {
        const isActive = btnStartAuto.classList.toggle('active');
        if (isActive) {
            startInput.dataset.lastVal = startInput.value;
            startInput.value = "Beginning";
            startInput.disabled = true;
        } else {
            startInput.value = (startInput.dataset.lastVal === "Beginning" || !startInput.dataset.lastVal) ? "1" : startInput.dataset.lastVal;
            startInput.disabled = false;
            startInput.focus();
        }
    });
    
    btnEndAuto.addEventListener('click', () => {
        const isActive = btnEndAuto.classList.toggle('active');
        if (isActive) {
            endInput.dataset.lastVal = endInput.value;
            endInput.value = "End of Novel";
            endInput.disabled = true;
        } else {
            endInput.value = (endInput.dataset.lastVal === "End of Novel" || !endInput.dataset.lastVal) ? "100" : endInput.dataset.lastVal;
            endInput.disabled = false;
            endInput.focus();
        }
    });
}

// Render dynamic recent select novels
function renderQuickLinks() {
    const defaultNovel = {
        name: "Beast Master",
        url: "https://freewebnovel.com/the-first-legendary-beast-master.html"
    };
    
    let recents = [];
    try {
        recents = JSON.parse(localStorage.getItem('recent_novels')) || [];
    } catch {
        recents = [];
    }
    
    // Filter out default novel URL
    recents = recents.filter(url => url !== defaultNovel.url);
    
    const items = [defaultNovel];
    recents.slice(0, 3).forEach(url => {
        items.push({
            name: getNovelNameFromUrl(url),
            url: url
        });
    });
    
    const container = document.getElementById('quick-links-container');
    if (!container) return;
    
    container.innerHTML = '<span class="quick-link-label">Quick Select:</span>';
    items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-quick-link';
        btn.textContent = item.name.length > 25 ? item.name.slice(0, 22) + '...' : item.name;
        btn.title = item.url;
        btn.addEventListener('click', () => {
            DOM.inputUrl.value = item.url;
            showToast(`Selected: ${item.name}`, 'info');
        });
        container.appendChild(btn);
    });
}

function getNovelNameFromUrl(url) {
    try {
        const u = new URL(url);
        let path = u.pathname;
        if (path.endsWith('.html')) {
            path = path.slice(0, -5);
        }
        if (path.startsWith('/')) {
            path = path.slice(1);
        }
        return path.split('-')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    } catch {
        return "Custom Novel";
    }
}

function addUrlToRecents(url) {
    if (!url) return;
    try {
        let recents = JSON.parse(localStorage.getItem('recent_novels')) || [];
        recents = recents.filter(u => u !== url);
        recents.unshift(url);
        recents = recents.slice(0, 5);
        localStorage.setItem('recent_novels', JSON.stringify(recents));
        renderQuickLinks();
    } catch (e) {
        console.error('Failed to save recent url:', e);
    }
}

// 9. Marketing & Ad Filters Functions
async function loadSanitizerPatterns() {
    try {
        const response = await fetch('/api/sanitizer/patterns');
        if (!response.ok) throw new Error('Failed to load filter patterns');
        const data = await response.json();
        
        customPatterns = data.custom || [];
        
        // Render custom patterns
        renderCustomPatterns();
        
        // Render built-in counts and lists
        const bpCount = data.default_boilerplate ? data.default_boilerplate.length : 0;
        const brCount = data.default_branding ? data.default_branding.length : 0;
        DOM.builtinCount.textContent = bpCount + brCount;
        
        DOM.builtinBoilerplateList.innerHTML = '';
        if (data.default_boilerplate && data.default_boilerplate.length > 0) {
            data.default_boilerplate.forEach(rule => {
                const li = document.createElement('li');
                li.className = 'badge-item';
                li.textContent = rule;
                DOM.builtinBoilerplateList.appendChild(li);
            });
        } else {
            DOM.builtinBoilerplateList.innerHTML = '<li class="placeholder-text">None</li>';
        }
        
        DOM.builtinBrandingList.innerHTML = '';
        if (data.default_branding && data.default_branding.length > 0) {
            data.default_branding.forEach(rule => {
                const li = document.createElement('li');
                li.className = 'badge-item';
                li.textContent = rule;
                DOM.builtinBrandingList.appendChild(li);
            });
        } else {
            DOM.builtinBrandingList.innerHTML = '<li class="placeholder-text">None</li>';
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function renderCustomPatterns() {
    DOM.customPatternsList.innerHTML = '';
    if (customPatterns.length === 0) {
        DOM.customPatternsList.innerHTML = '<li class="placeholder-text">No custom ad filters added yet.</li>';
        return;
    }
    
    customPatterns.forEach((pattern, index) => {
        const li = document.createElement('li');
        li.className = 'pattern-item';
        
        const textSpan = document.createElement('span');
        textSpan.className = 'pattern-text';
        textSpan.textContent = pattern;
        
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-delete-pattern';
        btn.title = 'Remove filter';
        btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;
        btn.addEventListener('click', () => deleteCustomPattern(index));
        
        li.appendChild(textSpan);
        li.appendChild(btn);
        DOM.customPatternsList.appendChild(li);
    });
}

async function saveCustomPatterns() {
    try {
        const response = await fetch('/api/sanitizer/patterns', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ patterns: customPatterns })
        });
        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.detail || 'Failed to save filters');
        }
        showToast('Filter patterns updated successfully!', 'success');
        renderCustomPatterns();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function addCustomPattern() {
    const val = DOM.inputCustomPattern.value.trim();
    if (!val) {
        showToast('Please enter a pattern or phrase to filter.', 'error');
        return;
    }
    if (customPatterns.includes(val)) {
        showToast('This filter pattern already exists.', 'error');
        return;
    }
    customPatterns.push(val);
    DOM.inputCustomPattern.value = '';
    saveCustomPatterns();
}

function deleteCustomPattern(index) {
    customPatterns.splice(index, 1);
    saveCustomPatterns();
}
