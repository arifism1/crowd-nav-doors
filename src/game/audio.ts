import { settings } from './settings';

/**
 * Code-synthesised audio (original, no samples): WebAudio oscillators and noise.
 * The context is created and resumed on the first user input (browser autoplay rules).
 */
type Sfx =
  | 'shoot'
  | 'hit'
  | 'death'
  | 'bigDeath'
  | 'slam'
  | 'open'
  | 'overheat'
  | 'build'
  | 'denied'
  | 'coreHit'
  | 'waveStart'
  | 'waveClear'
  | 'win'
  | 'lose'
  | 'click'
  | 'hover'
  | 'scrap'
  | 'thunk';

class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private lastPlay = new Map<Sfx, number>();
  muted = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicNext = 0;
  private musicIntensity = 0;

  /** Call from any user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < len; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        d[i] = (s / 4294967296) * 2 - 1;
      }
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : settings.master, t, 0.02);
    this.sfxBus.gain.setTargetAtTime(settings.sfx, t, 0.02);
    this.musicBus.gain.setTargetAtTime(settings.music * 0.55, t, 0.05);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolumes();
    return this.muted;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, bus?: GainNode): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, delay = 0, q = 1): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const bq = c.createBiquadFilter();
    bq.type = filter;
    bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t);
    bq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bq).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  play(name: Sfx): void {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    const minGap: Partial<Record<Sfx, number>> = { shoot: 0.045, hit: 0.03, death: 0.04, scrap: 0.05, hover: 0.05 };
    const last = this.lastPlay.get(name) ?? -1;
    if (now - last < (minGap[name] ?? 0)) return;
    this.lastPlay.set(name, now);
    const r = 1 + (Math.random() - 0.5) * 0.1;
    switch (name) {
      case 'shoot':
        this.tone('square', 900 * r, 300, 0.05, 0.05);
        this.burst(0.04, 0.08, 'highpass', 3000, 1500);
        break;
      case 'hit':
        this.burst(0.03, 0.05, 'bandpass', 2500 * r, 1200, 0, 3);
        break;
      case 'death':
        this.burst(0.22, 0.22, 'lowpass', 2400 * r, 200);
        this.tone('sine', 160 * r, 50, 0.18, 0.18);
        break;
      case 'bigDeath':
        this.burst(0.6, 0.35, 'lowpass', 1800, 80);
        this.tone('sine', 110, 30, 0.5, 0.35);
        break;
      case 'slam':
        this.tone('sine', 95, 38, 0.32, 0.5);
        this.burst(0.25, 0.3, 'bandpass', 900, 300, 0, 2);
        this.tone('square', 220, 180, 0.08, 0.06, 0.02);
        break;
      case 'open':
        this.burst(0.35, 0.12, 'bandpass', 400, 2400, 0, 1.5);
        this.tone('triangle', 300, 600, 0.2, 0.06);
        break;
      case 'overheat':
        this.tone('sawtooth', 880, 440, 0.25, 0.08);
        this.tone('sawtooth', 880, 440, 0.25, 0.08, 0.3);
        this.burst(0.5, 0.15, 'highpass', 4000, 2000);
        break;
      case 'build':
        this.tone('triangle', 520, 520, 0.07, 0.12);
        this.tone('triangle', 780, 780, 0.09, 0.12, 0.07);
        this.burst(0.08, 0.15, 'bandpass', 1500, 800, 0.02, 4);
        break;
      case 'denied':
        this.tone('square', 140, 120, 0.16, 0.08);
        break;
      case 'coreHit':
        this.tone('sine', 70, 30, 0.5, 0.6);
        this.burst(0.45, 0.25, 'lowpass', 1200, 60);
        this.tone('sawtooth', 600, 300, 0.25, 0.05, 0.05);
        break;
      case 'waveStart':
        this.tone('sawtooth', 220, 220, 0.5, 0.08);
        this.tone('sawtooth', 330, 330, 0.5, 0.05, 0.0);
        this.tone('sawtooth', 220, 180, 0.6, 0.08, 0.55);
        break;
      case 'waveClear':
        [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.12, i * 0.08));
        break;
      case 'win':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.35, 0.14, i * 0.12));
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => this.tone('sawtooth', f, f * 0.98, 0.4, 0.07, i * 0.18));
        break;
      case 'click':
        this.tone('triangle', 1200, 900, 0.05, 0.08);
        break;
      case 'hover':
        this.tone('sine', 1800, 1800, 0.03, 0.03);
        break;
      case 'thunk':
        this.tone('sine', 140, 45, 0.22, 0.45);
        this.burst(0.18, 0.25, 'lowpass', 900, 120);
        this.tone('square', 260, 200, 0.05, 0.05, 0.01);
        break;
      case 'scrap':
        this.tone('sine', 1400 * r, 2100, 0.06, 0.04);
        break;
    }
  }

  // ------------------------------------------------------------------ music
  // Procedural soundtrack with layers: a title pad, a game groove whose arpeggio and hats rise with
  // intensity, and a boss drum layer while brutes are on the field. Modes crossfade.
  private layers: Record<'title' | 'game' | 'arp' | 'hats' | 'boss', GainNode> | null = null;
  private mode: 'title' | 'game' = 'title';
  private boss = false;

  private ensureLayers(): void {
    if (!this.ctx || this.layers) return;
    const mk = (v: number) => {
      const g = this.ctx!.createGain();
      g.gain.value = v;
      g.connect(this.musicBus);
      return g;
    };
    this.layers = { title: mk(1), game: mk(0), arp: mk(0), hats: mk(0), boss: mk(0) };
  }

  private ramp(g: GainNode, v: number, tc = 0.4): void {
    if (this.ctx) g.gain.setTargetAtTime(v, this.ctx.currentTime, tc);
  }

  private applyLayers(): void {
    if (!this.layers) return;
    const game = this.mode === 'game';
    this.ramp(this.layers.title, game ? 0 : 1, 0.6);
    this.ramp(this.layers.game, game ? 1 : 0, 0.6);
    this.ramp(this.layers.arp, game ? Math.max(0, (this.musicIntensity - 0.3) * 1.4) : 0);
    this.ramp(this.layers.hats, game && this.musicIntensity > 0.6 ? 1 : 0);
    this.ramp(this.layers.boss, game && this.boss ? 1 : 0, 0.3);
  }

  startMusic(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    this.ensureLayers();
    this.applyLayers();
    this.musicNext = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 50);
  }

  setMode(m: 'title' | 'game'): void {
    this.mode = m;
    this.applyLayers();
  }

  setIntensity(v: number): void {
    if (Math.abs(v - this.musicIntensity) < 0.02) return;
    this.musicIntensity = v;
    this.applyLayers();
  }

  setBoss(b: boolean): void {
    if (b === this.boss) return;
    this.boss = b;
    this.applyLayers();
  }

  stopMusic(): void {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  private scheduleMusic(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.layers) return;
    const L = this.layers;
    const stepDur = 60 / 112 / 4; // 16th notes at 112 bpm
    const bass = [45, 45, 45, 48, 45, 45, 43, 43];
    const arp = [0, 7, 12, 15, 12, 7, 3, 7];
    const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);
    while (this.musicNext < this.ctx.currentTime + 0.2) {
      const s = this.musicStep++;
      const t = this.musicNext - this.ctx.currentTime;
      const bar = Math.floor(s / 16) % bass.length;
      const root = bass[bar];
      // Title pad: a soft minor chord per bar and a slow sparkle.
      if (s % 16 === 0) for (const iv of [0, 3, 7, 12]) this.tone('sine', midi(root + iv), midi(root + iv), stepDur * 15, 0.035, t, L.title);
      if (s % 4 === 2) this.tone('triangle', midi(root + 24 + arp[(s >> 2) % 8]), midi(root + 24 + arp[(s >> 2) % 8]), stepDur * 2, 0.018, t, L.title);
      // Game groove.
      if (s % 4 === 0) this.tone('sawtooth', midi(root - 12), midi(root - 12) * 0.99, stepDur * 3.2, 0.06, t, L.game);
      if (s % 2 === 0) this.tone('sine', midi(root), midi(root), stepDur * 1.5, 0.05, t, L.game);
      this.tone('triangle', midi(root + 24 + arp[s % 8]), midi(root + 24 + arp[s % 8]), stepDur * 0.9, 0.03, t, L.arp);
      if (s % 4 === 2) this.burstTo(0.05, 0.05, 'highpass', 7000, 5000, t, L.hats);
      // Boss layer: kick on the beat and a low tom answer.
      if (s % 4 === 0) this.tone('sine', 120, 40, 0.18, 0.22, t, L.boss);
      if (s % 16 === 14) this.tone('sine', 90, 60, 0.2, 0.12, t, L.boss);
      this.musicNext += stepDur;
    }
  }

  private burstTo(dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, delay: number, bus: GainNode): void {
    const c = this.ctx!;
    const tt = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const bq = c.createBiquadFilter();
    bq.type = filter;
    bq.frequency.setValueAtTime(f0, tt);
    bq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), tt + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, tt);
    g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
    src.connect(bq).connect(g).connect(bus);
    src.start(tt, Math.random() * 0.5);
    src.stop(tt + dur + 0.02);
  }
}

export const audio = new AudioManager();

/** Unlock audio on the first key or pointer input anywhere on the page. */
export function installAudioUnlock(): void {
  const go = () => {
    audio.unlock();
    audio.startMusic();
  };
  window.addEventListener('pointerdown', go);
  window.addEventListener('keydown', go);
}
