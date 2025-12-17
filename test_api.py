"""
Test script for Conversation Player API
Run the server first: python app.py
"""

import requests
from pathlib import Path

BASE_URL = "http://localhost:8000"
SESSION_ID = "test_session"
RECORDING_ID = "test_recording"


# ============== Audio API ==============

def upload_audio(file_path: str, recording_id: str = RECORDING_ID):
    """Upload an audio file"""
    with open(file_path, 'rb') as f:
        response = requests.post(
            f"{BASE_URL}/api/audio/upload",
            params={"recording_id": recording_id},
            files={"file": (Path(file_path).name, f, "audio/wav")}
        )
    print("Upload audio:", response.json())
    return response.json()


def list_audio():
    """List all stored recordings"""
    response = requests.get(f"{BASE_URL}/api/audio/list")
    print("Audio list:", response.json())
    return response.json()


def delete_audio(recording_id: str = RECORDING_ID):
    """Delete a recording"""
    response = requests.delete(f"{BASE_URL}/api/audio/{recording_id}")
    print("Delete audio:", response.json())
    return response.json()


def get_player_with_recording(recording_id: str = RECORDING_ID):
    """Get player URL with recording_id parameter"""
    url = f"{BASE_URL}/player?recording_id={recording_id}&session_id={SESSION_ID}"
    print(f"Player URL with recording: {url}")
    return url


# ============== Marker API ==============


def add_single_marker():
    """Add a single marker"""
    marker = {
        "marker_class": "base",      # "base" (blue) or "special" (red)
        "timeline": "top",           # "top" or "bottom"
        "time": 5.0,                 # seconds
        "name": "Greeting",
        "count": 4
    }
    
    response = requests.post(
        f"{BASE_URL}/api/markers/{SESSION_ID}/add",
        json=marker
    )
    print("Add marker:", response.json())
    return response.json()


def add_multiple_markers():
    """Set multiple markers at once (replaces existing)"""
    markers = {
        "markers": [
            # Base markers (blue)
            {"marker_class": "base", "timeline": "top", "time": 3.0, "name": "Greeting", "count": 4},
            {"marker_class": "base", "timeline": "bottom", "time": 25.0, "name": "Redaction", "count": 3},
            {"marker_class": "base", "timeline": "top", "time": 55.0, "name": "Finish", "count": 7},
            {"marker_class": "base", "timeline": "top", "time": 55.0, "name": "Finish", "count": 2},
            
            # Special markers (red)
            # {"marker_class": "special", "timeline": "bottom", "time": 35.0, "name": "Negative Sentiment", "count": 1},
            {"marker_class": "special", "timeline": "bottom", "time": 48.0, "name": "Supervisor Escalation", "count": 1},
        ]
    }
    
    response = requests.post(
        f"{BASE_URL}/api/markers/{SESSION_ID}",
        json=markers
    )
    print("Set markers:", response.json())
    return response.json()


def get_markers():
    """Get all markers for a session"""
    response = requests.get(f"{BASE_URL}/api/markers/{SESSION_ID}")
    print("Get markers:", response.json())
    return response.json()


def delete_marker(index: int):
    """Delete a specific marker by index"""
    response = requests.delete(f"{BASE_URL}/api/markers/{SESSION_ID}/{index}")
    print(f"Delete marker {index}:", response.json())
    return response.json()


def clear_all_markers():
    """Clear all markers for a session"""
    response = requests.delete(f"{BASE_URL}/api/markers/{SESSION_ID}")
    print("Clear markers:", response.json())
    return response.json()


def get_player_url():
    """Get the player URL with session ID"""
    url = f"{BASE_URL}/player?session_id={SESSION_ID}"
    print(f"Player URL: {url}")
    return url


# ============== Example Usage ==============

if __name__ == "__main__":
    import sys
    
    print("=" * 60)
    print("Conversation Player - API Test")
    print("=" * 60)
    
    # Check if audio file provided as argument
    audio_file = sys.argv[1] if len(sys.argv) > 1 else None
    
    if audio_file:
        # Test with audio file
        print(f"\n📁 Audio file provided: {audio_file}")
        
        # 1. Upload audio
        print("\n1. Uploading audio file...")
        try:
            upload_audio(audio_file, RECORDING_ID)
        except FileNotFoundError:
            print(f"   Error: File '{audio_file}' not found")
            sys.exit(1)
        
        # 2. List audio
        print("\n2. Listing stored recordings...")
        list_audio()
    else:
        print("\n📝 No audio file provided. Testing markers only.")
        print("   To test with audio: python test_api.py <path_to_wav_file>")
    
    # 3. Clear any existing markers
    print("\n3. Clearing existing markers...")
    clear_all_markers()
    
    # 4. Add multiple markers
    print("\n4. Adding multiple markers...")
    add_multiple_markers()
    
    # 5. Get all markers
    print("\n5. Getting all markers...")
    get_markers()
    
    # 6. Add another marker
    print("\n6. Adding another marker...")
    requests.post(
        f"{BASE_URL}/api/markers/{SESSION_ID}/add",
        json={
            "marker_class": "special",
            "timeline": "top",
            "time": 15.0,
            "name": "Customer Complaint",
            "count": 2
        }
    )
    
    # 7. Get updated markers
    print("\n7. Getting updated markers...")
    get_markers()
    
    # 8. Show player URLs
    print("\n" + "=" * 60)
    print("🎵 Player URLs:")
    print("=" * 60)
    
    print("\n   Empty player (load audio manually):")
    print(f"   {BASE_URL}/player")
    
    print("\n   Player with markers only:")
    get_player_url()
    
    if audio_file:
        print("\n   Player with audio + markers (auto-loads):")
        get_player_with_recording(RECORDING_ID)
    
    print("\n" + "=" * 60)
    print("✅ Done!")
    print("=" * 60)

