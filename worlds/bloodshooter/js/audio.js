// Synthesized sound effects via WebAudio — no audio files needed.
// Everything is generated so the game works offline / from a static server.

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
  }

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noiseBuffer(duration) {
    const len = Math.floor(this.ctx.sampleRate * duration);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _playNoise({ duration = 0.1, volume = 0.5, lowpass = 2000, pitchDrop = 0 }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(duration);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpass, t);
    if (pitchDrop > 0) filter.frequency.exponentialRampToValueAtTime(Math.max(60, lowpass - pitchDrop), t + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + duration);
  }

  _playTone({ freq = 440, freqEnd = null, duration = 0.15, volume = 0.3, type = 'sine' }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration);
  }

  shoot(weapon) {
    if (weapon === 'shotgun') {
      this._playNoise({ duration: 0.28, volume: 0.9, lowpass: 1400, pitchDrop: 1100 });
      this._playTone({ freq: 120, freqEnd: 40, duration: 0.2, volume: 0.5, type: 'triangle' });
    } else if (weapon === 'rifle') {
      this._playNoise({ duration: 0.09, volume: 0.45, lowpass: 3200, pitchDrop: 2400 });
    } else {
      this._playNoise({ duration: 0.12, volume: 0.6, lowpass: 2600, pitchDrop: 2000 });
    }
  }

  zombieHit() {
    this._playTone({ freq: 180 + Math.random() * 80, freqEnd: 90, duration: 0.08, volume: 0.18, type: 'sawtooth' });
  }

  zombieDie() {
    this._playTone({ freq: 140, freqEnd: 45, duration: 0.35, volume: 0.35, type: 'sawtooth' });
    this._playNoise({ duration: 0.25, volume: 0.25, lowpass: 700 });
  }

  playerHurt() {
    this._playTone({ freq: 220, freqEnd: 110, duration: 0.18, volume: 0.4, type: 'square' });
    this._playNoise({ duration: 0.15, volume: 0.3, lowpass: 900 });
  }

  reload() {
    this._playTone({ freq: 600, duration: 0.06, volume: 0.2, type: 'square' });
    setTimeout(() => this._playTone({ freq: 900, duration: 0.06, volume: 0.2, type: 'square' }), 180);
  }

  pickup() {
    this._playTone({ freq: 660, duration: 0.09, volume: 0.25, type: 'sine' });
    setTimeout(() => this._playTone({ freq: 990, duration: 0.12, volume: 0.25, type: 'sine' }), 90);
  }

  dash() {
    this._playNoise({ duration: 0.16, volume: 0.25, lowpass: 1800 });
  }

  waveStart() {
    this._playTone({ freq: 110, freqEnd: 55, duration: 0.6, volume: 0.5, type: 'sawtooth' });
    setTimeout(() => this._playTone({ freq: 165, freqEnd: 82, duration: 0.5, volume: 0.4, type: 'sawtooth' }), 200);
  }

  gameOver() {
    this._playTone({ freq: 220, freqEnd: 55, duration: 1.2, volume: 0.5, type: 'sawtooth' });
    this._playNoise({ duration: 1.0, volume: 0.3, lowpass: 500 });
  }
}
