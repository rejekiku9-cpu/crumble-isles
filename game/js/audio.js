// Every sound in the isles is synthesised with WebAudio: no audio files, no network.
// The kit starts on the first click (browsers require a gesture), then runs a quiet
// ambient pad underneath the one-shot place, break, crumble and crystal sounds.

const MASTER_LEVEL = 0.7;

export class AudioKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.ambientStarted = false;
  }

  start() {
    if (this.ctx) {
      this.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
    this.master.connect(this.ctx.destination);
    this.noiseBuffer = this.createNoise(2);
    this.startAmbient();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  createNoise(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.6 + white * 0.4;
      data[i] = last;
    }
    return buffer;
  }

  noiseBurst(time, duration, filterType, frequency, gainLevel, rate) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = rate || 1;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainLevel, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(time);
    source.stop(time + duration + 0.02);
    return { source, filter, gain };
  }

  tone(time, type, fromHz, toHz, duration, gainLevel) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), time + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(gainLevel, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  place() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'triangle', 210, 120, 0.12, 0.16);
    this.noiseBurst(t, 0.06, 'bandpass', 1100, 0.12, 1.4);
  }

  breakBlock() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, 0.2, 'bandpass', 1500, 0.22, 1.0);
    this.noiseBurst(t, 0.09, 'highpass', 2600, 0.1, 1.3);
    this.tone(t, 'square', 130, 60, 0.13, 0.1);
  }

  crumble() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, 0.12, 'highpass', 3200, 0.2, 1.6);
    this.noiseBurst(t + 0.02, 0.09, 'bandpass', 1800, 0.16, 1.2);
    this.noiseBurst(t, 1.6, 'lowpass', 280, 0.5, 0.55);
    this.noiseBurst(t + 0.05, 0.9, 'lowpass', 110, 0.42, 0.4);
    this.tone(t, 'sine', 68, 32, 1.3, 0.22);
  }

  chime() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [1046.5, 1568.0, 2093.0];
    notes.forEach((hz, index) => {
      const start = t + index * 0.07;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, start);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.13, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + 0.8);
    });
  }

  fall() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 320, 55, 0.9, 0.24);
    this.noiseBurst(t, 0.7, 'lowpass', 500, 0.2, 0.7);
  }

  startAmbient() {
    if (this.ambientStarted || !this.ctx) return;
    this.ambientStarted = true;
    const t = this.ctx.currentTime;

    const padGain = this.ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, t);
    padGain.gain.exponentialRampToValueAtTime(0.05, t + 3);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, t);
    filter.Q.value = 0.6;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = 190;
    lfo.connect(lfoDepth);
    lfoDepth.connect(filter.frequency);
    lfo.start(t);

    [55, 82.41, 110.3].forEach((hz, index) => {
      const osc = this.ctx.createOscillator();
      osc.type = index === 2 ? 'sine' : 'triangle';
      osc.frequency.value = hz;
      osc.detune.value = index * 4 - 4;
      const voiceGain = this.ctx.createGain();
      voiceGain.gain.value = index === 0 ? 0.5 : 0.28;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start(t);
    });

    filter.connect(padGain);
    padGain.connect(this.master);

    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 620;
    windFilter.Q.value = 0.4;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.016;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.master);
    wind.start(t);
  }
}
