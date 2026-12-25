/**
 * Fully offline, synthesized sound effects and adaptive background pulse built
 * with the Web Audio API. No audio files, samples, remote assets or libraries.
 * The audio context is only created after a user gesture unlocks playback.
 */
const STORAGE_KEY = 'avengers-rush-audio-muted';

const THEME_SCALES = Object.freeze({
  title: { root: 55, notes: [0, 3, 5, 7, 10, 12, 10, 7], bpm: 92, wave: 'triangle' },
  asgard: { root: 65.41, notes: [0, 4, 7, 9, 12, 9, 7, 4], bpm: 108, wave: 'triangle' },
  ultron: { root: 49, notes: [0, 1, 5, 7, 8, 7, 5, 1], bpm: 118, wave: 'sawtooth' },
  maw: { root: 58.27, notes: [0, 3, 7, 10, 11, 10, 7, 3], bpm: 104, wave: 'sine' },
  thanos: { root: 43.65, notes: [0, 3, 5, 6, 7, 10, 7, 5], bpm: 112, wave: 'triangle' },
  doom: { root: 46.25, notes: [0, 1, 6, 7, 8, 7, 6, 1], bpm: 122, wave: 'sawtooth' },
});

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = this.readMutedPreference();
    this.unlocked = false;
    this.theme = 'title';
    this.musicTimer = null;
    this.nextNoteTime = 0;
    this.stepIndex = 0;
    this.noiseBuffer = null;
  }

  readMutedPreference() {
    try {
      return globalThis.localStorage?.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  writeMutedPreference() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Storage can be unavailable (private mode); audio still works in memory.
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.writeMutedPreference();
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  toggleMuted() {
    return this.setMuted(!this.muted);
  }

  /** Must be called from a user gesture handler. Safe to call repeatedly. */
  async unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch { /* ignore */ }
      }
      return true;
    }
    const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      this.ctx = new AudioContextClass();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.16;
      this.musicGain.connect(this.master);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.6;
      this.sfxGain.connect(this.master);

      this.noiseBuffer = this.createNoiseBuffer(1.2);
      this.unlocked = true;
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch { /* ignore */ }
      }
      return true;
    } catch {
      this.ctx = null;
      this.unlocked = false;
      return false;
    }
  }

  createNoiseBuffer(seconds = 1) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  tone({
    freq = 440, endFreq = null, type = 'sine', duration = 0.15, gain = 0.2,
    delay = 0, attack = 0.008, destination = null, detune = 0,
  } = {}) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    if (detune) osc.detune.setValueAtTime(detune, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env);
    env.connect(destination ?? this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  noise({
    duration = 0.18, gain = 0.2, filter = 'lowpass', freq = 1200, endFreq = null,
    q = 0.8, delay = 0, destination = null,
  } = {}) {
    if (!this.ctx || !this.unlocked || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filterNode = this.ctx.createBiquadFilter();
    filterNode.type = filter;
    filterNode.frequency.setValueAtTime(freq, now);
    filterNode.Q.value = q;
    if (endFreq !== null) {
      filterNode.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filterNode);
    filterNode.connect(env);
    env.connect(destination ?? this.sfxGain);
    source.start(now, Math.random() * 0.3);
    source.stop(now + duration + 0.03);
  }

  play(name) {
    if (!this.unlocked || !this.ctx) return;
    switch (name) {
      case 'uiMove':
        this.tone({ freq: 520, endFreq: 620, type: 'triangle', duration: 0.07, gain: 0.1 });
        break;
      case 'uiConfirm':
        this.tone({ freq: 420, type: 'triangle', duration: 0.1, gain: 0.14 });
        this.tone({ freq: 630, type: 'triangle', duration: 0.16, gain: 0.14, delay: 0.07 });
        this.tone({ freq: 840, type: 'sine', duration: 0.22, gain: 0.1, delay: 0.14 });
        break;
      case 'uiBack':
        this.tone({ freq: 400, endFreq: 280, type: 'triangle', duration: 0.12, gain: 0.1 });
        break;
      case 'playerAttack':
        this.noise({ duration: 0.08, gain: 0.12, filter: 'highpass', freq: 900 });
        this.tone({ freq: 240, endFreq: 120, type: 'square', duration: 0.08, gain: 0.08 });
        break;
      case 'playerSpecial':
        this.tone({ freq: 180, endFreq: 760, type: 'sawtooth', duration: 0.28, gain: 0.12 });
        this.noise({ duration: 0.3, gain: 0.16, filter: 'bandpass', freq: 600, endFreq: 2600, q: 1.2 });
        break;
      case 'repulsor':
        this.tone({ freq: 880, endFreq: 240, type: 'sawtooth', duration: 0.16, gain: 0.12 });
        this.tone({ freq: 1320, endFreq: 520, type: 'sine', duration: 0.12, gain: 0.08 });
        break;
      case 'unibeam':
        this.tone({ freq: 95, endFreq: 65, type: 'sawtooth', duration: 0.6, gain: 0.16 });
        this.tone({ freq: 520, endFreq: 1740, type: 'sine', duration: 0.45, gain: 0.14 });
        this.noise({ duration: 0.55, gain: 0.18, filter: 'bandpass', freq: 1800, q: 0.8 });
        break;
      case 'thunder':
        this.noise({ duration: 0.65, gain: 0.36, filter: 'lowpass', freq: 900, endFreq: 110 });
        this.tone({ freq: 70, endFreq: 34, type: 'sawtooth', duration: 0.5, gain: 0.2 });
        this.tone({ freq: 1400, endFreq: 260, type: 'square', duration: 0.16, gain: 0.08, delay: 0.02 });
        break;
      case 'shieldThrow':
        this.noise({ duration: 0.2, gain: 0.14, filter: 'bandpass', freq: 900, endFreq: 1700, q: 2 });
        this.tone({ freq: 620, endFreq: 760, type: 'triangle', duration: 0.2, gain: 0.08 });
        break;
      case 'gammaClap':
        this.noise({ duration: 0.42, gain: 0.38, filter: 'lowpass', freq: 700, endFreq: 90 });
        this.tone({ freq: 62, endFreq: 30, type: 'sine', duration: 0.45, gain: 0.32 });
        this.noise({ duration: 0.12, gain: 0.2, filter: 'highpass', freq: 1400, delay: 0.02 });
        break;
      case 'jump':
        this.tone({ freq: 210, endFreq: 480, type: 'sine', duration: 0.14, gain: 0.1 });
        break;
      case 'dodge':
        this.noise({ duration: 0.16, gain: 0.16, filter: 'bandpass', freq: 500, endFreq: 1900, q: 1.5 });
        break;
      case 'block':
        this.tone({ freq: 150, endFreq: 80, type: 'square', duration: 0.1, gain: 0.16 });
        this.noise({ duration: 0.09, gain: 0.14, filter: 'bandpass', freq: 780, q: 2.4 });
        break;
      case 'perfectBlock':
        this.tone({ freq: 880, type: 'triangle', duration: 0.22, gain: 0.17 });
        this.tone({ freq: 1320, type: 'sine', duration: 0.34, gain: 0.14, delay: 0.05 });
        this.noise({ duration: 0.16, gain: 0.18, filter: 'bandpass', freq: 1500, q: 2 });
        break;
      case 'perfectDodge':
        this.tone({ freq: 760, endFreq: 1520, type: 'sine', duration: 0.22, gain: 0.14 });
        this.tone({ freq: 1015, type: 'triangle', duration: 0.2, gain: 0.09, delay: 0.05 });
        break;
      case 'adaptation':
        this.tone({ freq: 523.25, type: 'triangle', duration: 0.18, gain: 0.12 });
        this.tone({ freq: 659.25, type: 'triangle', duration: 0.2, gain: 0.12, delay: 0.08 });
        this.tone({ freq: 783.99, type: 'triangle', duration: 0.32, gain: 0.13, delay: 0.16 });
        break;
      case 'playerHurt':
        this.tone({ freq: 180, endFreq: 68, type: 'sawtooth', duration: 0.22, gain: 0.2 });
        this.noise({ duration: 0.18, gain: 0.22, filter: 'lowpass', freq: 900, endFreq: 160 });
        break;
      case 'hit':
        this.noise({ duration: 0.07, gain: 0.18, filter: 'bandpass', freq: 1100, q: 1.1 });
        this.tone({ freq: 190, endFreq: 96, type: 'square', duration: 0.08, gain: 0.1 });
        break;
      case 'heavyHit':
        this.noise({ duration: 0.15, gain: 0.26, filter: 'lowpass', freq: 1400, endFreq: 240 });
        this.tone({ freq: 130, endFreq: 46, type: 'sawtooth', duration: 0.18, gain: 0.18 });
        break;
      case 'shieldPing':
        this.tone({ freq: 1250, endFreq: 900, type: 'sine', duration: 0.14, gain: 0.1 });
        this.tone({ freq: 1680, type: 'triangle', duration: 0.1, gain: 0.07, delay: 0.02 });
        break;
      case 'shieldBreak':
        this.noise({ duration: 0.55, gain: 0.3, filter: 'highpass', freq: 1800, endFreq: 280 });
        this.tone({ freq: 880, endFreq: 110, type: 'triangle', duration: 0.55, gain: 0.24 });
        this.tone({ freq: 440, endFreq: 80, type: 'sawtooth', duration: 0.55, gain: 0.16, delay: 0.04 });
        break;
      case 'shieldRestore':
        this.tone({ freq: 120, endFreq: 360, type: 'sine', duration: 0.3, gain: 0.15 });
        break;
      case 'teamCombo':
        this.noise({ duration: 0.3, gain: 0.28, filter: 'lowpass', freq: 1600, endFreq: 160 });
        this.tone({ freq: 392, type: 'triangle', duration: 0.2, gain: 0.14 });
        this.tone({ freq: 523.25, type: 'triangle', duration: 0.22, gain: 0.14, delay: 0.07 });
        this.tone({ freq: 783.99, type: 'triangle', duration: 0.4, gain: 0.15, delay: 0.14 });
        break;
      case 'comboReady':
        this.tone({ freq: 659.25, type: 'triangle', duration: 0.16, gain: 0.12 });
        this.tone({ freq: 987.77, type: 'triangle', duration: 0.28, gain: 0.11, delay: 0.09 });
        break;
      case 'aiPulse':
        this.tone({ freq: 740, endFreq: 980, type: 'sine', duration: 0.12, gain: 0.06 });
        break;
      case 'aiIntercept':
        this.tone({ freq: 1120, endFreq: 420, type: 'sawtooth', duration: 0.18, gain: 0.1 });
        this.noise({ duration: 0.12, gain: 0.12, filter: 'highpass', freq: 1600 });
        break;
      case 'enemyCast':
        this.tone({ freq: 320, endFreq: 620, type: 'sawtooth', duration: 0.18, gain: 0.1 });
        break;
      case 'enemyDash':
        this.noise({ duration: 0.22, gain: 0.18, filter: 'bandpass', freq: 320, endFreq: 1100, q: 1.4 });
        break;
      case 'enemySlam':
        this.noise({ duration: 0.34, gain: 0.3, filter: 'lowpass', freq: 560, endFreq: 80 });
        this.tone({ freq: 74, endFreq: 32, type: 'sine', duration: 0.34, gain: 0.24 });
        break;
      case 'enemyDefeat':
        this.noise({ duration: 0.45, gain: 0.28, filter: 'lowpass', freq: 1800, endFreq: 140 });
        this.tone({ freq: 300, endFreq: 52, type: 'sawtooth', duration: 0.42, gain: 0.15 });
        break;
      case 'stageClear':
        [392, 523.25, 659.25, 783.99].forEach((freq, i) => {
          this.tone({ freq, type: 'triangle', duration: 0.34, gain: 0.15, delay: i * 0.11 });
        });
        break;
      case 'tick':
        this.tone({ freq: 980, type: 'square', duration: 0.07, gain: 0.09 });
        break;
      case 'deny':
        this.tone({ freq: 150, endFreq: 110, type: 'square', duration: 0.12, gain: 0.08 });
        break;
      case 'victory':
        [261.63, 329.63, 392, 523.25, 659.25, 783.99].forEach((freq, i) => {
          this.tone({ freq, type: 'triangle', duration: 0.55, gain: 0.16, delay: i * 0.13 });
        });
        this.noise({ duration: 0.9, gain: 0.08, filter: 'highpass', freq: 2400, delay: 0.2 });
        break;
      case 'defeat':
        [220, 196, 164.81, 110].forEach((freq, i) => {
          this.tone({ freq, endFreq: freq * 0.86, type: 'sawtooth', duration: 0.5, gain: 0.13, delay: i * 0.2 });
        });
        break;
      default:
        break;
    }
  }

  setTheme(theme) {
    this.theme = THEME_SCALES[theme] ? theme : 'title';
  }

  startMusic(theme = this.theme) {
    this.setTheme(theme);
    if (!this.ctx || !this.unlocked) return;
    if (this.musicTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.stepIndex = 0;
    this.musicTimer = globalThis.setInterval(() => this.scheduleMusic(), 90);
  }

  stopMusic() {
    if (this.musicTimer) {
      globalThis.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  scheduleMusic() {
    if (!this.ctx || !this.unlocked) return;
    const scale = THEME_SCALES[this.theme] ?? THEME_SCALES.title;
    const stepDuration = 60 / scale.bpm / 2; // eighth notes
    while (this.nextNoteTime < this.ctx.currentTime + 0.32) {
      const step = this.stepIndex;
      const degree = scale.notes[step % scale.notes.length];
      const freq = scale.root * 2 * 2 ** (degree / 12);
      // Soft bass pulse on the beat.
      if (step % 2 === 0) {
        this.tone({
          freq: scale.root, type: 'sine', duration: stepDuration * 1.7, gain: 0.32,
          delay: Math.max(0, this.nextNoteTime - this.ctx.currentTime), attack: 0.03, destination: this.musicGain,
        });
      }
      // Arpeggio sparkle every other eighth.
      if (step % 2 === 1) {
        this.tone({
          freq: freq * 2, type: scale.wave, duration: stepDuration * 0.9, gain: 0.1,
          delay: Math.max(0, this.nextNoteTime - this.ctx.currentTime), attack: 0.02, destination: this.musicGain,
        });
      }
      // Sparse accent high note.
      if (step % 8 === 4) {
        this.tone({
          freq: freq * 4, type: 'triangle', duration: stepDuration * 1.4, gain: 0.07,
          delay: Math.max(0, this.nextNoteTime - this.ctx.currentTime), attack: 0.02, destination: this.musicGain,
        });
      }
      // Kick/tick pulse on downbeats.
      if (step % 4 === 0) {
        this.tone({
          freq: 86, endFreq: 42, type: 'sine', duration: 0.16, gain: 0.36,
          delay: Math.max(0, this.nextNoteTime - this.ctx.currentTime), destination: this.musicGain,
        });
      }
      if (step % 2 === 1) {
        this.noise({
          duration: 0.04, gain: 0.05, filter: 'highpass', freq: 5200,
          delay: Math.max(0, this.nextNoteTime - this.ctx.currentTime), destination: this.musicGain,
        });
      }
      this.stepIndex += 1;
      this.nextNoteTime += stepDuration;
    }
  }
}
