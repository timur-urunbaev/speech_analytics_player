/**
 * Conversation Player
 * Call analytics style audio player with speech segments and markers
 * 
 * Marker Classes:
 * - base (blue): greeting, redaction, finish
 * - special (red): negative sentiment, supervisor escalation
 */

class ConversationPlayer {
    constructor() {
        this.audioContext = null;
        this.audioBuffer = null;
        this.sourceNode = null;
        this.gainNode = null;
        
        this.isPlaying = false;
        this.startTime = 0;
        this.pausedAt = 0;
        this.playbackRate = 1;
        this.animationId = null;
        
        this.markers = [];
        this.speechSegments = { agent: [], customer: [] };
        this.sessionId = window.PLAYER_SESSION_ID || null;
        this.recordingId = window.PLAYER_RECORDING_ID || null;
        this.sensitivity = 0.02; // Default threshold (0-0.1 range)
        
        this.initElements();
        this.initAudioContext();
        this.bindEvents();
        this.handleResize();
        
        // Load markers from API if session exists
        if (this.sessionId) {
            this.fetchMarkersFromAPI();
        }
        
        // Load audio from API if recording_id exists
        if (this.recordingId) {
            this.loadAudioFromAPI(this.recordingId);
        }
    }
    
    async loadAudioFromAPI(recordingId) {
        this.player.classList.add('loading');
        this.updateLoadingState('Loading audio...');
        
        try {
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }
            
            // Fetch audio from API
            const response = await fetch(`/audio?recording_id=${encodeURIComponent(recordingId)}`);
            
            if (!response.ok) {
                throw new Error(`Failed to load audio: ${response.status} ${response.statusText}`);
            }
            
            const arrayBuffer = await response.arrayBuffer();
            this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
            
            // Analyze audio to detect speech segments
            this.analyzeSpeechSegments();
            
            // Fetch markers for this recording if session matches
            if (this.sessionId) {
                await this.fetchMarkersFromAPI();
            }
            
            // Draw everything
            this.drawSpeechSegments();
            this.renderMarkers();
            this.updatePlayheadBounds();
            
            // Enable controls
            this.playBtn.disabled = false;
            this.totalTimeEl.textContent = this.formatTime(this.audioBuffer.duration);
            this.resetPlayback();
            
            // Hide load button since audio is loaded via API
            if (this.loadBtn) {
                this.loadBtn.style.display = 'none';
            }
            
            this.updateLoadingState(null);
            
        } catch (error) {
            console.error('Error loading audio from API:', error);
            this.updateLoadingState(`Error: ${error.message}`);
        } finally {
            this.player.classList.remove('loading');
        }
    }
    
    updateLoadingState(message) {
        let statusEl = document.getElementById('loadingStatus');
        
        if (message) {
            if (!statusEl) {
                statusEl = document.createElement('div');
                statusEl.id = 'loadingStatus';
                statusEl.className = 'loading-status';
                this.player.querySelector('.channels-container')?.prepend(statusEl);
            }
            statusEl.textContent = message;
            statusEl.style.display = 'block';
        } else if (statusEl) {
            statusEl.style.display = 'none';
        }
    }
    
    initElements() {
        this.player = document.getElementById('conversationPlayer');
        
        // Canvases
        this.agentCanvas = document.getElementById('agentCanvas');
        this.customerCanvas = document.getElementById('customerCanvas');
        this.agentCtx = this.agentCanvas.getContext('2d');
        this.customerCtx = this.customerCanvas.getContext('2d');
        
        // Tracks
        this.agentTrack = document.getElementById('agentTrack');
        this.customerTrack = document.getElementById('customerTrack');
        
        // Markers containers
        this.topMarkers = document.getElementById('topMarkers');
        this.bottomMarkers = document.getElementById('bottomMarkers');
        
        // Playhead
        this.playhead = document.getElementById('playhead');
        
        // Controls
        this.playBtn = document.getElementById('playBtn');
        this.playIcon = this.playBtn.querySelector('.play-icon');
        this.pauseIcon = this.playBtn.querySelector('.pause-icon');
        this.speedBtn = document.getElementById('speedBtn');
        this.collapseBtn = document.getElementById('collapseBtn');
        this.fileInput = document.getElementById('fileInput');
        
        // Progress
        this.progressContainer = document.getElementById('progressContainer');
        this.progressPlayed = document.getElementById('progressPlayed');
        this.progressHandle = document.getElementById('progressHandle');
        
        // Time display
        this.currentTimeEl = document.getElementById('currentTime');
        this.totalTimeEl = document.getElementById('totalTime');
        
        // Sensitivity control
        this.sensitivitySlider = document.getElementById('sensitivitySlider');
        this.sensitivityValue = document.getElementById('sensitivityValue');
        
        // Load button (to hide when audio loaded via API)
        this.loadBtn = document.querySelector('.load-btn');
    }
    
    initAudioContext() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            this.gainNode = this.audioContext.createGain();
            this.gainNode.connect(this.audioContext.destination);
        } catch (e) {
            console.error('Web Audio API not supported:', e);
        }
    }
    
    bindEvents() {
        // File input
        this.fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        
        // Playback controls
        this.playBtn.addEventListener('click', () => this.togglePlay());
        this.speedBtn.addEventListener('click', () => this.cycleSpeed());
        this.collapseBtn.addEventListener('click', () => this.toggleCollapse());
        
        // Progress bar
        this.progressContainer.addEventListener('click', (e) => this.handleProgressClick(e));
        this.progressHandle.addEventListener('mousedown', (e) => this.startDrag(e));
        
        // Canvas click for seeking
        this.agentTrack.addEventListener('click', (e) => this.handleTrackClick(e));
        this.customerTrack.addEventListener('click', (e) => this.handleTrackClick(e));
        
        // Resize
        window.addEventListener('resize', () => this.handleResize());
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
        
        // Listen for postMessage events from parent
        window.addEventListener('message', (e) => this.handleMessage(e));
        
        // Sensitivity slider
        this.sensitivitySlider.addEventListener('input', (e) => this.handleSensitivityChange(e));
    }
    
    handleSensitivityChange(event) {
        const value = parseInt(event.target.value);
        // Map 0-100 slider to 0.005-0.15 threshold range
        // Lower slider value = higher sensitivity (lower threshold)
        // Higher slider value = lower sensitivity (higher threshold, filters more noise)
        this.sensitivity = 0.005 + (value / 100) * 0.145;
        
        // Update display
        this.sensitivityValue.textContent = `${value}%`;
        
        // Re-analyze and redraw if audio is loaded
        if (this.audioBuffer) {
            this.analyzeSpeechSegments();
            this.drawSpeechSegments();
        }
    }
    
    handleMessage(event) {
        const { type, markers } = event.data || {};
        
        switch (type) {
            case 'REFRESH_MARKERS':
                this.fetchMarkersFromAPI();
                break;
            case 'SET_MARKERS':
                if (markers) {
                    this.setMarkers(markers);
                }
                break;
            case 'CLEAR_MARKERS':
                this.clearMarkers();
                break;
            case 'ADD_MARKER':
                if (event.data.marker) {
                    this.addMarker(event.data.marker);
                }
                break;
        }
    }
    
    async fetchMarkersFromAPI() {
        if (!this.sessionId) return;
        
        try {
            const response = await fetch(`/api/markers/${this.sessionId}`);
            const data = await response.json();
            
            if (data.markers) {
                this.markers = data.markers;
                this.renderMarkers();
            }
        } catch (error) {
            console.error('Failed to fetch markers:', error);
        }
    }
    
    handleResize() {
        const tracks = [this.agentTrack, this.customerTrack];
        const canvases = [this.agentCanvas, this.customerCanvas];
        
        tracks.forEach((track, i) => {
            const rect = track.getBoundingClientRect();
            const canvas = canvases[i];
            canvas.width = rect.width * window.devicePixelRatio;
            canvas.height = rect.height * window.devicePixelRatio;
            canvas.style.width = `${rect.width}px`;
            canvas.style.height = `${rect.height}px`;
        });
        
        if (this.audioBuffer) {
            this.drawSpeechSegments();
            this.updatePlayheadBounds();
        }
    }
    
    async handleFileSelect(event) {
        const file = event.target.files[0];
        if (!file) return;
        
        this.player.classList.add('loading');
        
        try {
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }
            
            const arrayBuffer = await file.arrayBuffer();
            this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
            
            // Analyze audio to detect speech segments
            this.analyzeSpeechSegments();
            
            // Generate demo markers if no session markers exist
            if (this.markers.length === 0) {
                this.generateDemoMarkers();
            }
            
            // Draw everything
            this.drawSpeechSegments();
            this.renderMarkers();
            this.updatePlayheadBounds();
            
            // Enable controls
            this.playBtn.disabled = false;
            this.totalTimeEl.textContent = this.formatTime(this.audioBuffer.duration);
            this.resetPlayback();
            
        } catch (error) {
            console.error('Error loading audio:', error);
        } finally {
            this.player.classList.remove('loading');
        }
    }
    
    analyzeSpeechSegments() {
        if (!this.audioBuffer) return;
        
        const channel0 = this.audioBuffer.getChannelData(0);
        const channel1 = this.audioBuffer.numberOfChannels > 1 
            ? this.audioBuffer.getChannelData(1) 
            : channel0;
        
        // Channel mapping: Channel 0 = Customer, Channel 1 = Agent
        this.speechSegments.customer = this.detectSpeechSegments(channel0);
        this.speechSegments.agent = this.detectSpeechSegments(channel1);
    }
    
    detectSpeechSegments(channelData) {
        const segments = [];
        const sampleRate = this.audioBuffer.sampleRate;
        const windowSize = Math.floor(sampleRate * 0.05); // 50ms windows
        const threshold = this.sensitivity; // Amplitude threshold from sensitivity slider
        const minSegmentDuration = 0.1; // Minimum segment duration in seconds
        const maxGap = 0.15; // Maximum gap to merge segments
        
        let inSpeech = false;
        let segmentStart = 0;
        let lastSpeechEnd = 0;
        
        for (let i = 0; i < channelData.length; i += windowSize) {
            // Calculate RMS for this window
            let sum = 0;
            const end = Math.min(i + windowSize, channelData.length);
            for (let j = i; j < end; j++) {
                sum += channelData[j] * channelData[j];
            }
            const rms = Math.sqrt(sum / (end - i));
            const currentTime = i / sampleRate;
            
            if (rms > threshold) {
                if (!inSpeech) {
                    // Check if we should merge with previous segment
                    if (segments.length > 0 && currentTime - lastSpeechEnd < maxGap) {
                        segments.pop(); // Remove last segment, we'll extend it
                        segmentStart = segments.length > 0 ? segments[segments.length - 1].end : segmentStart;
                    } else {
                        segmentStart = currentTime;
                    }
                    inSpeech = true;
                }
            } else {
                if (inSpeech) {
                    const duration = currentTime - segmentStart;
                    if (duration >= minSegmentDuration) {
                        segments.push({
                            start: segmentStart,
                            end: currentTime,
                            amplitude: this.getSegmentAmplitude(channelData, segmentStart, currentTime, sampleRate)
                        });
                        lastSpeechEnd = currentTime;
                    }
                    inSpeech = false;
                }
            }
        }
        
        // Close any open segment
        if (inSpeech) {
            const endTime = channelData.length / sampleRate;
            const duration = endTime - segmentStart;
            if (duration >= minSegmentDuration) {
                segments.push({
                    start: segmentStart,
                    end: endTime,
                    amplitude: this.getSegmentAmplitude(channelData, segmentStart, endTime, sampleRate)
                });
            }
        }
        
        return segments;
    }
    
    getSegmentAmplitude(channelData, startTime, endTime, sampleRate) {
        const startSample = Math.floor(startTime * sampleRate);
        const endSample = Math.floor(endTime * sampleRate);
        let maxAmp = 0;
        
        for (let i = startSample; i < endSample; i += 100) {
            const amp = Math.abs(channelData[i]);
            if (amp > maxAmp) maxAmp = amp;
        }
        
        return Math.min(1, maxAmp * 2); // Normalize and boost
    }
    
    generateDemoMarkers() {
        if (!this.audioBuffer) return;
        
        const duration = this.audioBuffer.duration;
        
        // Clear existing markers
        this.markers = [];
        
        // Base markers (blue) - greeting, redaction, finish
        this.markers.push({
            marker_class: 'base',
            timeline: 'top',
            time: duration * 0.05,
            name: 'Greeting',
            count: 4
        });
        
        this.markers.push({
            marker_class: 'base',
            timeline: 'bottom',
            time: duration * 0.25,
            name: 'Redaction',
            count: 3
        });
        
        this.markers.push({
            marker_class: 'base',
            timeline: 'top',
            time: duration * 0.85,
            name: 'Finish',
            count: 7
        });
        
        // Special markers (red) - negative sentiment, supervisor escalation
        this.markers.push({
            marker_class: 'special',
            timeline: 'bottom',
            time: duration * 0.55,
            name: 'Negative Sentiment',
            count: 1
        });
        
        this.markers.push({
            marker_class: 'special',
            timeline: 'bottom',
            time: duration * 0.72,
            name: 'Supervisor Escalation',
            count: 1
        });
    }
    
    drawSpeechSegments() {
        this.drawChannelSegments(
            this.agentCanvas, 
            this.agentCtx, 
            this.speechSegments.agent,
            this.getComputedColor('--agent-color'),
            this.getComputedColor('--agent-color-light')
        );
        
        this.drawChannelSegments(
            this.customerCanvas, 
            this.customerCtx, 
            this.speechSegments.customer,
            this.getComputedColor('--customer-color'),
            this.getComputedColor('--customer-color-light')
        );
    }
    
    getComputedColor(varName) {
        return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    }
    
    drawChannelSegments(canvas, ctx, segments, mainColor, lightColor) {
        const width = canvas.width;
        const height = canvas.height;
        const duration = this.audioBuffer ? this.audioBuffer.duration : 1;
        const dpr = window.devicePixelRatio;
        
        // Clear
        ctx.clearRect(0, 0, width, height);
        
        // Draw segments
        const barHeight = height * 0.7;
        const barY = (height - barHeight) / 2;
        const minBarWidth = 3 * dpr;
        const barGap = 2 * dpr;
        const cornerRadius = 2 * dpr;
        
        segments.forEach(segment => {
            const startX = (segment.start / duration) * width;
            const endX = (segment.end / duration) * width;
            let barWidth = endX - startX;
            
            // Ensure minimum width
            if (barWidth < minBarWidth) {
                barWidth = minBarWidth;
            }
            
            // Calculate height based on amplitude
            const segmentHeight = barHeight * (0.4 + segment.amplitude * 0.6);
            const segmentY = (height - segmentHeight) / 2;
            
            // Draw rounded rectangle
            ctx.fillStyle = mainColor;
            this.roundRect(ctx, startX, segmentY, barWidth - barGap, segmentHeight, cornerRadius);
        });
    }
    
    roundRect(ctx, x, y, width, height, radius) {
        if (width < 2 * radius) radius = width / 2;
        if (height < 2 * radius) radius = height / 2;
        
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + width, y, x + width, y + height, radius);
        ctx.arcTo(x + width, y + height, x, y + height, radius);
        ctx.arcTo(x, y + height, x, y, radius);
        ctx.arcTo(x, y, x + width, y, radius);
        ctx.closePath();
        ctx.fill();
    }
    
    renderMarkers() {
        // Clear existing markers
        this.topMarkers.innerHTML = '';
        this.bottomMarkers.innerHTML = '';
        
        const duration = this.audioBuffer ? this.audioBuffer.duration : 60; // Default 60s for preview
        
        this.markers.forEach(marker => {
            const percent = (marker.time / duration) * 100;
            const timeline = marker.timeline || 'top';
            const container = timeline === 'top' ? this.topMarkers : this.bottomMarkers;
            
            const markerEl = document.createElement('div');
            markerEl.className = `marker ${timeline}`;
            markerEl.style.left = `${percent}%`;
            
            // Use marker_class for styling (base=blue, special=red)
            const markerClass = marker.marker_class || 'base';
            const name = marker.name || marker.label || 'Marker';
            const count = marker.count !== undefined ? marker.count : 1;
            
            markerEl.innerHTML = `
                <div class="marker-label">
                    <span class="marker-badge ${markerClass}">${count}</span>
                    <span>${name}</span>
                </div>
                <div class="marker-line"></div>
            `;
            
            markerEl.addEventListener('click', () => {
                this.seekTo(marker.time / duration);
            });
            
            container.appendChild(markerEl);
        });
    }
    
    updatePlayheadBounds() {
        const trackRect = this.agentTrack.getBoundingClientRect();
        const playerRect = this.player.getBoundingClientRect();
        
        this.playheadStart = trackRect.left - playerRect.left;
        this.playheadWidth = trackRect.width;
    }
    
    togglePlay() {
        if (this.isPlaying) {
            this.pause();
        } else {
            this.play();
        }
    }
    
    play() {
        if (!this.audioBuffer) return;
        
        this.sourceNode = this.audioContext.createBufferSource();
        this.sourceNode.buffer = this.audioBuffer;
        this.sourceNode.playbackRate.value = this.playbackRate;
        this.sourceNode.connect(this.gainNode);
        
        this.sourceNode.onended = () => {
            if (this.isPlaying) {
                this.resetPlayback();
            }
        };
        
        const offset = this.pausedAt;
        this.sourceNode.start(0, offset);
        this.startTime = this.audioContext.currentTime - (offset / this.playbackRate);
        this.isPlaying = true;
        
        this.updatePlayButton();
        this.showPlayhead();
        this.startAnimation();
    }
    
    pause() {
        if (!this.sourceNode) return;
        
        this.pausedAt = (this.audioContext.currentTime - this.startTime) * this.playbackRate;
        this.sourceNode.stop();
        this.sourceNode = null;
        this.isPlaying = false;
        
        this.updatePlayButton();
        this.stopAnimation();
    }
    
    resetPlayback() {
        if (this.sourceNode) {
            this.sourceNode.stop();
            this.sourceNode = null;
        }
        
        this.isPlaying = false;
        this.pausedAt = 0;
        this.startTime = 0;
        
        this.updatePlayButton();
        this.hidePlayhead();
        this.updateProgress(0);
        this.updateTimeDisplay(0);
        this.stopAnimation();
    }
    
    seekTo(percentage) {
        if (!this.audioBuffer) return;
        
        const newTime = percentage * this.audioBuffer.duration;
        
        if (this.isPlaying) {
            this.pause();
            this.pausedAt = newTime;
            this.play();
        } else {
            this.pausedAt = newTime;
            this.updateProgress(percentage);
            this.updateTimeDisplay(newTime);
            this.updatePlayheadPosition(percentage);
            this.showPlayhead();
        }
    }
    
    cycleSpeed() {
        const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
        const currentIndex = speeds.indexOf(this.playbackRate);
        const nextIndex = (currentIndex + 1) % speeds.length;
        this.playbackRate = speeds[nextIndex];
        
        this.speedBtn.textContent = `${this.playbackRate}x`;
        
        if (this.sourceNode) {
            this.sourceNode.playbackRate.value = this.playbackRate;
        }
    }
    
    toggleCollapse() {
        this.player.classList.toggle('collapsed');
        this.collapseBtn.classList.toggle('collapsed');
    }
    
    handleProgressClick(e) {
        const rect = this.progressContainer.getBoundingClientRect();
        const percentage = (e.clientX - rect.left) / rect.width;
        this.seekTo(Math.max(0, Math.min(1, percentage)));
    }
    
    handleTrackClick(e) {
        const rect = e.currentTarget.getBoundingClientRect();
        const percentage = (e.clientX - rect.left) / rect.width;
        this.seekTo(Math.max(0, Math.min(1, percentage)));
    }
    
    startDrag(e) {
        e.preventDefault();
        
        const onMove = (e) => {
            const rect = this.progressContainer.getBoundingClientRect();
            const percentage = (e.clientX - rect.left) / rect.width;
            this.seekTo(Math.max(0, Math.min(1, percentage)));
        };
        
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
        
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }
    
    handleKeyboard(e) {
        if (e.target.tagName === 'INPUT') return;
        
        switch (e.code) {
            case 'Space':
                e.preventDefault();
                this.togglePlay();
                break;
            case 'ArrowLeft':
                this.skip(-5);
                break;
            case 'ArrowRight':
                this.skip(5);
                break;
        }
    }
    
    skip(seconds) {
        if (!this.audioBuffer) return;
        
        const currentTime = this.isPlaying 
            ? (this.audioContext.currentTime - this.startTime) * this.playbackRate
            : this.pausedAt;
        
        const newTime = Math.max(0, Math.min(this.audioBuffer.duration, currentTime + seconds));
        this.seekTo(newTime / this.audioBuffer.duration);
    }
    
    updatePlayButton() {
        if (this.isPlaying) {
            this.playIcon.style.display = 'none';
            this.pauseIcon.style.display = 'block';
        } else {
            this.playIcon.style.display = 'block';
            this.pauseIcon.style.display = 'none';
        }
    }
    
    showPlayhead() {
        this.playhead.classList.add('active');
    }
    
    hidePlayhead() {
        this.playhead.classList.remove('active');
    }
    
    updatePlayheadPosition(percentage) {
        const left = this.playheadStart + (this.playheadWidth * percentage);
        this.playhead.style.left = `${left}px`;
    }
    
    updateProgress(percentage) {
        this.progressPlayed.style.width = `${percentage * 100}%`;
        this.progressHandle.style.left = `${percentage * 100}%`;
    }
    
    updateTimeDisplay(currentTime) {
        this.currentTimeEl.textContent = this.formatTime(currentTime);
    }
    
    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    
    startAnimation() {
        const animate = () => {
            if (!this.isPlaying) return;
            
            const currentTime = (this.audioContext.currentTime - this.startTime) * this.playbackRate;
            
            if (currentTime >= this.audioBuffer.duration) {
                this.resetPlayback();
                return;
            }
            
            const percentage = currentTime / this.audioBuffer.duration;
            this.updatePlayheadPosition(percentage);
            this.updateProgress(percentage);
            this.updateTimeDisplay(currentTime);
            
            this.animationId = requestAnimationFrame(animate);
        };
        
        animate();
    }
    
    stopAnimation() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    }
    
    // ============== Public Marker API ==============
    
    /**
     * Add a marker
     * @param {Object} marker - Marker object
     * @param {string} marker.marker_class - 'base' (blue) or 'special' (red)
     * @param {string} marker.timeline - 'top' or 'bottom'
     * @param {number} marker.time - Time in seconds
     * @param {string} marker.name - Marker label
     * @param {number} [marker.count=1] - Badge count
     */
    addMarker(marker) {
        this.markers.push(marker);
        this.renderMarkers();
    }
    
    /**
     * Clear all markers
     */
    clearMarkers() {
        this.markers = [];
        this.renderMarkers();
    }
    
    /**
     * Set markers (replaces existing)
     * @param {Array} markers - Array of marker objects
     */
    setMarkers(markers) {
        this.markers = markers;
        this.renderMarkers();
    }
    
    /**
     * Get all markers
     * @returns {Array} markers
     */
    getMarkers() {
        return this.markers;
    }
    
    /**
     * Add a base marker (blue)
     * @param {string} timeline - 'top' or 'bottom'
     * @param {number} time - Time in seconds
     * @param {string} name - Marker label
     * @param {number} [count=1] - Badge count
     */
    addBaseMarker(timeline, time, name, count = 1) {
        this.addMarker({
            marker_class: 'base',
            timeline,
            time,
            name,
            count
        });
    }
    
    /**
     * Add a special marker (red)
     * @param {string} timeline - 'top' or 'bottom'
     * @param {number} time - Time in seconds
     * @param {string} name - Marker label
     * @param {number} [count=1] - Badge count
     */
    addSpecialMarker(timeline, time, name, count = 1) {
        this.addMarker({
            marker_class: 'special',
            timeline,
            time,
            name,
            count
        });
    }
}

// Theme API
window.AudioPlayerTheme = {
    setDark: () => document.body.classList.add('dark'),
    setLight: () => document.body.classList.remove('dark'),
    toggle: () => document.body.classList.toggle('dark'),
    isDark: () => document.body.classList.contains('dark')
};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    window.conversationPlayer = new ConversationPlayer();
});

// Export
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ConversationPlayer;
}
