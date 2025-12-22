"""
Demo app to test the Conversation Player widget
Run: python demo_app.py
Open: http://localhost:6767/demo
"""

from fastapi import FastAPI, Request, Response, UploadFile, File
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pathlib import Path
import uvicorn

BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(title="Player Demo")

# Mount static files
app.mount("/static/css", StaticFiles(directory=BASE_DIR), name="css")
app.mount("/static/js", StaticFiles(directory=BASE_DIR), name="js")

templates = Jinja2Templates(directory=BASE_DIR)

# Audio storage
audio_storage: dict[str, bytes] = {}


@app.get("/audio/{recording_id}")
def get_audio(recording_id: str):
    """Get audio file"""
    if recording_id in audio_storage:
        return Response(content=audio_storage[recording_id], media_type="audio/wav")
    
    # Check file system
    for ext in ['.wav', '.mp3']:
        audio_path = BASE_DIR / f"{recording_id}{ext}"
        if audio_path.exists():
            return FileResponse(path=audio_path, media_type="audio/wav")
    
    return {"error": f"Recording '{recording_id}' not found"}


@app.post("/api/audio/upload")
async def upload_audio(recording_id: str, file: UploadFile = File(...)):
    """Upload audio file"""
    contents = await file.read()
    audio_storage[recording_id] = contents
    return {"status": "ok", "recording_id": recording_id, "size": len(contents)}


@app.get("/player", response_class=HTMLResponse)
async def player_route(request: Request, recording_id: str = None, markers: str = None):
    """Player widget"""
    on_load_script = ""
    
    if recording_id:
        on_load_script += f"window.PLAYER_AUDIO_URL = '/audio/{recording_id}';\n"
    
    if markers:
        on_load_script += f"window.PLAYER_MARKERS = {markers};\n"
    
    return templates.TemplateResponse(
        "player.j2",
        {
            "request": request,
            "title": "Conversation Player",
            "css_path": "/static/css/player.css",
            "js_path": "/static/js/player.js",
            "on_load_script": on_load_script if on_load_script else None,
        }
    )


@app.get("/", response_class=HTMLResponse)
@app.get("/demo", response_class=HTMLResponse)
async def demo_page():
    """Demo page"""
    import json
    
    markers = json.dumps([
        {"marker_class": "base", "timeline": "top", "time": 5, "name": "Greeting", "count": 1},
        {"marker_class": "base", "timeline": "top", "time": 120, "name": "Verification", "count": 2},
        {"marker_class": "special", "timeline": "bottom", "time": 180, "name": "Complaint", "count": 1},
        {"marker_class": "base", "timeline": "top", "time": 250, "name": "Resolution", "count": 1},
    ])
    
    html = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <title>Conversation Player - Demo</title>
        <style>
            * {{ margin: 0; padding: 0; box-sizing: border-box; }}
            body {{ 
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                background: #f0f2f5;
                padding: 30px 20px;
            }}
            .container {{ max-width: 1100px; margin: 0 auto; }}
            h1 {{ margin-bottom: 8px; color: #1a1a1a; }}
            .subtitle {{ color: #666; margin-bottom: 24px; }}
            
            .card {{
                background: white;
                border-radius: 12px;
                padding: 20px;
                margin-bottom: 20px;
                box-shadow: 0 2px 8px rgba(0,0,0,0.08);
            }}
            .card h2 {{
                font-size: 15px;
                margin-bottom: 16px;
                color: #333;
            }}
            
            iframe {{ border: none; width: 100%; border-radius: 8px; }}
            
            .upload-section {{
                display: flex;
                gap: 12px;
                align-items: center;
                flex-wrap: wrap;
                margin-bottom: 16px;
            }}
            
            input[type="file"] {{
                padding: 8px;
                border: 2px dashed #ddd;
                border-radius: 8px;
                background: #fafafa;
            }}
            
            input[type="text"] {{
                padding: 10px 14px;
                border: 1px solid #ddd;
                border-radius: 6px;
                font-size: 14px;
                width: 200px;
            }}
            
            button {{
                padding: 10px 20px;
                border: none;
                border-radius: 6px;
                cursor: pointer;
                font-size: 14px;
                font-weight: 500;
                transition: all 0.15s;
            }}
            
            button.primary {{
                background: #0ea5e9;
                color: white;
            }}
            button.primary:hover {{
                background: #0284c7;
            }}
            
            button.success {{
                background: #22c55e;
                color: white;
            }}
            button.success:hover {{
                background: #16a34a;
            }}
            
            .status {{
                padding: 10px 14px;
                border-radius: 6px;
                font-size: 13px;
                margin-top: 12px;
            }}
            .status.success {{
                background: #dcfce7;
                color: #166534;
            }}
            .status.error {{
                background: #fee2e2;
                color: #991b1b;
            }}
            .status.info {{
                background: #e0f2fe;
                color: #075985;
            }}
            
            .btn-row {{
                display: flex;
                gap: 10px;
                margin-top: 16px;
                flex-wrap: wrap;
            }}
            
            pre {{
                background: #1e293b;
                color: #e2e8f0;
                padding: 16px;
                border-radius: 8px;
                font-size: 13px;
                overflow-x: auto;
                margin-top: 12px;
            }}
        </style>
    </head>
    <body>
        <div class="container">
            <h1>🎵 Conversation Player Demo</h1>
            <p class="subtitle">Test the new overlapping waveform visualization</p>
            
            <!-- Upload & Test -->
            <div class="card">
                <h2>1. Upload Audio File</h2>
                <div class="upload-section">
                    <input type="file" id="audioFile" accept=".wav,.mp3,audio/*">
                    <input type="text" id="recordingId" placeholder="Recording ID" value="test_audio">
                    <button class="primary" onclick="uploadAudio()">Upload</button>
                </div>
                <div id="uploadStatus"></div>
            </div>
            
            <!-- Player -->
            <div class="card">
                <h2>2. Player Preview</h2>
                <iframe id="player" src="/player" height="320"></iframe>
                
                <div class="btn-row">
                    <button class="success" onclick="loadWithAudio()">Load with Audio</button>
                    <button class="primary" onclick="loadWithMarkers()">Load with Markers</button>
                    <button onclick="loadWithBoth()">Load Audio + Markers</button>
                    <button onclick="reloadEmpty()">Reset Empty</button>
                </div>
            </div>
            
            <!-- PostMessage Test -->
            <div class="card">
                <h2>3. PostMessage API Test</h2>
                <div class="btn-row">
                    <button onclick="sendMarkers()">Set Markers</button>
                    <button onclick="clearMarkers()">Clear Markers</button>
                    <button onclick="loadAudioViaMessage()">Load Audio (postMessage)</button>
                </div>
            </div>
            
            <!-- Code Example -->
            <div class="card">
                <h2>4. Integration Example</h2>
                <pre>
# Python - Load player with audio and markers
import json

markers = [
    {{"marker_class": "base", "timeline": "top", "time": 5, "name": "Greeting", "count": 1}},
    {{"marker_class": "special", "timeline": "bottom", "time": 30, "name": "Issue", "count": 1}},
]

url = f"/player?recording_id={{recording_id}}&markers={{json.dumps(markers)}}"

# In Gradio
gr.HTML(f'&lt;iframe src="{{url}}" width="100%" height="320"&gt;&lt;/iframe&gt;')
                </pre>
            </div>
        </div>
        
        <script>
            const markers = {markers};
            
            async function uploadAudio() {{
                const file = document.getElementById('audioFile').files[0];
                const recordingId = document.getElementById('recordingId').value || 'test_audio';
                const status = document.getElementById('uploadStatus');
                
                if (!file) {{
                    status.className = 'status error';
                    status.textContent = '❌ Please select a file';
                    return;
                }}
                
                status.className = 'status info';
                status.textContent = '⏳ Uploading...';
                
                const formData = new FormData();
                formData.append('file', file);
                
                try {{
                    const res = await fetch(`/api/audio/upload?recording_id=${{recordingId}}`, {{
                        method: 'POST',
                        body: formData
                    }});
                    const data = await res.json();
                    
                    if (data.status === 'ok') {{
                        status.className = 'status success';
                        status.textContent = `✅ Uploaded! ID: ${{recordingId}} | Size: ${{(data.size / 1024).toFixed(1)}} KB`;
                    }} else {{
                        throw new Error(data.error || 'Upload failed');
                    }}
                }} catch (e) {{
                    status.className = 'status error';
                    status.textContent = '❌ Error: ' + e.message;
                }}
            }}
            
            function loadWithAudio() {{
                const recordingId = document.getElementById('recordingId').value || 'test_audio';
                document.getElementById('player').src = `/player?recording_id=${{recordingId}}`;
            }}
            
            function loadWithMarkers() {{
                const markersJson = encodeURIComponent(JSON.stringify(markers));
                document.getElementById('player').src = `/player?markers=${{markersJson}}`;
            }}
            
            function loadWithBoth() {{
                const recordingId = document.getElementById('recordingId').value || 'test_audio';
                const markersJson = encodeURIComponent(JSON.stringify(markers));
                document.getElementById('player').src = `/player?recording_id=${{recordingId}}&markers=${{markersJson}}`;
            }}
            
            function reloadEmpty() {{
                document.getElementById('player').src = '/player';
            }}
            
            function sendMarkers() {{
                const iframe = document.getElementById('player');
                iframe.contentWindow.postMessage({{
                    type: 'SET_MARKERS',
                    markers: markers
                }}, '*');
            }}
            
            function clearMarkers() {{
                const iframe = document.getElementById('player');
                iframe.contentWindow.postMessage({{ type: 'CLEAR_MARKERS' }}, '*');
            }}
            
            function loadAudioViaMessage() {{
                const recordingId = document.getElementById('recordingId').value || 'test_audio';
                const iframe = document.getElementById('player');
                iframe.contentWindow.postMessage({{
                    type: 'LOAD_AUDIO',
                    audioUrl: `/audio/${{recordingId}}`
                }}, '*');
            }}
        </script>
    </body>
    </html>
    """
    return HTMLResponse(content=html)


if __name__ == "__main__":
    print("\n" + "="*60)
    print("🎵 Conversation Player - Demo Server")
    print("="*60)
    print("\n📍 Open in browser: http://localhost:6767/demo")
    print("\n📋 Steps to test:")
    print("   1. Open http://localhost:6767/demo")
    print("   2. Upload a WAV or MP3 file")
    print("   3. Click 'Load with Audio' to see the waveform")
    print("   4. Try 'Load Audio + Markers' to see markers too")
    print("="*60 + "\n")
    
    uvicorn.run(app, host="0.0.0.0", port=6767)

