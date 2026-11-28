// ---------------------------------------------------------------------------
// audio.js — all sound, synthesised with the Web Audio API so the game stays a
// handful of static files with no media downloads.
// One job: make noise for mining, building, crystals, crumbles and the end.
// ---------------------------------------------------------------------------

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = true;
  }

  // Browsers only allow audio after a gesture, so this is called from the
  // first click / key press.
  ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) {
        this.enabled = false;
        return null;
      }
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  noise() {
    if (!this.noiseBuffer) {
      const ctx = this.ensure();
      if (!ctx) return null;
      const length = Math.floor(ctx.sampleRate * 1.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  tone({ freq = 220, endFreq = freq, type = 'sine', gain = 0.3, attack = 0.005, decay = 0.2, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + attack + decay);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + attack + decay + 0.02);
  }

  burst({ gain = 0.3, duration = 0.18, freq = 900, endFreq = 300, q = 1.2, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx) return;
    const buffer = this.noise();
    if (!buffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), t0 + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.05);
  }

  mine() {
    this.burst({ gain: 0.28, duration: 0.12, freq: 1300, endFreq: 420 });
    this.tone({ freq: 150, endFreq: 80, type: 'triangle', gain: 0.16, decay: 0.1 });
  }

  place() {
    this.tone({ freq: 340, endFreq: 190, type: 'square', gain: 0.09, decay: 0.07 });
    this.burst({ gain: 0.1, duration: 0.05, freq: 2400, endFreq: 900, q: 2 });
  }

  jump() {
    this.tone({ freq: 210, endFreq: 320, type: 'sine', gain: 0.06, decay: 0.09 });
  }

  crystal() {
    const notes = [880, 1108, 1320, 1760];
    notes.forEach((f, i) => {
      this.tone({ freq: f, type: 'sine', gain: 0.13, decay: 0.4, delay: i * 0.055 });
    });
  }

  crumble() {
    this.burst({ gain: 0.45, duration: 0.7, freq: 1500, endFreq: 160, q: 0.8 });
    this.tone({ freq: 70, endFreq: 34, type: 'sine', gain: 0.3, decay: 0.6 });
    for (let i = 0; i < 5; i++) {
      this.burst({ gain: 0.12, duration: 0.09, freq: 700 + Math.random() * 900, endFreq: 200, delay: 0.05 + i * 0.1 });
    }
  }

  win() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', gain: 0.18, decay: 0.5, delay: i * 0.13 });
    });
  }

  lose() {
    this.tone({ freq: 220, endFreq: 55, type: 'sawtooth', gain: 0.2, decay: 0.9 });
    this.burst({ gain: 0.2, duration: 0.8, freq: 500, endFreq: 80 });
  }
}
