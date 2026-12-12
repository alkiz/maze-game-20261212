// Lentera's sounds are all synthesised with WebAudio: no audio files,
// just a lantern-lit garden of soft ticks, chimes and wooden creaks.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.ambientNodes = null;
  }

  /** Create the context on the first user gesture, as browsers require. */
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
    if (!on) this.stopAmbient();
  }

  /** One enveloped oscillator note. */
  tone(freq, { type = 'sine', dur = 0.15, gain = 0.2, delay = 0, slideTo = null } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** A short filtered noise puff: footsteps on gravel, hedge rustles. */
  noise({ dur = 0.07, gain = 0.08, delay = 0, freq = 900 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.8;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  step() {
    this.noise({ dur: 0.05, gain: 0.045, freq: 620 + Math.random() * 240 });
  }

  bump() {
    this.tone(96, { type: 'triangle', dur: 0.12, gain: 0.16, slideTo: 64 });
    this.noise({ dur: 0.09, gain: 0.05, freq: 380 });
  }

  firefly(combo) {
    const scale = [880, 1046.5, 1174.7, 1318.5, 1568, 1760];
    const note = scale[Math.min(combo, scale.length - 1)];
    this.tone(note, { dur: 0.32, gain: 0.14 });
    this.tone(note * 2, { dur: 0.2, gain: 0.05, delay: 0.02 });
  }

  keyPickup() {
    [659.3, 880, 1318.5].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.28, gain: 0.15, delay: i * 0.09 }));
    this.noise({ dur: 0.06, gain: 0.05, freq: 3200, delay: 0.02 });
  }

  lockedRattle() {
    this.tone(220, { type: 'square', dur: 0.06, gain: 0.05 });
    this.tone(185, { type: 'square', dur: 0.08, gain: 0.05, delay: 0.09 });
    this.noise({ dur: 0.05, gain: 0.06, freq: 2400 });
    this.noise({ dur: 0.05, gain: 0.06, freq: 2100, delay: 0.1 });
  }

  gateOpen() {
    // A wooden creak, then the lock's happy clunk.
    this.tone(140, { type: 'sawtooth', dur: 0.55, gain: 0.05, slideTo: 210 });
    this.noise({ dur: 0.4, gain: 0.035, freq: 500 });
    this.tone(392, { type: 'triangle', dur: 0.3, gain: 0.16, delay: 0.42 });
    this.tone(587.3, { type: 'triangle', dur: 0.42, gain: 0.16, delay: 0.56 });
  }

  levelDone() {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.4, gain: 0.16, delay: i * 0.13 }));
  }

  victory() {
    [523.3, 659.3, 784, 1046.5, 784, 1046.5, 1318.5].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.5, gain: 0.16, delay: i * 0.16 }));
  }

  click() {
    this.tone(740, { type: 'triangle', dur: 0.07, gain: 0.08 });
  }

  /** A barely-there night pad under the walk; crickets are left to chance. */
  startAmbient() {
    if (!this.ctx || !this.enabled || this.ambientNodes) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.028, this.ctx.currentTime + 2.5);
    const oscs = [196, 293.7, 392].map((f) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      osc.connect(gain);
      osc.start();
      return osc;
    });
    gain.connect(this.master);
    this.ambientNodes = { gain, oscs };
  }

  stopAmbient() {
    if (!this.ambientNodes) return;
    const { gain, oscs } = this.ambientNodes;
    this.ambientNodes = null;
    gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
    setTimeout(() => oscs.forEach((o) => o.stop()), 600);
  }
}
