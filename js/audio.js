// Звуковой движок на базе Web Audio API с кнопкой отключения и регулировкой громкости
class DroneAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.motorOsc1 = null;
    this.motorOsc2 = null;
    this.motorGain = null;
    this.windGain = null;
    this.isMuted = false;
    this.volume = 0.45;
    this.initialized = false;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Синтез звука бесколлекторных моторов
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;

    this.motorOsc1 = this.ctx.createOscillator();
    this.motorOsc1.type = 'sawtooth';
    this.motorOsc1.frequency.value = 110;

    this.motorOsc2 = this.ctx.createOscillator();
    this.motorOsc2.type = 'triangle';
    this.motorOsc2.frequency.value = 223;

    this.motorOsc1.connect(filter);
    this.motorOsc2.connect(filter);
    filter.connect(this.motorGain);
    this.motorGain.connect(this.masterGain);

    this.motorOsc1.start();
    this.motorOsc2.start();

    // Синтез ветра (белый шум через фильтр)
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;

    noiseSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    noiseSrc.start();

    this.initialized = true;
  }

  resume() {
    if (!this.initialized) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setMuted(muted) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  updateFlight(isFlying, throttleNorm, speedNorm, windSpeed) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!isFlying) {
      this.motorGain.gain.setTargetAtTime(0, now, 0.1);
      this.windGain.gain.setTargetAtTime(0, now, 0.15);
      return;
    }

    const baseFreq = 95 + throttleNorm * 115 + speedNorm * 45;
    this.motorOsc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.motorOsc2.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.06);
    this.motorGain.gain.setTargetAtTime(0.06 + throttleNorm * 0.09, now, 0.08);

    const windLevel = Math.min(0.14, (windSpeed / 20) * 0.08 + speedNorm * 0.05);
    this.windGain.gain.setTargetAtTime(windLevel, now, 0.12);
  }

  playTone(freq, duration = 0.12, type = 'sine', gainVal = 0.12) {
    this.resume();
    if (!this.initialized || !this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  playPing() {
    this.playTone(980, 0.09, 'sine', 0.1);
    setTimeout(() => this.playTone(1320, 0.14, 'sine', 0.1), 80);
  }

  playAlert() {
    this.playTone(440, 0.12, 'square', 0.08);
    setTimeout(() => this.playTone(340, 0.16, 'square', 0.08), 140);
  }

  playDrop() {
    this.playTone(620, 0.08, 'triangle', 0.12);
    setTimeout(() => this.playTone(310, 0.18, 'triangle', 0.1), 70);
  }

  playSiren() {
    this.playTone(880, 0.18, 'sawtooth', 0.14);
    setTimeout(() => this.playTone(1180, 0.18, 'sawtooth', 0.14), 190);
    setTimeout(() => this.playTone(880, 0.22, 'sawtooth', 0.14), 380);
  }
}

window.droneAudio = new DroneAudioEngine();
