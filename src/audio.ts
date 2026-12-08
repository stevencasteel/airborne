import { W } from './config.js';
import type { Game } from './game.js';
import type { GameEvent } from './types.js';

// Fully procedural Web Audio: no sample files. Every one-shot gets a proper
// attack/decay envelope, explosions are layered filtered noise + sub drop,
// and continuous engine loops pan to the average position of their units.

type LoopName = 'heli' | 'transport' | 'jet' | 'tank' | 'wind';
interface Loop { gain: GainNode; pan: StereoPannerNode; }

const panFor = (x: number | undefined) => x === undefined ? 0 : Math.max(-0.9, Math.min(0.9, (x / W) * 2 - 1));

export class AudioManager {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  sfx: GainNode | null = null;
  noise: AudioBuffer | null = null;
  loops = new Map<LoopName, Loop>();
  muted = false;
  suspended = false;
  voices = 0;

  async unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        this.ctx = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
        const master = ctx.createGain(); master.gain.value = 0;
        const sfx = ctx.createGain(); sfx.gain.value = 1;
        sfx.connect(master); master.connect(comp); comp.connect(ctx.destination);
        this.master = master; this.sfx = sfx;
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf;
        this.makeLoops();
        this.rampMaster();
      } catch { return; }
    }
    try { if (this.ctx.state === 'suspended' && !this.suspended) await this.ctx.resume(); } catch { /* ignore */ }
  }

  toggle() { this.muted = !this.muted; this.rampMaster(); return this.muted; }
  setSuspended(v: boolean) {
    this.suspended = v; this.rampMaster();
    if (!this.ctx) return;
    if (v) { setTimeout(() => { if (this.suspended) void this.ctx?.suspend(); }, 120); }
    else void this.ctx.resume();
  }
  private rampMaster() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.muted || this.suspended ? 0 : 0.5, now, 0.04);
  }

  private noiseSource() {
    const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = true;
    s.loopStart = Math.random(); s.loopEnd = s.loopStart + 0.9; return s;
  }

  private makeLoops() {
    const ctx = this.ctx!, out = this.master!;
    const mk = (name: LoopName, build: (g: GainNode) => void) => {
      const gain = ctx.createGain(), pan = ctx.createStereoPanner();
      gain.gain.value = 0; gain.connect(pan); pan.connect(out);
      build(gain);
      this.loops.set(name, { gain, pan });
    };
    // Helicopter: band-passed noise chopped by a 13 Hz LFO -> whop-whop-whop.
    mk('heli', g => {
      const n = this.noiseSource(), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 340; f.Q.value = 1.2;
      const chop = ctx.createGain(); chop.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 13; const depth = ctx.createGain(); depth.gain.value = 0.5;
      lfo.connect(depth); depth.connect(chop.gain);
      const thump = ctx.createOscillator(); thump.type = 'sine'; thump.frequency.value = 52; const tg = ctx.createGain(); tg.gain.value = 0.35;
      thump.connect(tg); tg.connect(chop);
      n.connect(f); f.connect(chop); chop.connect(g); n.start(); lfo.start(); thump.start();
    });
    // Transport: twin droning props, slightly detuned.
    mk('transport', g => {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      for (const hz of [74, 77.5]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(); }
      f.connect(g);
    });
    // Jet: roaring high-passed noise.
    mk('jet', g => {
      const n = this.noiseSource(), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.6;
      n.connect(f); f.connect(g); n.start();
    });
    // Tank: low rumble + clanky tread tick.
    mk('tank', g => {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 34; o.connect(f);
      const n = this.noiseSource(); const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 220; n.connect(nf); nf.connect(f);
      o.start(); n.start(); f.connect(g);
    });
    // Desert wind bed so silence never feels dead.
    mk('wind', g => {
      const n = this.noiseSource(), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 0.4;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const d = ctx.createGain(); d.gain.value = 260; lfo.connect(d); d.connect(f.frequency);
      n.connect(f); f.connect(g); n.start(); lfo.start();
    });
  }

  updateContinuous(g: Game) {
    if (!this.ctx) return;
    let hc = 0, hx = 0, tc = 0, tx = 0, jc = 0, jx = 0, kc = 0, kx = 0;
    for (const a of g.aircraft) {
      if (!a.alive) continue;
      if (a.kind === 'helicopter' && a.state !== 'dying') { hc++; hx += a.x; }
      else if (a.kind === 'transport' && a.state !== 'dying') { tc++; tx += a.x; }
      else if (a.kind === 'jet' && a.state === 'flying') { jc++; jx += a.x; }
    }
    for (const t of g.tanks) {
      if (t.alive && t.state === 'driving' && Math.abs(t.vx) > 1) { kc++; kx += t.x; }
    }
    const lvl = (n: number, base: number) => n === 0 ? 0 : base * Math.min(1.6, 0.8 + n * 0.25);
    this.setLoop('heli', hc ? hx / hc : undefined, lvl(hc, 0.16));
    this.setLoop('transport', tc ? tx / tc : undefined, lvl(tc, 0.07));
    this.setLoop('jet', jc ? jx / jc : undefined, lvl(jc, 0.22));
    this.setLoop('tank', kc ? kx / kc : undefined, lvl(kc, 0.12));
    this.setLoop('wind', W / 2, g.status === 'relief' ? 0.02 : 0.05);
  }
  private setLoop(name: LoopName, x: number | undefined, gain: number) {
    const l = this.loops.get(name); if (!l || !this.ctx) return;
    const now = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(gain, now, 0.12);
    if (x !== undefined) l.pan.pan.setTargetAtTime(panFor(x), now, 0.15);
  }

  handle(events: GameEvent[]) { for (const e of events) this.play(e); }

  // ---- synthesis helpers ---------------------------------------------------
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  private out(x: number | undefined) {
    const ctx = this.ctx!, p = ctx.createStereoPanner(); p.pan.value = panFor(x); p.connect(this.sfx!); return p;
  }
  private tone(x: number | undefined, type: OscillatorType, f0: number, f1: number, peak: number, dur: number, delay = 0) {
    const ctx = this.ctx!, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(), p = this.out(x);
    g.gain.value = 0.0001;
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    o.connect(g); g.connect(p); this.env(g, t, peak, 0.005, dur);
    o.start(t); o.stop(t + dur + 0.05); this.track(o, [g, p]);
  }
  private burst(x: number | undefined, type: BiquadFilterType, f0: number, f1: number, q: number, peak: number, dur: number, delay = 0) {
    const ctx = this.ctx!, t = ctx.currentTime + delay, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = this.out(x);
    g.gain.value = 0.0001;
    n.buffer = this.noise; n.loop = true; n.loopStart = 0; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    n.connect(f); f.connect(g); g.connect(p); this.env(g, t, peak, 0.003, dur);
    n.start(t, Math.random()); n.stop(t + dur + 0.05); this.track(n, [f, g, p]);
  }
  private track(src: AudioScheduledSourceNode, nodes: AudioNode[]) {
    this.voices++;
    src.onended = () => { try { src.disconnect(); for (const n of nodes) n.disconnect(); } catch { /* ignore */ } this.voices = Math.max(0, this.voices - 1); };
  }
  private explosion(x: number | undefined, size: number, delay = 0) {
    this.burst(x, 'lowpass', 2400 * Math.min(1.4, size), 90, 0.7, 0.55 * Math.min(1.3, 0.6 + size * 0.3), 0.35 + size * 0.28, delay);
    this.tone(x, 'sine', 120, 30, 0.6 * Math.min(1.2, 0.5 + size * 0.35), 0.3 + size * 0.2, delay);
    if (size > 1.2) this.burst(x, 'bandpass', 600, 180, 1.4, 0.2, 0.9, delay + 0.06);
  }

  private play(e: GameEvent) {
    if (!this.ctx || !this.sfx || this.voices > 48) return;
    const x = e.x, s = e.strength ?? 1;
    switch (e.type) {
      case 'aaShot':
        this.burst(x, 'highpass', 2600, 900, 0.8, 0.22, 0.07);
        this.tone(x, 'square', 240, 90, 0.08, 0.06);
        if (s > 0.72) this.tone(x, 'triangle', 1900, 1700, 0.05, 0.03, 0.02); // heat warning tick
        break;
      case 'mortarShot':
        this.tone(x, 'sine', 160, 48, 0.55, 0.22);
        this.burst(x, 'lowpass', 900, 200, 0.8, 0.3, 0.16);
        break;
      case 'mortarWhistle': this.tone(x, 'sine', 1400, 520, 0.035, 0.5); break;
      case 'overheat':
        this.burst(x, 'highpass', 4000, 2500, 0.5, 0.12, 0.6);
        this.tone(x, 'sawtooth', 220, 110, 0.08, 0.3);
        break;
      case 'vented': this.tone(x, 'triangle', 660, 990, 0.06, 0.09); break;
      case 'hotSwapVent':
        this.burst(x, 'highpass', 3200, 1600, 0.7, 0.18, 0.14);
        this.tone(x, 'triangle', 1100, 1500, 0.07, 0.04);
        break;
      case 'ricochet': this.tone(x, 'triangle', 2200, 900, 0.06, 0.12); break;
      case 'canopyCut': this.burst(x, 'bandpass', 2400, 1200, 3, 0.18, 0.08); this.tone(x, 'triangle', 700, 300, 0.06, 0.12); break;
      case 'trooperDown': this.tone(x, 'square', 300, 140, 0.04, 0.06); break;
      case 'splat': this.burst(x, 'lowpass', 600, 120, 0.8, 0.22, 0.12); break;
      case 'crush':
        this.tone(x, 'sine', 95, 34, 0.45, 0.18);
        this.burst(x, 'lowpass', 480, 110, 0.9, 0.28, 0.14);
        break;
      case 'officerWhistle':
        this.tone(x, 'triangle', 2300, 2600, 0.07, 0.09);
        this.tone(x, 'triangle', 2500, 2100, 0.07, 0.11, 0.09);
        break;
      case 'airMineDrop':
        this.tone(x, 'sine', 1320, 1240, 0.08, 0.16);
        this.tone(x, 'sine', 880, 820, 0.05, 0.22, 0.18);
        break;
      case 'vehicleHit': this.burst(x, 'bandpass', 1800, 700, 2, 0.2, 0.1); this.tone(x, 'square', 180, 120, 0.06, 0.08); break;
      case 'vehicleDestroyed': this.explosion(x, s); break;
      case 'impact': this.explosion(x, s * 0.7); break;
      case 'tankLock':
        this.tone(x, 'triangle', 760, 920, 0.06, 0.09);
        this.tone(x, 'triangle', 920, 1140, 0.07, 0.1, 0.18);
        break;
      case 'tankFire': this.tone(x, 'sine', 130, 40, 0.5, 0.25); this.burst(x, 'lowpass', 1800, 150, 0.8, 0.35, 0.22); break;
      case 'transportDrop': this.tone(x, 'sine', 110, 80, 0.12, 0.3); this.burst(x, 'bandpass', 500, 300, 2, 0.06, 0.4); break;
      case 'jetWarning':
        for (let i = 0; i < 3; i++) this.tone(x, 'square', 1046, 1046, 0.06, 0.08, i * 0.14);
        break;
      case 'missileRelease': this.burst(x, 'bandpass', 900, 3000, 1.2, 0.2, 0.5); break;
      case 'banzaiWarning': for (let i = 0; i < 2; i++) this.tone(x, 'square', 392, 392, 0.07, 0.1, i * 0.16); break;
      case 'bunkerHit': this.explosion(x, 2); this.tone(x, 'sawtooth', 90, 40, 0.18, 0.5); break;
      case 'bunkerDestroyed': this.explosion(x, 3); this.explosion(x, 2.5, 0.14); break;
      case 'commandoWarning': for (let i = 0; i < 4; i++) this.tone(x, 'square', 587, 587, 0.06, 0.06, i * 0.1); break;
      case 'relief': {
        // Triumphant brass-ish arpeggio: C - E - G - C, with a low pedal.
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => { this.tone(W / 2, 'sawtooth', f, f, 0.05, 0.5, i * 0.16); this.tone(W / 2, 'triangle', f, f, 0.08, 0.6, i * 0.16); });
        this.tone(W / 2, 'triangle', 130.8, 130.8, 0.12, 1.6, 0);
        break;
      }
      case 'friendlyJet': this.burst(x, 'bandpass', 600, 2400, 0.8, 0.3, 1.2); break;
      case 'lost': this.tone(W / 2, 'sawtooth', 220, 55, 0.1, 1.4); break;
      default: break;
    }
  }
}
