// Synthesized audio for CRUOR — no audio assets, all WebAudio.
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
      this.master.gain.value = 0.3;
      this.master.connect(this.ctx.destination);
    } catch { this.ctx = null; }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  _noise(duration) {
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
    src.buffer = this._noise(duration);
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
      this._playNoise({ duration: 0.3, volume: 0.9, lowpass: 1300, pitchDrop: 1000 });
      this._playTone({ freq: 110, freqEnd: 38, duration: 0.22, volume: 0.5, type: 'triangle' });
    } else if (weapon === 'rifle') {
      this._playNoise({ duration: 0.09, volume: 0.42, lowpass: 3000, pitchDrop: 2300 });
    } else {
      this._playNoise({ duration: 0.12, volume: 0.58, lowpass: 2500, pitchDrop: 1900 });
    }
  }

  zombieHit() { this._playTone({ freq: 170 + Math.random() * 90, freqEnd: 88, duration: 0.08, volume: 0.16, type: 'sawtooth' }); }
  zombieDie() {
    this._playTone({ freq: 130, freqEnd: 42, duration: 0.36, volume: 0.32, type: 'sawtooth' });
    this._playNoise({ duration: 0.26, volume: 0.22, lowpass: 650 });
  }
  playerHurt() {
    this._playTone({ freq: 210, freqEnd: 105, duration: 0.18, volume: 0.38, type: 'square' });
    this._playNoise({ duration: 0.14, volume: 0.26, lowpass: 850 });
  }
  reload() {
    this._playTone({ freq: 620, duration: 0.06, volume: 0.18, type: 'square' });
    setTimeout(() => this._playTone({ freq: 900, duration: 0.06, volume: 0.18, type: 'square' }), 170);
  }
  pickup() {
    this._playTone({ freq: 660, duration: 0.09, volume: 0.24, type: 'sine' });
    setTimeout(() => this._playTone({ freq: 990, duration: 0.12, volume: 0.24, type: 'sine' }), 90);
  }
  dash() { this._playNoise({ duration: 0.16, volume: 0.22, lowpass: 1700 }); }
  waveStart() {
    this._playTone({ freq: 105, freqEnd: 52, duration: 0.6, volume: 0.5, type: 'sawtooth' });
    setTimeout(() => this._playTone({ freq: 158, freqEnd: 79, duration: 0.5, volume: 0.4, type: 'sawtooth' }), 200);
  }
  gameOver() {
    this._playTone({ freq: 200, freqEnd: 50, duration: 1.2, volume: 0.5, type: 'sawtooth' });
    this._playNoise({ duration: 1.0, volume: 0.28, lowpass: 480 });
  }
}
