/** Tiny WebAudio synth for game SFX — no audio assets needed. */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  private ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return { ctx: this.ctx, master: this.master! };
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  private noiseBurst(dur: number, freq: number, gain: number, type: BiquadFilterType = 'lowpass') {
    if (this.muted) return;
    const { ctx, master } = this.ensure();
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.15), ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter).connect(g).connect(master);
    src.start();
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slide = 0) {
    if (this.muted) return;
    const { ctx, master } = this.ensure();
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide !== 0) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(master);
    o.start();
    o.stop(ctx.currentTime + dur);
  }

  shoot() {
    this.noiseBurst(0.18, 900, 0.5);
    this.tone(110, 0.16, 0.5, 'triangle', -60);
  }

  enemyShoot() {
    this.noiseBurst(0.14, 700, 0.25);
    this.tone(90, 0.12, 0.3, 'triangle', -40);
  }

  explosion(big: boolean) {
    this.noiseBurst(big ? 0.9 : 0.45, big ? 500 : 700, big ? 0.9 : 0.5);
    this.tone(big ? 55 : 70, big ? 0.7 : 0.35, 0.6, 'sine', -30);
  }

  hit() {
    this.tone(240, 0.1, 0.35, 'square', -120);
    this.noiseBurst(0.08, 2500, 0.2, 'highpass');
  }

  playerHit() {
    this.tone(160, 0.22, 0.5, 'sawtooth', -80);
    this.noiseBurst(0.2, 1200, 0.35);
  }

  wave() {
    this.tone(330, 0.14, 0.3, 'square');
    setTimeout(() => this.tone(440, 0.14, 0.3, 'square'), 140);
    setTimeout(() => this.tone(550, 0.22, 0.35, 'square'), 280);
  }

  pickup() {
    this.tone(660, 0.1, 0.3, 'sine');
    setTimeout(() => this.tone(990, 0.16, 0.3, 'sine'), 80);
  }

  /** shell ricochet — high metallic ping */
  ricochet() {
    this.tone(1750, 0.12, 0.32, 'square', -700);
    this.noiseBurst(0.09, 4200, 0.22, 'highpass');
    setTimeout(() => this.tone(1200, 0.08, 0.18, 'square', -400), 60);
  }

  /** module damaged — dull clank */
  moduleHit() {
    this.tone(320, 0.16, 0.45, 'square', -140);
    this.noiseBurst(0.14, 1600, 0.3);
    setTimeout(() => this.tone(210, 0.14, 0.3, 'square', -80), 110);
  }

  /** boss charge warning — low roar */
  bossCharge() {
    this.tone(140, 0.5, 0.5, 'sawtooth', 90);
    this.noiseBurst(0.45, 400, 0.35);
  }

  /** boss radial burst — two-tone alarm */
  bossBurst() {
    this.tone(520, 0.14, 0.4, 'square');
    setTimeout(() => this.tone(390, 0.2, 0.4, 'square'), 150);
  }

  /** kill streak — ascending ding, pitch climbs with the chain */
  streak(k: number) {
    const base = 620 + Math.min(k, 8) * 90;
    this.tone(base, 0.1, 0.35, 'sine');
    setTimeout(() => this.tone(base * 1.5, 0.16, 0.35, 'sine'), 90);
  }

  /** airstrike pickup — jet roar then a deep boom */
  airstrike() {
    this.noiseBurst(0.7, 900, 0.45, 'bandpass');
    setTimeout(() => {
      this.noiseBurst(0.8, 350, 0.7);
      this.tone(50, 0.7, 0.6, 'sine', -20);
    }, 500);
  }

  /** achievement unlocked — little fanfare */
  achievement() {
    this.tone(660, 0.1, 0.3, 'square');
    setTimeout(() => this.tone(880, 0.1, 0.3, 'square'), 100);
    setTimeout(() => this.tone(1320, 0.22, 0.35, 'square'), 200);
  }

  /** boss summon — low war horn */
  summon() {
    this.tone(180, 0.45, 0.45, 'sawtooth', 40);
    setTimeout(() => this.tone(220, 0.35, 0.4, 'sawtooth', 30), 220);
  }

  /** smoke screen — soft pop then hissing */
  smokePop() {
    this.tone(300, 0.1, 0.35, 'square', -120);
    setTimeout(() => this.noiseBurst(0.9, 2400, 0.16, 'bandpass'), 90);
  }

  powerup() {
    this.tone(520, 0.12, 0.35, 'square');
    setTimeout(() => this.tone(660, 0.12, 0.35, 'square'), 100);
    setTimeout(() => this.tone(880, 0.22, 0.4, 'square'), 200);
  }

  gameover() {
    this.tone(220, 0.4, 0.4, 'sawtooth', -60);
    setTimeout(() => this.tone(160, 0.5, 0.4, 'sawtooth', -50), 350);
    setTimeout(() => this.tone(100, 0.9, 0.45, 'sawtooth', -40), 750);
  }
}
