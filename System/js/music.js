import { showToast } from './utils.js';

export const musicPlayer = {
    audio: new Audio(),
    songs: [],
    currentIndex: 0,
    loadedIndex: -1,
    isLooping: false,
    isVisible: false,

    init() {
        this.audio.preload = 'none';
        this.fetchSongs();
        this.bindEvents();

        this.audio.addEventListener('timeupdate', () => this.updateProgress());
        this.audio.addEventListener('ended', () => {
            if (this.isLooping) {
                this.audio.currentTime = 0;
                this.play();
            } else {
                this.nextSong();
            }
        });

        // Global shortcut (ignored while typing in text inputs)
        document.addEventListener('keydown', (e) => {
            const tagName = e.target.tagName ? e.target.tagName.toLowerCase() : '';
            if (tagName === 'input' || tagName === 'textarea' || tagName === 'select' || e.target.isContentEditable) return;

            if (e.shiftKey && e.key.toLowerCase() === 'm') {
                e.preventDefault();
                this.toggleVisibility();
            }
        });
    },

    async fetchSongs() {
        try {
            const res = await fetch('/api/music');
            if (!res.ok) return;
            const data = await res.json();
            this.songs = data.songs || [];
            const titleEl = document.getElementById('music-player-title');
            if (this.songs.length > 0) {
                this.currentIndex = 0;
                this.loadedIndex = -1;
                if (titleEl) titleEl.textContent = this.songs[0].replace(/\.[^/.]+$/, '');
            } else if (titleEl) {
                titleEl.textContent = 'Aucune piste';
            }
        } catch (e) {
            console.error('Failed to load music', e);
        }
    },

    loadSong(index, autoSetSrc = true) {
        if (index < 0 || index >= this.songs.length) return;
        this.currentIndex = index;
        const songName = this.songs[index];
        if (autoSetSrc) {
            this.audio.src = `/Music/${encodeURIComponent(songName)}`;
            this.loadedIndex = index;
        }
        const titleEl = document.getElementById('music-player-title');
        if (titleEl) titleEl.textContent = songName.replace(/\.[^/.]+$/, '');
    },

    ensureLoaded() {
        if (this.songs.length === 0) return false;
        if (this.loadedIndex !== this.currentIndex || !this.audio.src) {
            this.loadSong(this.currentIndex, true);
        }
        return true;
    },

    setPlayingUI(playing) {
        const iconPlay = document.getElementById('music-icon-play');
        const iconPause = document.getElementById('music-icon-pause');
        if (!iconPlay || !iconPause) return;
        if (playing) {
            iconPlay.classList.add('hidden');
            iconPause.classList.remove('hidden');
        } else {
            iconPlay.classList.remove('hidden');
            iconPause.classList.add('hidden');
        }
    },

    play() {
        if (!this.ensureLoaded()) return;
        const p = this.audio.play();
        if (p && typeof p.then === 'function') {
            p.then(() => this.setPlayingUI(true)).catch((err) => {
                console.error('Audio play failed:', err);
                this.setPlayingUI(false);
                showToast('Lecture audio impossible', 'error');
            });
        } else {
            this.setPlayingUI(true);
        }
    },

    pause() {
        this.audio.pause();
        this.setPlayingUI(false);
    },

    togglePlay() {
        if (this.audio.paused) this.play();
        else this.pause();
    },

    nextSong() {
        if (this.songs.length === 0) return;
        const nextIndex = (this.currentIndex + 1) % this.songs.length;
        this.loadSong(nextIndex, true);
        this.play();
    },

    prevSong() {
        if (this.songs.length === 0) return;
        const prevIndex = (this.currentIndex - 1 + this.songs.length) % this.songs.length;
        this.loadSong(prevIndex, true);
        this.play();
    },

    toggleLoop() {
        this.isLooping = !this.isLooping;
        const btn = document.getElementById('music-btn-loop');
        if (btn) btn.classList.toggle('active', this.isLooping);
    },

    toggleVisibility() {
        this.isVisible = !this.isVisible;
        const player = document.getElementById('music-player');
        if (player) player.classList.toggle('hidden', !this.isVisible);
    },

    updateProgress() {
        if (!this.audio.duration) return;
        const pct = (this.audio.currentTime / this.audio.duration) * 100;
        const bar = document.getElementById('music-progress-bar');
        if (bar) bar.style.width = pct + '%';
    },

    seek(e) {
        if (!this.audio.duration) return;
        const container = document.getElementById('music-progress-container');
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const pct = Math.max(0, Math.min(1, clickX / rect.width));
        this.audio.currentTime = pct * this.audio.duration;
    },

    bindEvents() {
        document.getElementById('music-btn-play')?.addEventListener('click', () => this.togglePlay());
        document.getElementById('music-btn-next')?.addEventListener('click', () => this.nextSong());
        document.getElementById('music-btn-prev')?.addEventListener('click', () => this.prevSong());
        document.getElementById('music-btn-loop')?.addEventListener('click', () => this.toggleLoop());
        document.getElementById('music-btn-close')?.addEventListener('click', () => this.toggleVisibility());
        document.getElementById('music-progress-container')?.addEventListener('click', (e) => this.seek(e));
    }
};
