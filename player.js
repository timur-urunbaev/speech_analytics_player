/**
 * Conversation Player
 * Overlapping waveform visualization for call analytics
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
        this.waveformData = { agent: [], customer: [] };
        this.transcription = null;
        this.currentSegmentIndex = -1;

        this.initElements();
        this.initAudioContext();
        this.bindEvents();
        this.handleResize();

        // Defer loading initial data
        setTimeout(() => this.loadInitialData(), 100);
    }

    loadInitialData() {
        if (window.PLAYER_MARKERS && Array.isArray(window.PLAYER_MARKERS)) {
            console.log('[Player] Loading markers:', window.PLAYER_MARKERS);
            this.markers = window.PLAYER_MARKERS;
            this.renderMarkers();
        }

        if (window.PLAYER_TRANSCRIPTION) {
            console.log('[Player] Loading transcription:', window.PLAYER_TRANSCRIPTION);
            this.setTranscription(window.PLAYER_TRANSCRIPTION);
        }

        if (window.PLAYER_AUDIO_URL) {
            console.log('[Player] Loading audio from:', window.PLAYER_AUDIO_URL);
            this.loadAudioFromURL(window.PLAYER_AUDIO_URL);
        }
    }

    async loadAudioFromURL(url) {
        this.player.classList.add('loading');
        this.updateLoadingState('Loading audio...');

        try {
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }

            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Failed to load: ${response.status}`);
            }

            const arrayBuffer = await response.arrayBuffer();
            await this.loadAudioBuffer(arrayBuffer);

            if (this.loadBtn) {
                this.loadBtn.style.display = 'none';
            }

            this.updateLoadingState(null);
            console.log('[Player] Audio ready!');

        } catch (error) {
            console.error('[Player] Error:', error);
            this.updateLoadingState(`Error: ${error.message}`);
        } finally {
            this.player.classList.remove('loading');
        }
    }

    async loadAudioBuffer(arrayBuffer) {
        this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);

        this.generateWaveformData();
        this.drawWaveform();
        this.renderTimeline();
        this.renderMarkers();
        this.updatePlayheadBounds();

        this.playBtn.disabled = false;
        this.totalTimeEl.textContent = this.formatTime(this.audioBuffer.duration);
        this.resetPlayback();
    }

    updateLoadingState(message) {
        let statusEl = document.getElementById('loadingStatus');

        if (message) {
            if (!statusEl) {
                statusEl = document.createElement('div');
                statusEl.id = 'loadingStatus';
                statusEl.className = 'loading-status';
                this.waveformContainer.appendChild(statusEl);
            }
            statusEl.textContent = message;
            statusEl.style.display = 'block';
        } else if (statusEl) {
            statusEl.style.display = 'none';
        }
    }

    initElements() {
        this.player = document.getElementById('conversationPlayer');

        // Waveform
        this.waveformContainer = document.getElementById('waveformContainer');
        this.waveformCanvas = document.getElementById('waveformCanvas');
        this.ctx = this.waveformCanvas.getContext('2d');

        // Markers
        this.topMarkers = document.getElementById('topMarkers');
        this.bottomMarkers = document.getElementById('bottomMarkers');

        // Timeline
        this.timeline = document.getElementById('timeline');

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

        // Load button
        this.loadBtn = document.querySelector('.load-btn');

        // Transcription
        this.transcriptionPanel = document.getElementById('transcriptionPanel');
        this.transcriptionContent = document.getElementById('transcriptionContent');
        this.transcriptionToggle = document.getElementById('transcriptionToggle');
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
        this.fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        this.playBtn.addEventListener('click', () => this.togglePlay());
        this.speedBtn.addEventListener('click', () => this.cycleSpeed());
        this.collapseBtn.addEventListener('click', () => this.toggleCollapse());

        this.progressContainer.addEventListener('click', (e) => this.handleProgressClick(e));
        this.progressHandle.addEventListener('mousedown', (e) => this.startDrag(e));

        this.waveformContainer.addEventListener('click', (e) => this.handleWaveformClick(e));

        if (this.transcriptionToggle) {
            this.transcriptionToggle.addEventListener('click', () => this.toggleTranscription());
        }

        window.addEventListener('resize', () => this.handleResize());
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
        window.addEventListener('message', (e) => this.handleMessage(e));
    }

    handleMessage(event) {
        const { type, markers, marker, audioUrl, transcription } = event.data || {};

        switch (type) {
            case 'SET_MARKERS':
                if (markers) this.setMarkers(markers);
                break;
            case 'CLEAR_MARKERS':
                this.clearMarkers();
                break;
            case 'ADD_MARKER':
                if (marker) this.addMarker(marker);
                break;
            case 'LOAD_AUDIO':
                if (audioUrl) this.loadAudioFromURL(audioUrl);
                break;
            case 'SET_TRANSCRIPTION':
                if (transcription) this.setTranscription(transcription);
                break;
            case 'CLEAR_TRANSCRIPTION':
                this.clearTranscription();
                break;
        }
    }

    handleResize() {
        const rect = this.waveformContainer.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;

        this.waveformCanvas.width = rect.width * dpr;
        this.waveformCanvas.height = rect.height * dpr;
        this.waveformCanvas.style.width = `${rect.width}px`;
        this.waveformCanvas.style.height = `${rect.height}px`;

        this.ctx.scale(dpr, dpr);
        this.canvasWidth = rect.width;
        this.canvasHeight = rect.height;

        if (this.audioBuffer) {
            this.drawWaveform();
            this.updatePlayheadBounds();
        }
    }

    async handleFileSelect(event) {
        const file = event.target.files[0];
        if (!file) return;

        this.player.classList.add('loading');
        this.updateLoadingState('Loading...');

        try {
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }

            const arrayBuffer = await file.arrayBuffer();
            await this.loadAudioBuffer(arrayBuffer);
            this.updateLoadingState(null);

        } catch (error) {
            console.error('Error loading audio:', error);
            this.updateLoadingState(`Error: ${error.message}`);
        } finally {
            this.player.classList.remove('loading');
        }
    }

    generateWaveformData() {
        if (!this.audioBuffer) return;

        const channel0 = this.audioBuffer.getChannelData(0);
        const channel1 = this.audioBuffer.numberOfChannels > 1
            ? this.audioBuffer.getChannelData(1)
            : channel0;

        // Channel 0 = Customer, Channel 1 = Agent
        this.waveformData.customer = this.extractWaveformPoints(channel0);
        this.waveformData.agent = this.extractWaveformPoints(channel1);
    }

    extractWaveformPoints(channelData) {
        const points = [];
        const numPoints = Math.min(2000, this.canvasWidth * 2); // High resolution
        const samplesPerPoint = Math.floor(channelData.length / numPoints);

        for (let i = 0; i < numPoints; i++) {
            const start = i * samplesPerPoint;
            const end = Math.min(start + samplesPerPoint, channelData.length);

            let sum = 0;
            let max = 0;
            for (let j = start; j < end; j++) {
                const val = Math.abs(channelData[j]);
                sum += val;
                if (val > max) max = val;
            }

            // Use RMS-like value for smoother visualization
            const avg = sum / (end - start);
            points.push({
                x: i / numPoints,
                amplitude: Math.min(1, avg * 3), // Boost for visibility
                peak: Math.min(1, max)
            });
        }

        return points;
    }

    drawWaveform() {
        const ctx = this.ctx;
        const width = this.canvasWidth;
        const height = this.canvasHeight;

        // Clear
        ctx.clearRect(0, 0, width, height);

        // Draw grid lines
        ctx.strokeStyle = '#f0f0f0';
        ctx.lineWidth = 1;
        for (let i = 1; i <= 4; i++) {
            const y = height - (height / 4) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        const baseY = height - 2; // Baseline at bottom
        const maxAmplitude = height - 10; // Max height

        // Draw Customer waveform first (purple, behind)
        this.drawWaveformChannel(
            ctx, width, baseY, maxAmplitude,
            this.waveformData.customer,
            'rgba(184, 160, 208, 0.6)',  // Fill
            'rgba(150, 120, 180, 0.9)'   // Stroke
        );

        // Draw Agent waveform on top (green, semi-transparent)
        this.drawWaveformChannel(
            ctx, width, baseY, maxAmplitude,
            this.waveformData.agent,
            'rgba(124, 184, 124, 0.5)',  // Fill - more transparent
            'rgba(90, 160, 90, 0.9)'     // Stroke
        );

        // Draw baseline
        ctx.strokeStyle = '#ccc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, baseY);
        ctx.lineTo(width, baseY);
        ctx.stroke();
    }

    drawWaveformChannel(ctx, width, baseY, maxAmplitude, points, fillColor, strokeColor) {
        if (!points || points.length === 0) return;

        // Draw filled area
        ctx.beginPath();
        ctx.moveTo(0, baseY);

        points.forEach((point, i) => {
            const x = point.x * width;
            const amp = point.amplitude * maxAmplitude;
            const y = baseY - amp;
            
            if (i === 0) {
                ctx.lineTo(x, y);
            } else {
                // Smooth curve using quadratic bezier
                const prevPoint = points[i - 1];
                const prevX = prevPoint.x * width;
                const prevAmp = prevPoint.amplitude * maxAmplitude;
                const prevY = baseY - prevAmp;
                
                const cpX = (prevX + x) / 2;
                ctx.quadraticCurveTo(prevX, prevY, cpX, (prevY + y) / 2);
            }
        });

        // Last point
        const lastPoint = points[points.length - 1];
        const lastX = lastPoint.x * width;
        const lastAmp = lastPoint.amplitude * maxAmplitude;
        ctx.lineTo(lastX, baseY - lastAmp);

        // Close path back to baseline
        ctx.lineTo(width, baseY);
        ctx.lineTo(0, baseY);
        ctx.closePath();

        // Fill
        ctx.fillStyle = fillColor;
        ctx.fill();

        // Draw stroke on top edge
        ctx.beginPath();
        ctx.moveTo(0, baseY);

        points.forEach((point, i) => {
            const x = point.x * width;
            const amp = point.amplitude * maxAmplitude;
            const y = baseY - amp;
            
            if (i === 0) {
                ctx.lineTo(x, y);
            } else {
                const prevPoint = points[i - 1];
                const prevX = prevPoint.x * width;
                const prevAmp = prevPoint.amplitude * maxAmplitude;
                const prevY = baseY - prevAmp;
                
                const cpX = (prevX + x) / 2;
                ctx.quadraticCurveTo(prevX, prevY, cpX, (prevY + y) / 2);
            }
        });

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }

    renderTimeline() {
        if (!this.audioBuffer || !this.timeline) return;

        const duration = this.audioBuffer.duration;
        const numMarkers = Math.min(10, Math.floor(duration / 30) + 2);
        const interval = duration / (numMarkers - 1);

        this.timeline.innerHTML = '';

        for (let i = 0; i < numMarkers; i++) {
            const time = i * interval;
            const marker = document.createElement('span');
            marker.className = 'timeline-marker';
            marker.textContent = this.formatTimeShort(time);
            this.timeline.appendChild(marker);
        }
    }

    renderMarkers() {
        this.topMarkers.innerHTML = '';
        this.bottomMarkers.innerHTML = '';

        const duration = this.audioBuffer ? this.audioBuffer.duration : 60;

        this.markers.forEach(marker => {
            const percent = (marker.time / duration) * 100;
            const timeline = marker.timeline || 'top';
            const container = timeline === 'top' ? this.topMarkers : this.bottomMarkers;

            const markerEl = document.createElement('div');
            markerEl.className = `marker ${timeline}`;
            markerEl.style.left = `${percent}%`;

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
        const rect = this.waveformContainer.getBoundingClientRect();
        this.playheadStart = 0;
        this.playheadWidth = rect.width;
    }

    handleWaveformClick(e) {
        if (!this.audioBuffer) return;
        const rect = this.waveformContainer.getBoundingClientRect();
        const percentage = (e.clientX - rect.left) / rect.width;
        this.seekTo(Math.max(0, Math.min(1, percentage)));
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

        const source = this.audioContext.createBufferSource();
        source.buffer = this.audioBuffer;
        source.playbackRate.value = this.playbackRate;
        source.connect(this.gainNode);

        // Store reference to check if this source is still current when onended fires
        this.sourceNode = source;

        source.onended = () => {
            // Only reset if this is still the active source and we're playing
            if (this.sourceNode === source && this.isPlaying) {
                this.resetPlayback();
            }
        };

        const offset = this.pausedAt;
        source.start(0, offset);
        this.startTime = this.audioContext.currentTime - (offset / this.playbackRate);
        this.isPlaying = true;

        this.updatePlayButton();
        this.showPlayhead();
        this.startAnimation();
    }

    pause() {
        if (!this.sourceNode) return;

        this.pausedAt = (this.audioContext.currentTime - this.startTime) * this.playbackRate;
        
        // Remove onended handler before stopping to prevent race condition
        this.sourceNode.onended = null;
        this.sourceNode.stop();
        this.sourceNode = null;
        this.isPlaying = false;

        this.updatePlayButton();
        this.stopAnimation();
    }

    resetPlayback() {
        if (this.sourceNode) {
            this.sourceNode.onended = null;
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
        const left = this.playheadWidth * percentage;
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
        const hrs = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    formatTimeShort(seconds) {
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
            this.updateTranscriptionHighlight(currentTime);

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

    // Public API - Markers
    addMarker(marker) {
        this.markers.push(marker);
        this.renderMarkers();
    }

    clearMarkers() {
        this.markers = [];
        this.renderMarkers();
    }

    setMarkers(markers) {
        this.markers = markers;
        this.renderMarkers();
    }

    getMarkers() {
        return this.markers;
    }

    // Public API - Transcription
    setTranscription(data) {
        this.transcription = data;
        this.renderTranscription();
    }

    clearTranscription() {
        this.transcription = null;
        this.currentSegmentIndex = -1;
        if (this.transcriptionContent) {
            this.transcriptionContent.innerHTML = '<div class="transcription-empty">No transcription available</div>';
        }
    }

    getTranscription() {
        return this.transcription;
    }

    toggleTranscription() {
        if (this.transcriptionPanel) {
            this.transcriptionPanel.classList.toggle('collapsed');
        }
    }

    renderTranscription() {
        if (!this.transcriptionContent || !this.transcription) return;

        const dialogueFlow = this.transcription.dialogue_flow || [];
        
        if (dialogueFlow.length === 0) {
            this.transcriptionContent.innerHTML = '<div class="transcription-empty">No transcription available</div>';
            return;
        }

        // Sort by start time
        const sortedDialogue = [...dialogueFlow].sort((a, b) => a.start - b.start);

        this.transcriptionContent.innerHTML = sortedDialogue.map((segment, index) => {
            const speaker = segment.speaker || 'unknown';
            const speakerLabel = speaker === 'operator' ? 'Agent' : 
                                 speaker === 'user' ? 'Customer' : speaker;
            const startTime = this.formatTimeShort(segment.start);
            
            return `
                <div class="transcription-segment" data-index="${index}" data-start="${segment.start}" data-end="${segment.end}">
                    <span class="segment-time">${startTime}</span>
                    <span class="segment-speaker ${speaker}">${speakerLabel}</span>
                    <span class="segment-text">${this.escapeHtml(segment.text)}</span>
                </div>
            `;
        }).join('');

        // Bind click events
        this.transcriptionContent.querySelectorAll('.transcription-segment').forEach(el => {
            el.addEventListener('click', () => {
                const start = parseFloat(el.dataset.start);
                if (this.audioBuffer) {
                    this.seekTo(start / this.audioBuffer.duration);
                }
            });
        });

        // Store sorted dialogue for highlighting
        this.sortedDialogue = sortedDialogue;
    }

    updateTranscriptionHighlight(currentTime) {
        if (!this.sortedDialogue || this.sortedDialogue.length === 0) return;

        // Find active segment(s)
        let newActiveIndex = -1;
        
        for (let i = 0; i < this.sortedDialogue.length; i++) {
            const segment = this.sortedDialogue[i];
            if (currentTime >= segment.start && currentTime <= segment.end) {
                newActiveIndex = i;
                break;
            }
            // If we've passed the start but not found an exact match, 
            // find the most recent segment
            if (currentTime >= segment.start) {
                newActiveIndex = i;
            }
        }

        // Only update if changed
        if (newActiveIndex !== this.currentSegmentIndex) {
            // Remove previous active
            const prevActive = this.transcriptionContent.querySelector('.transcription-segment.active');
            if (prevActive) {
                prevActive.classList.remove('active');
            }

            // Add new active
            if (newActiveIndex >= 0) {
                const newActive = this.transcriptionContent.querySelector(`[data-index="${newActiveIndex}"]`);
                if (newActive) {
                    newActive.classList.add('active');
                    
                    // Auto-scroll to keep active segment visible
                    this.scrollToSegment(newActive);
                }
            }

            this.currentSegmentIndex = newActiveIndex;
        }
    }

    scrollToSegment(element) {
        const container = this.transcriptionContent;
        const containerRect = container.getBoundingClientRect();
        const elementRect = element.getBoundingClientRect();
        
        // Check if element is out of view
        if (elementRect.top < containerRect.top || elementRect.bottom > containerRect.bottom) {
            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    window.conversationPlayer = new ConversationPlayer();
});

// Export
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ConversationPlayer;
}
