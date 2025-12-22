"""
FastAPI server for Conversation Player widget
"""

from fastapi import FastAPI, Request, HTTPException, UploadFile, File
from fastapi.responses import HTMLResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Literal, Optional
from pathlib import Path
import json
import uvicorn

# Get the directory where this script is located
BASE_DIR = Path(__file__).resolve().parent

# Create FastAPI app
app = FastAPI(
    title="Conversation Player",
    description="Audio player widget for call analytics"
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


# ============== Marker Model ==============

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
    time: float = Field(ge=0, description="Time position in seconds")
    name: str = Field(min_length=1, max_length=50, description="Marker label/name")
    count: Optional[int] = Field(default=1, ge=0, description="Badge count number")


# In-memory audio storage
audio_storage: dict[str, bytes] = {}


# ============== Player Routes ==============

@app.get("/", response_class=HTMLResponse)
async def player(request: Request):
    """Serve the empty conversation player widget"""
    return templates.TemplateResponse(
        "player.j2",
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
    recording_id: str = None,
    markers: str = None
):
    """
    Player widget with optional parameters
    
    - recording_id: auto-load audio from /audio/{recording_id} endpoint
    - markers: JSON string of markers array
    
    Example:
        /player?recording_id=call_001&markers=[{"marker_class":"base","timeline":"top","time":5,"name":"Greeting","count":1}]
    """
    on_load_script = ""
    
    # Pass audio URL
    if recording_id:
        audio_url = f"/audio/{recording_id}"
        on_load_script += f"window.PLAYER_AUDIO_URL = '{audio_url}';\n"
    
    # Pass markers
    if markers:
        on_load_script += f"window.PLAYER_MARKERS = {markers};\n"
    
    return templates.TemplateResponse(
        "player.j2",
        {
            "request": request,
            "title": "Conversation Player",
            "css_path": "/static/player.css",
            "js_path": "/static/player.js",
            "on_load_script": on_load_script if on_load_script else None,
        }
    )


# ============== Audio API ==============

@app.get("/audio/{recording_id}")
async def get_audio(recording_id: str):
    """
    Get audio file by recording_id
    
    GET /audio/{recording_id}
    
    Checks in-memory storage first, then file system.
    """
    # Check in-memory storage
    if recording_id in audio_storage:
        return Response(
            content=audio_storage[recording_id],
            media_type="audio/wav"
        )
    
    # Try file system
    audio_path = BASE_DIR / f"{recording_id}.wav"
    if audio_path.exists():
        return FileResponse(
            path=audio_path,
            media_type="audio/wav",
            filename=f"{recording_id}.wav"
        )
    
    raise HTTPException(status_code=404, detail=f"Recording '{recording_id}' not found")


@app.post("/api/audio/upload")
async def upload_audio(recording_id: str, file: UploadFile = File(...)):
    """
    Upload audio file
    
    curl -X POST "http://localhost:8000/api/audio/upload?recording_id=test" -F "file=@audio.wav"
    """
    contents = await file.read()
    audio_storage[recording_id] = contents
    return {
        "status": "ok",
        "recording_id": recording_id,
        "size": len(contents)
    }


@app.delete("/api/audio/{recording_id}")
async def delete_audio(recording_id: str):
    """Delete audio from storage"""
    if recording_id in audio_storage:
        del audio_storage[recording_id]
        return {"status": "ok"}
    raise HTTPException(status_code=404, detail="Recording not found")


@app.get("/api/audio/list")
async def list_audio():
    """List all stored recordings"""
    return {"recordings": list(audio_storage.keys())}


# ============== Demo ==============

@app.get("/demo", response_class=HTMLResponse)
async def demo(request: Request):
    """Demo page showing the player with controls"""
    html = """
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <title>Player Demo</title>
        <style>
            body { font-family: system-ui; padding: 40px; background: #f5f5f5; }
            .container { max-width: 900px; margin: 0 auto; }
            h1 { margin-bottom: 20px; }
            .card { background: white; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
            iframe { border: none; width: 100%; border-radius: 8px; }
            .controls { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
            button { padding: 10px 20px; border-radius: 6px; border: 1px solid #ddd; cursor: pointer; }
            button:hover { background: #f0f0f0; }
            button.primary { background: #0ea5e9; color: white; border: none; }
            button.danger { background: #ef4444; color: white; border: none; }
            pre { background: #1f2937; color: #fff; padding: 15px; border-radius: 8px; overflow-x: auto; }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>Conversation Player Demo</h1>
            
            <div class="card">
                <iframe id="player" src="/player" height="300"></iframe>
                
                <div class="controls">
                    <button class="primary" onclick="addMarkers()">Add Sample Markers</button>
                    <button onclick="addBaseMarker()">Add Base Marker</button>
                    <button onclick="addSpecialMarker()">Add Special Marker</button>
                    <button class="danger" onclick="clearMarkers()">Clear Markers</button>
                </div>
            </div>
            
            <div class="card">
                <h3>PostMessage API</h3>
                <pre>
// Set markers
iframe.contentWindow.postMessage({
    type: 'SET_MARKERS',
    markers: [
        {marker_class: 'base', timeline: 'top', time: 5, name: 'Greeting', count: 1},
        {marker_class: 'special', timeline: 'bottom', time: 30, name: 'Issue', count: 1}
    ]
}, '*');

// Add single marker
iframe.contentWindow.postMessage({
    type: 'ADD_MARKER',
    marker: {marker_class: 'base', timeline: 'top', time: 10, name: 'Hello', count: 1}
}, '*');

// Clear markers
iframe.contentWindow.postMessage({ type: 'CLEAR_MARKERS' }, '*');

// Load audio
iframe.contentWindow.postMessage({
    type: 'LOAD_AUDIO',
    audioUrl: '/audio/call_001'
}, '*');
                </pre>
            </div>
        </div>
        
        <script>
            const iframe = document.getElementById('player');
            
            function addMarkers() {
                iframe.contentWindow.postMessage({
                    type: 'SET_MARKERS',
                    markers: [
                        {marker_class: 'base', timeline: 'top', time: 3, name: 'Greeting', count: 4},
                        {marker_class: 'base', timeline: 'bottom', time: 25, name: 'Redaction', count: 3},
                        {marker_class: 'base', timeline: 'top', time: 55, name: 'Finish', count: 7},
                        {marker_class: 'special', timeline: 'bottom', time: 35, name: 'Negative Sentiment', count: 1},
                        {marker_class: 'special', timeline: 'bottom', time: 48, name: 'Escalation', count: 1}
                    ]
                }, '*');
            }
            
            function addBaseMarker() {
                iframe.contentWindow.postMessage({
                    type: 'ADD_MARKER',
                    marker: {marker_class: 'base', timeline: 'top', time: Math.random() * 60, name: 'Base Point', count: 1}
                }, '*');
            }
            
            function addSpecialMarker() {
                iframe.contentWindow.postMessage({
                    type: 'ADD_MARKER',
                    marker: {marker_class: 'special', timeline: 'bottom', time: Math.random() * 60, name: 'Special Point', count: 1}
                }, '*');
            }
            
            function clearMarkers() {
                iframe.contentWindow.postMessage({ type: 'CLEAR_MARKERS' }, '*');
            }
        </script>
    </body>
    </html>
    """
    return HTMLResponse(content=html)


@app.get("/health")
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
