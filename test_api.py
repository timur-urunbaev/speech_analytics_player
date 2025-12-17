"""
Test script for Conversation Player API
Run the server first: python app.py
"""

import requests
from pathlib import Path
import json

BASE_URL = "http://localhost:8000"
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


# ============== Player URLs ==============

def get_player_url():
    """Get empty player URL"""
    return f"{BASE_URL}/player"


def get_player_with_audio(recording_id: str = RECORDING_ID):
    """Get player URL with audio"""
    return f"{BASE_URL}/player?recording_id={recording_id}"


def get_player_with_markers(markers: list):
    """Get player URL with markers"""
    markers_json = json.dumps(markers)
    return f"{BASE_URL}/player?markers={markers_json}"


def get_player_full(recording_id: str, markers: list):
    """Get player URL with audio and markers"""
    markers_json = json.dumps(markers)
    return f"{BASE_URL}/player?recording_id={recording_id}&markers={markers_json}"


# ============== Example ==============

if __name__ == "__main__":
    import sys
    
    print("=" * 60)
    print("Conversation Player - API Test")
    print("=" * 60)
    
    audio_file = sys.argv[1] if len(sys.argv) > 1 else None
    
    # Sample markers
    markers = [
        {"marker_class": "base", "timeline": "top", "time": 3, "name": "Greeting", "count": 4},
        {"marker_class": "base", "timeline": "bottom", "time": 25, "name": "Redaction", "count": 3},
        {"marker_class": "base", "timeline": "top", "time": 55, "name": "Finish", "count": 7},
        {"marker_class": "special", "timeline": "bottom", "time": 35, "name": "Negative Sentiment", "count": 1},
        {"marker_class": "special", "timeline": "bottom", "time": 48, "name": "Escalation", "count": 1},
    ]
    
    if audio_file:
        print(f"\n📁 Uploading: {audio_file}")
        try:
            upload_audio(audio_file, RECORDING_ID)
            list_audio()
        except FileNotFoundError:
            print(f"   Error: File not found")
            sys.exit(1)
    else:
        print("\n📝 No audio file. Usage: python test_api.py <path_to_wav>")
    
    print("\n" + "=" * 60)
    print("🎵 Player URLs:")
    print("=" * 60)
    
    print(f"\n   Empty player:")
    print(f"   {get_player_url()}")
    
    print(f"\n   With markers only:")
    print(f"   {get_player_with_markers(markers)}")
    
    if audio_file:
        print(f"\n   With audio:")
        print(f"   {get_player_with_audio(RECORDING_ID)}")
        
        print(f"\n   With audio + markers:")
        print(f"   {get_player_full(RECORDING_ID, markers)}")
    
    print(f"\n   Demo page:")
    print(f"   {BASE_URL}/demo")
    
    print("\n" + "=" * 60)
