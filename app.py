"""
FastAPI server for Conversation Player widget with Marker API
"""

from fastapi import FastAPI, Request, HTTPException, UploadFile, File
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Literal, Optional
from pathlib import Path
import uvicorn

# Get the directory where this script is located
BASE_DIR = Path(__file__).resolve().parent

# Create FastAPI app
app = FastAPI(
    title="Conversation Player",
    description="Audio player widget for call analytics with marker API"
)

# Add CORS middleware for iframe embedding
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files
app.mount("/static", StaticFiles(directory=BASE_DIR), name="static")

# Setup Jinja2 templates
templates = Jinja2Templates(directory=BASE_DIR)


# ============== Marker Models ==============

class Marker(BaseModel):
    """
    Marker/Checkpoint model
    
    - marker_class: 'base' (blue) or 'special' (red)
    - timeline: 'top' (above agent) or 'bottom' (below customer)
    - time: seconds position in audio
    - name: display label
    - count: badge count (optional)
    """
    marker_class: Literal["base", "special"] = Field(
        description="Marker class: 'base' (blue) or 'special' (red)"
    )
    timeline: Literal["top", "bottom"] = Field(
        description="Timeline position: 'top' or 'bottom'"
    )
    time: float = Field(
        ge=0,
        description="Time position in seconds"
    )
    name: str = Field(
        min_length=1,
        max_length=50,
        description="Marker label/name"
    )
    count: Optional[int] = Field(
        default=1,
        ge=0,
        description="Badge count number"
    )
    
    class Config:
        json_schema_extra = {
            "example": {
                "marker_class": "base",
                "timeline": "top",
                "time": 5.5,
                "name": "Greeting",
                "count": 1
            }
        }


class MarkerList(BaseModel):
    """List of markers to set"""
    markers: list[Marker]


# In-memory marker storage (per session - in production use proper storage)
marker_storage: dict[str, list[dict]] = {}


# ============== Player Routes ==============

@app.get("/", response_class=HTMLResponse)
async def player(request: Request):
    """Serve the conversation player widget"""
    return templates.TemplateResponse(
        "player.html",
        {
            "request": request,
            "title": "Conversation Player",
            "css_path": "/static/player.css",
            "js_path": "/static/player.js",
        }
    )


@app.get("/player", response_class=HTMLResponse)
async def player_route(
    request: Request, 
    theme: str = None, 
    session_id: str = None,
    recording_id: str = None
):
    """
    Player with optional parameters
    
    - theme: 'dark' or 'light'
    - session_id: optional session ID to load markers from API
    - recording_id: optional recording ID to auto-load audio from /audio endpoint
    """
    on_load_script = ""
    
    if theme == "dark":
        on_load_script += "document.body.classList.add('dark');\n"
    elif theme == "light":
        on_load_script += "document.body.classList.remove('dark');\n"
    
    if session_id:
        on_load_script += f"window.PLAYER_SESSION_ID = '{session_id}';\n"
    
    if recording_id:
        on_load_script += f"window.PLAYER_RECORDING_ID = '{recording_id}';\n"
    
    return templates.TemplateResponse(
        "player.html",
        {
            "request": request,
            "title": "Conversation Player",
            "css_path": "/static/player.css",
            "js_path": "/static/player.js",
            "on_load_script": on_load_script if on_load_script else None,
        }
    )


# ============== Audio API ==============

# In-memory audio storage (for demo - in production use file storage or cloud)
audio_storage: dict[str, bytes] = {}


@app.get("/audio")
async def get_audio(recording_id: str):
    """
    Get audio file by recording_id
    
    In production, this would fetch from your storage (S3, local files, database, etc.)
    For demo, it returns audio from in-memory storage or a sample file.
    """
    # Check in-memory storage first
    if recording_id in audio_storage:
        from fastapi.responses import Response
        return Response(
            content=audio_storage[recording_id],
            media_type="audio/wav"
        )
    
    # Try to load from file system (for demo/testing)
    audio_path = BASE_DIR / f"{recording_id}.wav"
    if audio_path.exists():
        from fastapi.responses import FileResponse
        return FileResponse(
            path=audio_path,
            media_type="audio/wav",
            filename=f"{recording_id}.wav"
        )
    
    # Not found
    raise HTTPException(
        status_code=404,
        detail=f"Recording '{recording_id}' not found"
    )


@app.post("/audio/{recording_id}")
async def upload_audio(recording_id: str, file: bytes = None):
    """
    Upload/store audio for a recording_id (for testing purposes)
    
    In production, you would integrate with your actual storage system.
    """
    from fastapi import File, UploadFile
    
    # This is a simplified endpoint for demo
    # In real use, accept file upload properly
    raise HTTPException(
        status_code=501, 
        detail="Use /api/audio/upload endpoint with multipart form data"
    )


@app.post("/api/audio/upload")
async def upload_audio_file(recording_id: str, file: UploadFile = File(...)):
    """
    Upload audio file for a recording_id
    
    Example using curl:
    curl -X POST "http://localhost:8000/api/audio/upload?recording_id=test123" \
         -F "file=@recording.wav"
    """
    contents = await file.read()
    audio_storage[recording_id] = contents
    
    return {
        "status": "ok",
        "recording_id": recording_id,
        "size": len(contents),
        "filename": file.filename
    }


@app.delete("/api/audio/{recording_id}")
async def delete_audio(recording_id: str):
    """Delete audio from storage"""
    if recording_id in audio_storage:
        del audio_storage[recording_id]
        return {"status": "ok", "deleted": recording_id}
    raise HTTPException(status_code=404, detail="Recording not found")


@app.get("/api/audio/list")
async def list_audio():
    """List all stored recording IDs"""
    return {
        "recordings": list(audio_storage.keys()),
        "count": len(audio_storage)
    }


# ============== Marker API ==============

@app.post("/api/markers/{session_id}", response_class=JSONResponse)
async def set_markers(session_id: str, marker_list: MarkerList):
    """
    Set markers for a session (replaces existing markers)
    
    Example:
    ```json
    {
        "markers": [
            {"marker_class": "base", "timeline": "top", "time": 2.0, "name": "Greeting", "count": 1},
            {"marker_class": "special", "timeline": "bottom", "time": 30.5, "name": "Negative Sentiment", "count": 1}
        ]
    }
    ```
    """
    marker_storage[session_id] = [m.model_dump() for m in marker_list.markers]
    return {"status": "ok", "count": len(marker_list.markers)}


@app.post("/api/markers/{session_id}/add", response_class=JSONResponse)
async def add_marker(session_id: str, marker: Marker):
    """
    Add a single marker to a session
    
    Example:
    ```json
    {"marker_class": "base", "timeline": "top", "time": 5.0, "name": "Call Opening", "count": 4}
    ```
    """
    if session_id not in marker_storage:
        marker_storage[session_id] = []
    
    marker_storage[session_id].append(marker.model_dump())
    return {"status": "ok", "marker": marker.model_dump()}


@app.get("/api/markers/{session_id}", response_class=JSONResponse)
async def get_markers(session_id: str):
    """Get all markers for a session"""
    markers = marker_storage.get(session_id, [])
    return {"markers": markers}


@app.delete("/api/markers/{session_id}", response_class=JSONResponse)
async def clear_markers(session_id: str):
    """Clear all markers for a session"""
    if session_id in marker_storage:
        del marker_storage[session_id]
    return {"status": "ok"}


@app.delete("/api/markers/{session_id}/{index}", response_class=JSONResponse)
async def delete_marker(session_id: str, index: int):
    """Delete a specific marker by index"""
    if session_id not in marker_storage:
        raise HTTPException(status_code=404, detail="Session not found")
    
    markers = marker_storage[session_id]
    if index < 0 or index >= len(markers):
        raise HTTPException(status_code=404, detail="Marker index out of range")
    
    deleted = markers.pop(index)
    return {"status": "ok", "deleted": deleted}


# ============== Demo Routes ==============

@app.get("/embed", response_class=HTMLResponse)
async def embed_demo(request: Request):
    """Demo page showing the player with marker controls"""
    html_content = """
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Conversation Player - Marker Demo</title>
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                background: #f5f5f5;
                padding: 40px 20px;
                color: #1a1a1a;
            }
            .container { max-width: 1000px; margin: 0 auto; }
            h1 { margin-bottom: 8px; }
            .subtitle { color: #666; margin-bottom: 24px; }
            
            .card {
                background: white;
                border-radius: 12px;
                padding: 24px;
                box-shadow: 0 2px 8px rgba(0,0,0,0.1);
                margin-bottom: 24px;
            }
            .card h2 {
                font-size: 14px;
                color: #666;
                margin-bottom: 16px;
                text-transform: uppercase;
                letter-spacing: 0.05em;
            }
            
            iframe { border: none; border-radius: 8px; width: 100%; }
            
            .marker-form {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
                gap: 12px;
                margin-bottom: 16px;
            }
            .form-group { display: flex; flex-direction: column; gap: 4px; }
            .form-group label { font-size: 12px; color: #666; font-weight: 500; }
            .form-group input, .form-group select {
                padding: 8px 12px;
                border: 1px solid #ddd;
                border-radius: 6px;
                font-size: 14px;
            }
            
            .btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
            button {
                padding: 10px 20px;
                border: 1px solid #ddd;
                border-radius: 6px;
                background: white;
                cursor: pointer;
                font-size: 14px;
                transition: all 0.15s;
            }
            button:hover { background: #f5f5f5; border-color: #999; }
            button.primary { background: #0ea5e9; color: white; border-color: #0ea5e9; }
            button.primary:hover { background: #0284c7; }
            button.danger { background: #ef4444; color: white; border-color: #ef4444; }
            button.danger:hover { background: #dc2626; }
            
            .marker-list {
                margin-top: 16px;
                max-height: 200px;
                overflow-y: auto;
            }
            .marker-item {
                display: flex;
                align-items: center;
                gap: 12px;
                padding: 8px 12px;
                background: #f9fafb;
                border-radius: 6px;
                margin-bottom: 8px;
                font-size: 13px;
            }
            .marker-item .badge {
                padding: 2px 8px;
                border-radius: 4px;
                font-size: 11px;
                font-weight: 600;
                color: white;
            }
            .marker-item .badge.base { background: #0ea5e9; }
            .marker-item .badge.special { background: #ef4444; }
            .marker-item .time { color: #666; font-family: monospace; }
            .marker-item .name { flex: 1; }
            .marker-item button { padding: 4px 8px; font-size: 12px; }
            
            pre {
                background: #1f2937;
                color: #f9fafb;
                padding: 16px;
                border-radius: 8px;
                overflow-x: auto;
                font-size: 13px;
            }
            code { font-family: 'SF Mono', Consolas, monospace; }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>Conversation Player - Marker API Demo</h1>
            <p class="subtitle">Add markers dynamically using the API</p>
            
            <div class="card">
                <h2>Player</h2>
                <iframe id="player" src="/player?session_id=demo" height="280"></iframe>
            </div>
            
            <div class="card">
                <h2>Add Marker</h2>
                <div class="marker-form">
                    <div class="form-group">
                        <label>Class</label>
                        <select id="markerClass">
                            <option value="base">Base (Blue)</option>
                            <option value="special">Special (Red)</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Timeline</label>
                        <select id="markerTimeline">
                            <option value="top">Top</option>
                            <option value="bottom">Bottom</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Time (seconds)</label>
                        <input type="number" id="markerTime" value="10" min="0" step="0.1">
                    </div>
                    <div class="form-group">
                        <label>Name</label>
                        <input type="text" id="markerName" value="Greeting" placeholder="Marker name">
                    </div>
                    <div class="form-group">
                        <label>Count</label>
                        <input type="number" id="markerCount" value="1" min="0">
                    </div>
                </div>
                <div class="btn-row">
                    <button class="primary" onclick="addMarker()">Add Marker</button>
                    <button onclick="loadPreset('base')">Load Base Scenario</button>
                    <button onclick="loadPreset('special')">Load Special Events</button>
                    <button class="danger" onclick="clearMarkers()">Clear All</button>
                </div>
                
                <div class="marker-list" id="markerList"></div>
            </div>
            
            <div class="card">
                <h2>API Example</h2>
                <pre><code>// Add a base marker (blue)
POST /api/markers/demo/add
{
    "marker_class": "base",
    "timeline": "top",
    "time": 5.0,
    "name": "Greeting",
    "count": 1
}

// Add a special marker (red)
POST /api/markers/demo/add
{
    "marker_class": "special",
    "timeline": "bottom",
    "time": 45.5,
    "name": "Negative Sentiment",
    "count": 1
}</code></pre>
            </div>
        </div>
        
        <script>
            const SESSION_ID = 'demo';
            
            async function addMarker() {
                const marker = {
                    marker_class: document.getElementById('markerClass').value,
                    timeline: document.getElementById('markerTimeline').value,
                    time: parseFloat(document.getElementById('markerTime').value),
                    name: document.getElementById('markerName').value,
                    count: parseInt(document.getElementById('markerCount').value)
                };
                
                await fetch(`/api/markers/${SESSION_ID}/add`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(marker)
                });
                
                refreshMarkers();
                notifyPlayer();
            }
            
            async function loadPreset(type) {
                let markers = [];
                
                if (type === 'base') {
                    markers = [
                        { marker_class: 'base', timeline: 'top', time: 3, name: 'Greeting', count: 4 },
                        { marker_class: 'base', timeline: 'bottom', time: 25, name: 'Redaction', count: 3 },
                        { marker_class: 'base', timeline: 'top', time: 55, name: 'Call Closer', count: 7 }
                    ];
                } else {
                    markers = [
                        { marker_class: 'special', timeline: 'bottom', time: 35, name: 'Negative Sentiment', count: 1 },
                        { marker_class: 'special', timeline: 'bottom', time: 48, name: 'Supervisor Escalation', count: 1 }
                    ];
                }
                
                // Get current markers and append
                const res = await fetch(`/api/markers/${SESSION_ID}`);
                const data = await res.json();
                const combined = [...data.markers, ...markers];
                
                await fetch(`/api/markers/${SESSION_ID}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ markers: combined })
                });
                
                refreshMarkers();
                notifyPlayer();
            }
            
            async function clearMarkers() {
                await fetch(`/api/markers/${SESSION_ID}`, { method: 'DELETE' });
                refreshMarkers();
                notifyPlayer();
            }
            
            async function deleteMarker(index) {
                await fetch(`/api/markers/${SESSION_ID}/${index}`, { method: 'DELETE' });
                refreshMarkers();
                notifyPlayer();
            }
            
            async function refreshMarkers() {
                const res = await fetch(`/api/markers/${SESSION_ID}`);
                const data = await res.json();
                
                const list = document.getElementById('markerList');
                list.innerHTML = data.markers.map((m, i) => `
                    <div class="marker-item">
                        <span class="badge ${m.marker_class}">${m.marker_class.toUpperCase()}</span>
                        <span class="time">${m.time.toFixed(1)}s</span>
                        <span class="name">${m.name}</span>
                        <span>${m.timeline}</span>
                        <button onclick="deleteMarker(${i})">×</button>
                    </div>
                `).join('');
            }
            
            function notifyPlayer() {
                const iframe = document.getElementById('player');
                iframe.contentWindow.postMessage({ type: 'REFRESH_MARKERS' }, '*');
            }
            
            // Initial load
            refreshMarkers();
        </script>
    </body>
    </html>
    """
    return HTMLResponse(content=html_content)


@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy"}


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
