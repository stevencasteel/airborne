import {
  BUNKER, BUNKER_RADIUS, COLORS, FIXED_DT, GAMEPLAY_SEED, GROUND_Y, KNOLL_FOOT_X, LIMITS, MISSION_SECONDS, MORTAR_ORIGIN, PHASE_TIME, PHASES,
  PIVOT, RALLY_X, RIBBONS, SCHEDULE, TANK_SLOTS, UNITS, W, WEAPONS, groundAt
} from './config.js';
import { clamp, dist2, lerp, norm, sweptHit, turnToward } from './collision.js';
import { Rng } from './rng.js';
import type {
  AAShell, Aircraft, AirMine, BanzaiGroup, Decal, EnemyProjectile, Explosion, FriendlyJet, GameEvent, HeatState, Helicopter, InputState, Jet,
  MortarShell, Particle, ReliefRocket, RibbonId, SpawnEventState, Status, Tank, Transport, Trooper, WeaponMode
} from './types.js';

const TAU = Math.PI * 2;
const deg = (v: number) => v * Math.PI / 180;
const RIBBON_STORAGE_KEY = 'airborne.ribbons.v1';

export class Game {
  elapsed = 0;
  status: Status = 'active';
  statusTimer = 0;
  integrity = 3;
  spawnProtection = 1.2;
  damageGrace = 0;
  weapon: WeaponMode = 'aa';
  aaHeat: HeatState = { value: 0, overheated: false, lock: 0, cooldown: 0 };
  mortarHeat: HeatState = { value: 0, overheated: false, lock: 0, cooldown: 0 };
  aimAngle = deg(30);
  aimDelta = 0;
  mortarTargetX = 520;
  switchAnim = 0;          // 0 = AA station, 1 = mortar station (gunner slides between)
  aaRecoil = 0;
  mortarRecoil = 0;
  muzzleFlash = 0;
  fireBuffer = 0;
  ventFlash = 0;
  hitMarker = 0;
  hitMarkerColor: string = COLORS.fireCore;
  nextId = 1;
  seed = GAMEPLAY_SEED;
  private readonly seedProvider: (() => number) | undefined;
  rng = new Rng(GAMEPLAY_SEED);
  fx = new Rng(0xA17B0A);
  schedule: SpawnEventState[] = [];
  aircraft: Aircraft[] = [];
  troopers: Trooper[] = [];
  tanks: Tank[] = [];
  mines: AirMine[] = [];
  aaShells: AAShell[] = [];
  mortarShells: MortarShell[] = [];
  enemyProjectiles: EnemyProjectile[] = [];
  banzai: BanzaiGroup[] = [];
  explosions: Explosion[] = [];
  particles: Particle[] = [];
  decals: Decal[] = [];
  friendlies: FriendlyJet[] = [];
  rockets: ReliefRocket[] = [];
  events: GameEvent[] = [];
  hintElapsed = 0;
  hintReplay = false;
  hintAimed = false;
  hintFired = false;
  hintSwitched = false;
  caption = '';
  captionSub = '';
  captionTimer = 0;
  captionsShown = new Set<string>();
  phaseIndex = -1;
  shake = 0;
  shakePhase = 0;
  flash = 0;
  flashColor: string = COLORS.fireCore;
  hitStop = 0;
  damageVignette = 0;
  heldFor = 0;
  lastInput: InputState = { mouse: { x: 520, y: 220 }, fireHeld: false, focused: true };
  initialMouse: { x: number; y: number } | null = null;
  pendingDamage: Array<'missile' | 'tank' | 'banzai' | 'commando'> = [];
  reliefPhase = 0;
  reliefBannerAt = 0;
  christmas = false;
  didDominoOrCrush = false;
  hotSwapVents = 0;
  everOverheated = false;
  downedLoadedTransport = false;
  interceptedMissile = false;
  earnedRibbons: RibbonId[] = [];
  unlockedRibbons = new Set<RibbonId>();

  constructor(seedProvider?: () => number) {
    this.seedProvider = seedProvider;
    this.unlockedRibbons = this.loadRibbons();
    this.reset();
  }

  private loadRibbons(): Set<RibbonId> {
    const out = new Set<RibbonId>();
    try {
      const raw = globalThis.localStorage?.getItem(RIBBON_STORAGE_KEY);
      if (!raw) return out;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return out;
      const valid = new Set<string>(RIBBONS.map(r => r.id));
      for (const id of parsed) if (typeof id === 'string' && valid.has(id)) out.add(id as RibbonId);
    } catch { /* storage unavailable or malformed */ }
    return out;
  }
  private saveRibbons() {
    try {
      globalThis.localStorage?.setItem(RIBBON_STORAGE_KEY, JSON.stringify([...this.unlockedRibbons]));
    } catch { /* storage unavailable */ }
  }

  reset(seed?: number) {
    this.elapsed = 0; this.status = 'active'; this.statusTimer = 0; this.integrity = 3; this.spawnProtection = 1.2; this.damageGrace = 0;
    this.weapon = 'aa'; this.aaHeat = { value: 0, overheated: false, lock: 0, cooldown: 0 }; this.mortarHeat = { value: 0, overheated: false, lock: 0, cooldown: 0 };
    this.aimAngle = deg(30); this.aimDelta = 0; this.mortarTargetX = 520; this.switchAnim = 0; this.aaRecoil = 0; this.mortarRecoil = 0; this.muzzleFlash = 0;
    this.fireBuffer = 0; this.ventFlash = 0; this.hitMarker = 0; this.hitMarkerColor = COLORS.fireCore;
    this.nextId = 1;
    const chosen = seed ?? (this.seedProvider ? this.seedProvider() : GAMEPLAY_SEED);
    this.seed = (chosen >>> 0) || 1;
    this.rng = new Rng(this.seed); this.fx = new Rng(0xA17B0A);
    this.aircraft = []; this.troopers = []; this.tanks = []; this.mines = []; this.aaShells = []; this.mortarShells = []; this.enemyProjectiles = [];
    this.banzai = []; this.explosions = []; this.particles = []; this.decals = []; this.friendlies = []; this.rockets = []; this.events = [];
    this.hintElapsed = 0; this.hintReplay = false; this.hintAimed = false; this.hintFired = false; this.hintSwitched = false;
    this.caption = ''; this.captionSub = ''; this.captionTimer = 0; this.captionsShown = new Set(); this.phaseIndex = -1;
    this.shake = 0; this.shakePhase = 0; this.flash = 0; this.hitStop = 0; this.damageVignette = 0; this.heldFor = 0;
    this.initialMouse = null; this.pendingDamage = []; this.reliefPhase = 0; this.reliefBannerAt = 0;
    this.didDominoOrCrush = false; this.hotSwapVents = 0; this.everOverheated = false;
    this.downedLoadedTransport = false; this.interceptedMissile = false; this.earnedRibbons = [];
    const d = new Date(); this.christmas = d.getMonth() === 11 && d.getDate() >= 24 && d.getDate() <= 26;
    this.schedule = SCHEDULE.map(s => ({
      time: s.time, due: s.time + (s.exact ? 0 : this.rng.range(-1.5, 1.5)), kind: s.kind, drops: s.drops ?? 1,
      phaseEnd: s.phaseEnd, commando: s.commando ?? false, lane: s.lane, variant: s.variant ?? 'troop', done: false
    })).sort((a, b) => a.due - b.due);
  }

  consumeEvents() { const e = this.events; this.events = []; return e; }
  showHint() { this.hintReplay = true; this.hintElapsed = 0; }
  queueFire() { if (this.status === 'active') this.fireBuffer = 0.14; }
  toggleWeapon() {
    if (this.status !== 'active') return;
    const out = this.weapon === 'aa' ? this.aaHeat : this.mortarHeat;
    const warn = this.weapon === 'aa' ? WEAPONS.aa.warn : WEAPONS.mortar.warn;
    if (!out.overheated && out.value >= warn) {
      out.value = Math.max(0, out.value - WEAPONS.hotSwapVent);
      this.hotSwapVents++;
      this.ventFlash = 1;
      this.events.push({ type: 'hotSwapVent', x: PIVOT.x, y: PIVOT.y });
      const ox = this.weapon === 'aa' ? PIVOT.x + 12 : MORTAR_ORIGIN.x + 8;
      const oy = this.weapon === 'aa' ? PIVOT.y - 6 : MORTAR_ORIGIN.y - 6;
      for (let i = 0; i < 8; i++) {
        this.addParticle(ox, oy, 'smoke', this.fx.range(-35, 35), this.fx.range(-85, -35), this.fx.range(0.4, 0.75), 3.5, 11, 'rgba(245,250,255,0.65)');
      }
    }
    this.weapon = this.weapon === 'aa' ? 'mortar' : 'aa'; this.hintSwitched = true;
  }
  canRestart() { return (this.status === 'lost' && this.statusTimer > 1.2) || (this.status === 'relief' && this.reliefPhase >= 3); }
  banzaiSize() { return this.elapsed < PHASE_TIME.airAlarm ? UNITS.banzaiSizeEarly : UNITS.banzaiSizeLate; }

  private triggerHitMarker(color: string) { this.hitMarker = 0.11; this.hitMarkerColor = color; }
  private addTrauma(amount: number) { this.shake = clamp(Math.max(this.shake, amount), 0, 1); }

  private freezeInterpolation() {
    for (const a of this.aircraft) { a.px = a.x; a.py = a.y; }
    for (const t of this.troopers) { t.px = t.x; t.py = t.y; }
    for (const t of this.tanks) { t.px = t.x; t.py = t.y; }
    for (const m of this.mines) { m.px = m.x; m.py = m.y; }
    for (const s of this.aaShells) { s.px = s.x; s.py = s.y; }
    for (const m of this.mortarShells) { m.px = m.x; m.py = m.y; }
    for (const p of this.enemyProjectiles) { p.px = p.x; p.py = p.y; }
    for (const f of this.friendlies) { f.px = f.x; f.py = f.y; }
    for (const r of this.rockets) { r.px = r.x; r.py = r.y; }
  }

  // ---------------------------------------------------------------------------
  update(input: InputState, dt = FIXED_DT) {
    this.lastInput = input;
    this.shake = Math.max(0, this.shake - dt * 2.2); this.shakePhase += dt * 32;
    this.flash = Math.max(0, this.flash - dt * 4); this.damageVignette = Math.max(0, this.damageVignette - dt * 1.2);
    this.aaRecoil = Math.max(0, this.aaRecoil - dt * 11); this.mortarRecoil = Math.max(0, this.mortarRecoil - dt * 5); this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
    this.fireBuffer = Math.max(0, this.fireBuffer - dt);
    this.ventFlash = Math.max(0, this.ventFlash - dt * 2.8);
    this.hitMarker = Math.max(0, this.hitMarker - dt);
    this.switchAnim = clamp(this.switchAnim + (this.weapon === 'mortar' ? dt : -dt) * 9, 0, 1);
    if (this.captionTimer > 0) { this.captionTimer -= dt; if (this.captionTimer <= 0) { this.caption = ''; this.captionSub = ''; } }
    this.hintElapsed += dt;
    if (this.hitStop > 0) { this.hitStop -= dt; this.freezeInterpolation(); this.updateCosmetics(dt * 0.25); this.explosions = this.explosions.filter(e => e.life > 0); return; }

    if (!this.initialMouse) this.initialMouse = { ...input.mouse };
    else if (Math.abs(input.mouse.x - this.initialMouse.x) + Math.abs(input.mouse.y - this.initialMouse.y) > 6) this.hintAimed = true;
    const prevAim = this.aimAngle;
    const dx = input.mouse.x - PIVOT.x, dy = PIVOT.y - input.mouse.y;
    const raw = dx < 0 && dy < 0 ? deg(WEAPONS.aa.maxDeg) : Math.atan2(dy, dx);
    const target = clamp(raw, deg(WEAPONS.aa.minDeg), deg(WEAPONS.aa.maxDeg));
    this.aimAngle = turnToward(this.aimAngle, target, deg(WEAPONS.aa.turretDegPerSec) * dt);
    this.aimDelta = this.status === 'active' && this.weapon === 'aa' ? this.aimAngle - prevAim : 0;
    this.mortarTargetX = clamp(input.mouse.x, WEAPONS.mortar.minX, WEAPONS.mortar.maxX);

    if (this.status === 'lost') {
      this.statusTimer += dt; this.updateAircraft(dt); this.updateTroopers(dt); this.updateTanks(dt); this.updateMines(dt);
      this.updatePlayerProjectiles(dt, false); this.updateEnemyProjectiles(dt);
      this.updateCosmetics(dt); this.cleanup();
      if (this.statusTimer > 6) this.reset();
      return;
    }
    if (this.status === 'relief') { this.updateRelief(dt); return; }

    this.elapsed += dt; this.heldFor = this.elapsed;
    this.spawnProtection = Math.max(0, this.spawnProtection - dt); this.damageGrace = Math.max(0, this.damageGrace - dt);
    this.updatePhaseCaption();
    if (this.elapsed >= MISSION_SECONDS) { this.beginRelief(); return; }

    this.updateHeat(input, dt);
    if ((input.fireHeld || this.fireBuffer > 0) && this.tryFire()) this.fireBuffer = 0;
    this.processSchedule();
    this.updateAircraft(dt);
    this.updateTroopers(dt);
    this.updateTanks(dt);
    this.updateMines(dt);
    this.updateBanzai(dt);
    this.updatePlayerProjectiles(dt, true);
    this.updateEnemyProjectiles(dt);
    this.resolvePendingDamage();
    this.updateCosmetics(dt);
    this.cleanup();
    this.contextCaptions();
  }

  private say(caption: string, sub = '', time = 2.2) { this.caption = caption; this.captionSub = sub; this.captionTimer = time; }
  private sayOnce(key: string, caption: string, sub = '', time = 2.2) { if (this.captionsShown.has(key)) return; this.captionsShown.add(key); this.say(caption, sub, time); }

  private updatePhaseCaption() {
    let idx = 0; for (let i = 0; i < PHASES.length; i++) if (this.elapsed >= PHASES[i]!.start) idx = i;
    if (idx !== this.phaseIndex) {
      this.phaseIndex = idx;
      const subs = ['Hold the ridge. Relief in six minutes.', 'Transports and gunships inbound.', 'Enemy jets and air-mines in the sky.', 'Armor, commandos, and air strikes.', 'Everything they have left.'];
      if (this.elapsed > 0.5 || idx === 0) this.say(PHASES[idx]!.name, subs[idx] ?? '', 2.6);
    }
  }

  private updateHeat(input: InputState, dt: number) {
    const aa = this.aaHeat, mo = this.mortarHeat;
    aa.cooldown = Math.max(0, aa.cooldown - dt); mo.cooldown = Math.max(0, mo.cooldown - dt);
    aa.lock = Math.max(0, aa.lock - dt); mo.lock = Math.max(0, mo.lock - dt);
    const aaCool = input.fireHeld && this.weapon === 'aa' ? WEAPONS.aa.coolHeld : WEAPONS.aa.coolIdle;
    // The stowed weapon cools faster: rewards juggling.
    aa.value = Math.max(0, aa.value - aaCool * (this.weapon === 'mortar' ? WEAPONS.stowedCoolMult : 1) * dt);
    mo.value = Math.max(0, mo.value - WEAPONS.mortar.cool * (this.weapon === 'aa' ? WEAPONS.stowedCoolMult : 1) * dt);
    if (aa.overheated && aa.lock <= 0 && aa.value <= WEAPONS.aa.resumeHeat) { aa.overheated = false; this.events.push({ type: 'vented', x: PIVOT.x, y: PIVOT.y }); }
    if (mo.overheated && mo.lock <= 0 && mo.value <= WEAPONS.mortar.resumeHeat) { mo.overheated = false; this.events.push({ type: 'vented', x: PIVOT.x, y: PIVOT.y }); }
    const hot = this.weapon === 'aa' ? aa : mo;
    if (hot.overheated && this.fx.next() < dt * 14) this.addParticle(PIVOT.x + 10, PIVOT.y - 10, 'smoke', this.fx.range(-15, 15), this.fx.range(-60, -30), 0.9, 4, 10, 'rgba(235,235,235,0.6)');
  }

  muzzlePos() { const a = this.aimAngle, r = WEAPONS.aa.muzzle - this.aaRecoil * 5; return { x: PIVOT.x + Math.cos(a) * r, y: PIVOT.y - Math.sin(a) * r }; }

  mortarSolution(tx: number) {
    const x0 = MORTAR_ORIGIN.x, y0 = MORTAR_ORIGIN.y, gy = groundAt(tx);
    const k = clamp((tx - WEAPONS.mortar.minX) / (WEAPONS.mortar.maxX - WEAPONS.mortar.minX), 0, 1);
    const t = lerp(WEAPONS.mortar.minT, WEAPONS.mortar.maxT, k);
    const vx = (tx - x0) / t, vy = (gy - y0 - 0.5 * WEAPONS.mortar.gravity * t * t) / t;
    return { x0, y0, vx, vy, t };
  }

  private tryFire(): boolean {
    if (this.status !== 'active' || (this.switchAnim > 0.05 && this.switchAnim < 0.95)) return false;
    if (this.weapon === 'aa') {
      const h = this.aaHeat;
      if (h.cooldown > 0 || h.overheated || this.aaShells.length >= LIMITS.aaShells) return false;
      const a = this.aimAngle, m = this.muzzlePos();
      const vx = Math.cos(a) * WEAPONS.aa.speed, vy = -Math.sin(a) * WEAPONS.aa.speed;
      const heading = -a;
      this.aaShells.push({ id: this.id(), kind: 'aa', x: m.x, y: m.y, px: m.x, py: m.y, vx, vy, alive: true, life: WEAPONS.aa.life, angle: heading, initialAngle: heading, turnRate: 0, radius: WEAPONS.aa.radius, trail: [{ x: m.x, y: m.y }] });
      h.cooldown = WEAPONS.aa.interval; h.value = Math.min(1.08, h.value + WEAPONS.aa.heatPerShot);
      this.aaRecoil = 1; this.muzzleFlash = 0.06;
      this.events.push({ type: 'aaShot', x: m.x, y: m.y, strength: h.value }); this.hintFired = true;
      this.addParticle(PIVOT.x - 4, PIVOT.y + 2, 'brass', this.fx.range(-70, -30), this.fx.range(-120, -70), 0.9, 1.6, 0, '#E8C060');
      if (h.value >= 1) { h.overheated = true; this.everOverheated = true; h.lock = WEAPONS.aa.lockMin; this.events.push({ type: 'overheat', x: PIVOT.x, y: PIVOT.y }); this.addTrauma(0.18); this.sayOnce('heat', 'GUN OVERHEATED', 'Ease off the trigger, or switch to the mortar.', 2); }
      return true;
    } else {
      const h = this.mortarHeat;
      if (h.cooldown > 0 || h.overheated || this.mortarShells.length >= LIMITS.mortarShells) return false;
      const s = this.mortarSolution(this.mortarTargetX);
      this.mortarShells.push({ id: this.id(), kind: 'mortar', x: s.x0, y: s.y0, px: s.x0, py: s.y0, vx: s.vx, vy: s.vy, alive: true, radius: WEAPONS.mortar.radius, whistled: false, trail: [] });
      h.cooldown = WEAPONS.mortar.interval; h.value = Math.min(1.08, h.value + WEAPONS.mortar.heatPerShot);
      this.mortarRecoil = 1; this.addTrauma(0.22);
      this.events.push({ type: 'mortarShot', x: s.x0, y: s.y0 }); this.hintFired = true;
      for (let i = 0; i < 7; i++) this.addParticle(s.x0, s.y0 - 4, 'smoke', s.vx * 0.12 + this.fx.range(-30, 30), s.vy * 0.12 + this.fx.range(-30, 10), this.fx.range(0.5, 1.1), 3, 16, 'rgba(225,215,240,0.55)');
      if (h.value >= 1) { h.overheated = true; this.everOverheated = true; h.lock = WEAPONS.mortar.lockMin; this.events.push({ type: 'overheat', x: PIVOT.x, y: PIVOT.y }); }
      return true;
    }
  }

  // ---- spawning ---------------------------------------------------------------
  private processSchedule() {
    for (const s of this.schedule) {
      if (s.done || s.due > this.elapsed) continue;
      if (this.atCap(s.kind)) { s.due += 0.5; if (s.due >= s.phaseEnd) s.done = true; continue; }
      if (s.kind === 'helicopter') this.spawnHelicopter(s.drops, s.commando, s.lane, s.variant);
      else if (s.kind === 'transport') this.spawnTransport();
      else this.spawnJet();
      s.done = true;
    }
    // Dead-air compression: a clean sky pulls the next wave forward (clock unchanged).
    const busy = this.aircraft.length + this.troopers.filter(t => t.state !== 'rallied').length + this.tanks.length + this.mines.length + this.enemyProjectiles.length;
    if (busy === 0) {
      let next: SpawnEventState | undefined;
      for (const s of this.schedule) if (!s.done && (!next || s.due < next.due)) next = s;
      const floor = this.elapsed < PHASE_TIME.heavyDrop ? 1.8 : 1.4;
      if (next && next.due - this.elapsed > floor) next.due = Math.max(this.elapsed + floor, next.time - 6);
    }
  }
  private atCap(kind: 'helicopter' | 'transport' | 'jet') {
    const live = this.aircraft.filter(a => a.kind === kind && a.state !== 'dying').length;
    return live >= (kind === 'helicopter' ? LIMITS.helicopters : kind === 'transport' ? LIMITS.transports : LIMITS.jets);
  }

  private spawnHelicopter(drops: number, commando: boolean, laneIdx: 0 | 1 | 2 | undefined, variant: 'troop' | 'gunship' = 'troop') {
    const x = W + 60;
    if (variant === 'gunship') {
      const lane = 248, speed = this.rng.range(92, 108);
      this.aircraft.push({
        id: this.id(), kind: 'helicopter', variant: 'gunship', hp: 2, maxHp: 2, x, y: lane, px: x, py: lane, vx: -speed, vy: 0, alive: true,
        speed, lane, dropXs: [this.rng.range(560, 680)], dropsDone: 0, dropTell: 0, commando: false, commandoDone: false, state: 'flying', spin: 0, tilt: 0, hitFlash: 0, smokeTimer: 0
      });
      return;
    }
    const lanes = [132, 178, 224] as const;
    const lane = laneIdx !== undefined ? lanes[laneIdx] : this.rng.pick(lanes);
    const speed = this.elapsed < PHASE_TIME.heavyDrop ? this.rng.range(88, 100)
      : this.elapsed < PHASE_TIME.airAlarm ? this.rng.range(96, 110)
      : this.elapsed < PHASE_TIME.combinedArms ? this.rng.range(102, 116)
      : this.elapsed < PHASE_TIME.holdLine ? this.rng.range(108, 122)
      : this.rng.range(114, 128);
    const xs: number[] = [];
    const first = this.rng.range(820, 900);
    for (let i = 0; i < drops; i++) xs.push(first - i * this.rng.range(110, 150));
    this.aircraft.push({ id: this.id(), kind: 'helicopter', variant: 'troop', hp: 1, maxHp: 1, x, y: lane, px: x, py: lane, vx: -speed, vy: 0, alive: true, speed, lane, dropXs: xs, dropsDone: 0, dropTell: 0, commando, commandoDone: false, state: 'flying', spin: 0, tilt: 0, hitFlash: 0, smokeTimer: 0 });
  }
  private spawnTransport() {
    const x = W + 120, y = this.rng.pick([118, 150] as const);
    this.aircraft.push({ id: this.id(), kind: 'transport', hp: 3, maxHp: 3, x, y, px: x, py: y, vx: -118, vy: 0, alive: true, speed: 118, releaseX: this.rng.range(600, 860), tell: 0, cargoReleased: false, mineReleased: false, state: 'flying', spin: 0, tilt: 0, hitFlash: 0, smokeTimer: 0 });
    this.sayOnce('transport', 'HEAVY TRANSPORT', 'Kill it before it drops the tank. Mortar the armor that lands.', 2.6);
  }
  private spawnJet() {
    const altitude = this.rng.pick([110, 150, 190] as const);
    const j: Jet = { id: this.id(), kind: 'jet', hp: 2, maxHp: 2, x: W + 140, y: altitude, px: W + 140, py: altitude, vx: -480, vy: 0, alive: true, altitude, state: 'warning', warning: 1.25, lock: 0, lockStarted: false, fired: false, spin: 0, tilt: 0, hitFlash: 0, smokeTimer: 0 };
    this.aircraft.push(j); this.events.push({ type: 'jetWarning', x: W - 20, y: altitude });
    this.sayOnce('jet', 'JET INBOUND', 'Shoot the jet or its missile.', 2.2);
  }

  // ---- aircraft -------------------------------------------------------------
  private updateAircraft(dt: number) {
    for (const a of this.aircraft) {
      if (!a.alive) continue;
      a.px = a.x; a.py = a.y; a.hitFlash = Math.max(0, a.hitFlash - dt * 6);
      if (a.state === 'dying') { this.updateDying(a, dt); continue; }
      if (a.hp < a.maxHp) { a.smokeTimer -= dt; if (a.smokeTimer <= 0) { a.smokeTimer = 0.05; this.addParticle(a.x + 10, a.y - 4, 'smoke', this.fx.range(10, 40), this.fx.range(-30, -10), 1.2, 4, 12, 'rgba(40,34,32,0.55)'); } }
      if (a.kind === 'helicopter') this.updateHelicopter(a, dt);
      else if (a.kind === 'transport') this.updateTransport(a, dt);
      else this.updateJet(a, dt);
    }
  }
  private updateDying(a: Aircraft, dt: number) {
    a.vy += 300 * dt; a.vx *= 1 - 0.6 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.spin += (a.kind === 'helicopter' ? 7 : 2.2) * dt;
    a.smokeTimer -= dt;
    if (a.smokeTimer <= 0) {
      a.smokeTimer = 0.025;
      this.addParticle(a.x, a.y, 'fire', this.fx.range(-20, 20), this.fx.range(-40, 0), 0.35, 5, 8, COLORS.fire, true);
      this.addParticle(a.x, a.y, 'smoke', this.fx.range(-25, 25), this.fx.range(-50, -10), 1.6, 5, 20, 'rgba(38,30,28,0.42)');
    }
    const gy = groundAt(a.x) - (a.kind === 'transport' ? 6 : 2);
    if (a.y >= gy || a.x < -150) {
      a.alive = false;
      if (a.y >= gy) {
        const big = a.kind === 'transport' ? 2.2 : a.kind === 'jet' ? 1.6 : 1.3;
        this.explode(a.x, gy, big, 'big');
        this.events.push({ type: 'impact', x: a.x, y: gy, strength: big });
        this.addDecal(a.x, gy, a.kind === 'transport' ? 40 : 26, 'wreck');
        // Wreckage crushes infantry underneath.
        for (const t of this.troopers) if (t.alive && Math.abs(t.x - a.x) < 34 + big * 8 && t.y > gy - 60) this.killTrooper(t, 'crush');
        for (const t of this.tanks) if (t.alive && Math.abs(t.x - a.x) < 36 && t.state !== 'descending') this.damageTank(t, 1);
      }
    }
  }
  private updateHelicopter(h: Helicopter, dt: number) {
    const active = this.status === 'active';
    const tx = h.dropXs[h.dropsDone];
    if (active && h.state === 'flying' && tx !== undefined && h.x <= tx) {
      h.state = 'dropTell';
      if (h.variant === 'gunship') {
        h.dropTell = 1.15;
        this.events.push({ type: 'tankLock', x: h.x, y: h.y });
        this.sayOnce('gunship', 'GUNSHIP INBOUND', 'Focus AA to flinch it, or direct-hit it with the mortar.', 2.4);
      } else {
        h.dropTell = 0.4;
      }
    }
    if (active && h.state === 'flying' && h.commando && !h.commandoDone && h.x <= BUNKER.x + UNITS.commandoDropOffset) {
      h.commandoDone = true; this.spawnTrooper(h.x, h.y + 18, true);
      this.events.push({ type: 'commandoWarning', x: h.x, y: h.y }); this.say('COMMANDO DROP', 'Shoot the chute before he reaches the sandbags!', 1.8);
    }
    if (h.state === 'dropTell') {
      if (!active) { h.state = 'flying'; }
      else {
        h.vx = lerp(h.vx, 0, Math.min(1, dt * 8)); h.dropTell -= dt; h.x += h.vx * dt; h.tilt = lerp(h.tilt, 0.12, dt * 6);
        if (h.dropTell <= 0) {
          if (h.variant === 'gunship') {
            this.spawnGunshipRocket(h.x - 24, h.y + 8, -9);
            this.spawnGunshipRocket(h.x - 24, h.y + 14, 9);
            this.events.push({ type: 'missileRelease', x: h.x, y: h.y });
          } else {
            const officer = h.dropXs.length === 3 && h.dropsDone === h.dropXs.length - 1;
            this.spawnTrooper(h.x, h.y + 18, false, officer);
          }
          h.dropsDone++; h.state = 'flying';
        }
      }
    } else {
      h.vx = lerp(h.vx, -h.speed, Math.min(1, dt * 2)); h.x += h.vx * dt; h.tilt = lerp(h.tilt, -0.08, dt * 3);
    }
    h.y = h.lane + Math.sin(this.elapsed * 2.1 + h.id) * 3;
    if (h.x < -90) h.alive = false;
  }
  private updateTransport(t: Transport, dt: number) {
    const active = this.status === 'active';
    if (active && t.state === 'flying' && !t.cargoReleased && t.x <= t.releaseX) { t.state = 'dropTell'; t.tell = 0.7; this.events.push({ type: 'transportDrop', x: t.x, y: t.y }); }
    if (active && this.elapsed >= PHASE_TIME.airAlarm && t.state === 'flying' && t.cargoReleased && !t.mineReleased && t.x <= Math.min(t.releaseX - 60, 620)) {
      t.mineReleased = true;
      const mx = t.x - 40, my = t.y + 20;
      this.mines.push({ id: this.id(), kind: 'airMine', x: mx, y: my, px: mx, py: my, vx: -36, vy: 34, alive: true, pulse: 0 });
      this.events.push({ type: 'airMineDrop', x: mx, y: my });
      this.sayOnce('airMine', 'AIR MINE!', 'Shoot it near enemies for a chain blast.', 2.4);
    }
    if (t.state === 'dropTell') {
      if (!active) { t.state = 'flying'; }
      else {
        t.vx = lerp(t.vx, -55, Math.min(1, dt * 4)); t.tell -= dt;
        if (t.tell <= 0) { this.spawnTank(t.x + 20, t.y + 26); t.cargoReleased = true; t.state = 'flying'; }
      }
    } else t.vx = lerp(t.vx, -t.speed, Math.min(1, dt * 1.5));
    t.x += t.vx * dt;
    if (t.x < -160) t.alive = false;
  }
  private updateJet(j: Jet, dt: number) {
    if (j.state === 'warning') {
      if (this.status !== 'active') { j.alive = false; return; }
      j.warning -= dt; if (j.warning <= 0) { j.state = 'flying'; j.x = W + 80; j.px = j.x; } return;
    }
    j.x += j.vx * dt;
    if (this.status === 'active' && !j.fired) {
      if (!j.lockStarted && j.x < PIVOT.x + 600) { j.lockStarted = true; j.lock = 0.38; }
      if (j.lockStarted) { j.lock -= dt; if (j.lock <= 0) { this.spawnMissile(j.x - 20, j.y + 8); j.fired = true; this.events.push({ type: 'missileRelease', x: j.x, y: j.y }); } }
    } else if (j.fired) j.y = lerp(j.y, j.altitude - 40, dt * 1.2);
    if (j.x < -130) j.alive = false;
  }

  // ---- infantry ---------------------------------------------------------------
  private spawnTrooper(x: number, y: number, commando: boolean, officer = false) {
    if (!commando && this.troopers.filter(t => t.alive).length >= LIMITS.infantry) return;
    const drift = commando ? this.rng.range(-10, -2) : this.rng.range(-8, 4);
    this.troopers.push({ id: this.id(), kind: 'trooper', x, y, px: x, py: y, vx: this.rng.range(-20, -6), vy: 60, alive: true, state: 'falling', stateTimer: 0.3, canopy: 0, fallStartY: y, drift, chargeGroup: null, slot: -1, depth: this.rng.range(-3, 4), phase: this.rng.range(0, TAU), swing: 0, commando, officer, speedMult: this.rng.range(0.90, 1.12) });
  }
  private freeSlot() {
    const used = new Set(this.troopers.filter(t => t.alive && t.slot >= 0).map(t => t.slot));
    for (let i = 0; i < LIMITS.infantry; i++) if (!used.has(i)) return i;
    return LIMITS.infantry - 1;
  }
  slotX(slot: number) { return RALLY_X + (slot % 6) * 13 + Math.floor(slot / 6) * 6; }

  private updateTroopers(dt: number) {
    const speed = this.elapsed < PHASE_TIME.heavyDrop ? 54 : this.elapsed < PHASE_TIME.combinedArms ? 62 : 70;
    for (const t of this.troopers) {
      if (!t.alive) continue;
      t.px = t.x; t.py = t.y; t.phase += dt;
      const floor = groundAt(t.x) - UNITS.trooperH;
      switch (t.state) {
        case 'falling':
          t.stateTimer -= dt; t.vy += 260 * dt; t.x += t.vx * dt; t.y += t.vy * dt;
          if (t.stateTimer <= 0) { t.state = 'parachute'; t.canopy = 0.01; }
          break;
        case 'parachute':
          t.canopy = Math.min(1, t.canopy + dt * 5.5);
          t.vy = lerp(t.vy, 58, dt * 4); t.vx = lerp(t.vx, t.drift, dt * 1.2);
          t.swing = Math.sin(t.phase * 2.4) * 0.22 * t.canopy;
          t.x += t.vx * dt; t.y += t.vy * dt;
          if (t.y >= floor) this.land(t, false);
          break;
        case 'hardFall':
          t.vy += 520 * dt; t.y += t.vy * dt; t.x += t.vx * dt; t.swing += dt * 9;
          for (const o of this.troopers) {
            if (o !== t && o.alive && o.state === 'parachute' && o.canopy > 0.35 && Math.abs(o.x - t.x) < 18 && Math.abs((o.y - 22) - t.y) < 22) {
              this.cutCanopy(o);
              if (this.status === 'active') this.didDominoOrCrush = true;
              this.say('DOMINO CUT!', '', 1.0);
            }
          }
          if (t.y >= floor) this.land(t, true);
          break;
        case 'stunned':
          t.stateTimer -= dt;
          if (t.stateTimer <= 0) {
            if (t.commando && t.x < KNOLL_FOOT_X - 120) { t.state = 'ledge'; t.stateTimer = UNITS.commandoLedgeTime; }
            else {
              const grp = t.chargeGroup !== null ? this.banzai.find(b => b.id === t.chargeGroup && !b.resolved) : undefined;
              t.state = grp?.committed ? (t.x <= KNOLL_FOOT_X ? 'climbing' : 'charging') : grp ? 'windup' : 'walking';
            }
          }
          break;
        case 'walking': {
          if (t.slot < 0) t.slot = this.freeSlot();
          const goal = this.slotX(t.slot), dir = Math.sign(goal - t.x);
          if (Math.abs(goal - t.x) <= speed * dt) {
            t.x = goal; t.vx = 0; t.state = 'rallied';
            if (t.officer) this.events.push({ type: 'officerWhistle', x: t.x, y: t.y });
          } else { t.vx = dir * speed; t.x += t.vx * dt; }
          t.y = groundAt(t.x) - UNITS.trooperH;
          break;
        }
        case 'rallied': t.vx = 0; break;
        case 'windup': t.vx = 0; break;
        case 'charging': {
          const baseCharge = this.elapsed < PHASE_TIME.airAlarm ? -124 : this.elapsed < PHASE_TIME.holdLine ? -135 : -142;
          t.vx = baseCharge * t.speedMult; t.x += t.vx * dt; t.y = groundAt(t.x) - UNITS.trooperH;
          if (this.fx.next() < dt * 10) this.addParticle(t.x + 4, t.y + 8, 'dust', this.fx.range(10, 40), this.fx.range(-20, -5), 0.5, 2, 5, 'rgba(216,176,122,0.5)');
          if (t.x <= KNOLL_FOOT_X) t.state = 'climbing';
          break;
        }
        case 'climbing': {
          t.vx = -84 * t.speedMult; t.x += t.vx * dt; t.y = groundAt(t.x) - UNITS.trooperH;
          if (t.x <= BUNKER.x + 52) {
            if (this.status === 'active') this.queueBunkerDamage('banzai');
            this.killTrooper(t, 'blast'); this.explode(t.x, t.y, 0.8, 'ground');
          }
          break;
        }
        case 'ledge': {
          t.stateTimer -= dt; t.vx = Math.sign(BUNKER.x - t.x) * 30; t.x += t.vx * dt; t.y = groundAt(t.x) - UNITS.trooperH;
          if (t.stateTimer <= 0) {
            if (this.status === 'active') this.queueBunkerDamage('commando');
            this.killTrooper(t, 'blast'); this.explode(t.x, t.y, 0.8, 'ground');
          }
          break;
        }
        default: break;
      }
    }
  }
  private land(t: Trooper, hard: boolean) {
    t.y = groundAt(t.x) - UNITS.trooperH; t.vy = 0; t.vx = 0; t.canopy = 0;
    const fell = groundAt(t.x) - t.fallStartY;
    if (hard && fell > UNITS.lethalFall) {
      this.killTrooper(t, 'splat'); this.events.push({ type: 'splat', x: t.x, y: t.y });
      // Falling body crushes buddies underneath and disrupts nearby windup/rallied troops.
      let crushed = false;
      for (const o of this.troopers) {
        if (o === t || !o.alive || o.state === 'parachute' || o.state === 'falling' || o.state === 'hardFall') continue;
        const dx = Math.abs(o.x - t.x);
        if (dx < UNITS.crushRadius) { this.killTrooper(o, 'crush'); crushed = true; }
        else if (dx < UNITS.crushStunRadius && (o.state === 'windup' || o.state === 'rallied')) { o.state = 'stunned'; o.stateTimer = 0.9; o.vx = 0; }
      }
      if (crushed) { this.events.push({ type: 'crush', x: t.x, y: t.y }); this.say('CRUSHED!', '', 0.9); }
      return;
    }
    if (hard) { t.state = 'stunned'; t.stateTimer = 1.3; }
    else if (t.commando && t.x < KNOLL_FOOT_X - 120) { t.state = 'ledge'; t.stateTimer = UNITS.commandoLedgeTime; }
    else t.state = 'walking';
    for (let i = 0; i < 4; i++) this.addParticle(t.x, t.y + 8, 'dust', this.fx.range(-40, 40), this.fx.range(-25, -5), 0.45, 2, 5, 'rgba(216,176,122,0.5)');
  }

  private updateBanzai(dt: number) {
    const ready = this.troopers.filter(t => t.alive && t.state === 'rallied' && t.chargeGroup === null).sort((a, b) => Number(b.officer) - Number(a.officer) || a.x - b.x);
    const hasOfficer = ready.some(t => t.officer);
    const effectiveSize = hasOfficer ? Math.max(2, this.banzaiSize() - 1) : this.banzaiSize();
    if (ready.length >= effectiveSize && !this.banzai.some(g => !g.committed && !g.resolved)) {
      const members = ready.slice(0, effectiveSize);
      const baseWindup = this.elapsed < PHASE_TIME.heavyDrop ? 0.95
        : this.elapsed < PHASE_TIME.airAlarm ? 0.88
        : this.elapsed < PHASE_TIME.combinedArms ? 0.82
        : this.elapsed < PHASE_TIME.holdLine ? 0.74 : 0.68;
      const g: BanzaiGroup = { id: this.id(), members: members.map(t => t.id), timer: Math.max(0.45, baseWindup - (hasOfficer ? 0.15 : 0)), committed: false, resolved: false };
      this.banzai.push(g);
      for (const t of members) { t.chargeGroup = g.id; t.state = 'windup'; }
      this.events.push({ type: 'banzaiWarning', x: RALLY_X, y: GROUND_Y }); this.sayOnce('banzai', 'BANZAI CHARGE!', 'Mortar them before they reach the ridge.', 2);
    }
    for (const g of this.banzai) {
      if (g.resolved) continue;
      const members = g.members.map(id => this.troopers.find(t => t.id === id && t.alive)).filter((t): t is Trooper => Boolean(t));
      if (!g.committed && members.length < 2) {
        for (const t of members) { t.chargeGroup = null; if (t.state === 'windup') t.state = 'walking'; }
        g.resolved = true; continue;
      }
      if (!g.committed) {
        g.timer -= dt;
        if (g.timer <= 0) {
          g.committed = true;
          for (const t of members) { t.slot = -1; if (t.state === 'windup') t.state = 'charging'; }
        }
      }
      if (g.committed && members.length === 0) g.resolved = true;
    }
  }

  // ---- armour ---------------------------------------------------------------
  private spawnTank(x: number, y: number) {
    if (this.tanks.filter(t => t.alive).length >= LIMITS.tanks) return;
    this.tanks.push({ id: this.id(), kind: 'tank', x, y, px: x, py: y, vx: -20, vy: 50, alive: true, state: 'descending', canopy: true, fallStartY: y, hp: 2, stateTimer: 0, slotX: x, shotCooldown: 1.4, recoil: 0, hitFlash: 0, barrel: deg(160), smokeTimer: 0 });
  }
  private chooseTankSlot(t: Tank) {
    const used = new Set(this.tanks.filter(o => o !== t && o.alive && o.state !== 'descending' && o.state !== 'hardFall').map(o => o.slotX));
    const free = TANK_SLOTS.filter(s => !used.has(s));
    const pool = free.length ? free : [...TANK_SLOTS];
    // nearest slot at or left of where it landed; otherwise nearest overall
    const left = pool.filter(s => s <= t.x + 10).sort((a, b) => b - a);
    return left[0] ?? pool.sort((a, b) => Math.abs(a - t.x) - Math.abs(b - t.x))[0] ?? TANK_SLOTS[0];
  }
  private updateTanks(dt: number) {
    const active = this.status === 'active';
    for (const t of this.tanks) {
      if (!t.alive) continue;
      t.px = t.x; t.py = t.y; t.recoil = Math.max(0, t.recoil - dt * 4); t.hitFlash = Math.max(0, t.hitFlash - dt * 6);
      const floor = GROUND_Y - UNITS.tankH;
      if (t.hp < 2) { t.smokeTimer -= dt; if (t.smokeTimer <= 0) { t.smokeTimer = 0.07; this.addParticle(t.x + 6, t.y - 10, 'smoke', this.fx.range(-6, 12), this.fx.range(-45, -25), 1.4, 4, 14, 'rgba(36,30,28,0.55)'); } }
      // Barrel tracks the gun pit from the turret mantlet.
      const bx = t.x + UNITS.tankBarrelOffset.x, by = t.y + UNITS.tankBarrelOffset.y;
      const want = Math.atan2(PIVOT.y - by, PIVOT.x - bx);
      t.barrel = turnToward(t.barrel, want, dt * 1.5);
      if (t.state === 'descending') {
        t.vx = lerp(t.vx, 0, dt); t.x += t.vx * dt; t.y += 50 * dt;
        if (t.y >= floor) this.tankLand(t, false);
      } else if (t.state === 'hardFall') {
        t.vy += 480 * dt; t.y += t.vy * dt;
        if (t.y >= floor) this.tankLand(t, true);
      } else if (t.state === 'driving') {
        const d = t.slotX - t.x;
        if (Math.abs(d) <= 34 * dt) { t.x = t.slotX; t.vx = 0; } else { t.vx = Math.sign(d) * 34; t.x += t.vx * dt; }
        if (t.vx !== 0 && this.fx.next() < dt * 8) this.addParticle(t.x + 18, GROUND_Y - 2, 'dust', this.fx.range(10, 40), this.fx.range(-20, -5), 0.7, 3, 7, 'rgba(216,176,122,0.45)');
        if (active) {
          t.shotCooldown -= dt;
          if (t.shotCooldown <= 0) { t.state = 'aiming'; t.stateTimer = UNITS.tankAimTime; this.events.push({ type: 'tankLock', x: t.x, y: t.y }); }
        }
      } else if (t.state === 'aiming') {
        if (!active) { t.state = 'driving'; continue; }
        t.stateTimer -= dt;
        if (t.stateTimer <= 0) {
          const mx = bx + Math.cos(t.barrel) * UNITS.tankBarrelLen, my = by + Math.sin(t.barrel) * UNITS.tankBarrelLen;
          this.spawnTankShell(mx, my); t.recoil = 1; t.state = 'recovery'; t.stateTimer = this.elapsed < PHASE_TIME.combinedArms ? 1.75 : this.elapsed < PHASE_TIME.holdLine ? 1.55 : 1.35;
          this.events.push({ type: 'tankFire', x: t.x, y: t.y }); this.flashAt(0.15);
          for (let i = 0; i < 6; i++) this.addParticle(mx, my, 'smoke', Math.cos(t.barrel) * 60 + this.fx.range(-20, 20), Math.sin(t.barrel) * 60 + this.fx.range(-20, 20), 0.8, 3, 12, 'rgba(70,60,55,0.5)');
        }
      } else if (t.state === 'recovery') {
        t.stateTimer -= dt; if (t.stateTimer <= 0) { t.state = 'driving'; t.shotCooldown = 0.15; }
      }
    }
  }
  private tankLand(t: Tank, hard: boolean) {
    t.y = GROUND_Y - UNITS.tankH; t.vy = 0; t.canopy = false; t.state = 'driving'; t.slotX = this.chooseTankSlot(t);
    for (let i = 0; i < 12; i++) this.addParticle(t.x + this.fx.range(-20, 20), GROUND_Y - 2, 'dust', this.fx.range(-60, 60), this.fx.range(-50, -10), 0.8, 3, 10, 'rgba(216,176,122,0.55)');
    this.addTrauma(0.22);
    if (hard && GROUND_Y - t.fallStartY > UNITS.tankCrashFall) { this.damageTank(t, 1); t.shotCooldown = 2.4; this.say('HARD LANDING', '', 0.9); }
    else t.shotCooldown = hard ? 1.8 : 1.2;
  }

  // ---- air-mines ----------------------------------------------------------------
  private updateMines(dt: number) {
    for (const m of this.mines) {
      if (!m.alive) continue;
      m.px = m.x; m.py = m.y; m.pulse += dt;
      m.x += m.vx * dt; m.y += m.vy * dt;
      const gy = groundAt(m.x) - 10;
      if (m.y >= gy) {
        m.alive = false;
        if (this.status === 'active' && m.x < 260) this.queueBunkerDamage('missile');
        this.explode(m.x, groundAt(m.x), 1.4, 'ground');
        this.events.push({ type: 'impact', x: m.x, y: groundAt(m.x), strength: 1.4 });
        this.addDecal(m.x, groundAt(m.x), 18, 'crater');
      } else if (m.x < -40) {
        m.alive = false;
      }
    }
  }
  private detonateAirMine(m: AirMine) {
    if (!m.alive) return;
    m.alive = false;
    this.triggerHitMarker(COLORS.critical);
    this.hitStop = Math.max(this.hitStop, 0.025);
    this.explode(m.x, m.y, 1.9, 'big');
    this.events.push({ type: 'impact', x: m.x, y: m.y, strength: 1.8 });
    const r2 = UNITS.airMineRadius ** 2;
    let hits = 0;
    for (const t of this.troopers) {
      if (t.alive && dist2(m.x, m.y, t.x, t.y) <= r2) { this.killTrooper(t, 'blast'); hits++; }
    }
    for (const p of this.enemyProjectiles) {
      if (p.alive && dist2(m.x, m.y, p.x, p.y) <= r2) {
        p.alive = false;
        if (this.status === 'active' && (p.kind === 'missile' || p.kind === 'rocket')) this.interceptedMissile = true;
        this.explode(p.x, p.y, 0.4, 'air'); hits++;
      }
    }
    for (const a of this.aircraft) {
      if (a.alive && a.state !== 'dying' && !(a.kind === 'jet' && a.state === 'warning') && dist2(m.x, m.y, a.x, a.y) <= r2) {
        this.damageAircraft(a, 2); hits++;
      }
    }
    for (const t of this.tanks) {
      if (t.alive && dist2(m.x, m.y, t.x, t.y) <= r2) { this.damageTank(t, 1); hits++; }
    }
    for (const o of this.mines) {
      if (o !== m && o.alive && dist2(m.x, m.y, o.x, o.y) <= r2) { this.detonateAirMine(o); hits++; }
    }
    if (hits >= 2) this.say('CHAIN BLAST!', '', 1.3);
  }

  // ---- player projectiles -------------------------------------------------------
  private updatePlayerProjectiles(dt: number, collide: boolean) {
    // Original 1984 Airborne! AA feel: shots travel straight, and moving the mouse
    // up/down gently nudges the whole airborne stream with your elevation change.
    const maxStep = deg(WEAPONS.aa.maxNudgeStepDeg);
    const maxNudge = deg(WEAPONS.aa.maxNudgeDeg);
    const streamStep = this.status === 'active' && this.weapon === 'aa'
      ? clamp(this.aimDelta * WEAPONS.aa.nudgeGain, -maxStep, maxStep)
      : 0;
    for (const s of this.aaShells) {
      if (!s.alive) continue;
      s.px = s.x; s.py = s.y; s.life -= dt; if (s.life <= 0) { this.flak(s.x, s.y); s.alive = false; continue; }
      if (streamStep !== 0) {
        const prevAngle = s.angle;
        const a = clamp(s.angle - streamStep, s.initialAngle - maxNudge, s.initialAngle + maxNudge);
        s.turnRate = Math.abs(a - prevAngle);
        s.angle = a; s.vx = Math.cos(a) * WEAPONS.aa.speed; s.vy = Math.sin(a) * WEAPONS.aa.speed;
      } else {
        s.turnRate = 0;
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.trail.push({ x: s.x, y: s.y }); if (s.trail.length > 7) s.trail.shift();
      if (collide) this.resolveAAHit(s);
      if (s.alive && s.y >= groundAt(s.x)) { s.alive = false; this.addBurst(s.x, groundAt(s.x), 'dust', 5, 70, 'rgba(216,176,122,0.6)'); }
      if (s.x < -30 || s.x > W + 30 || s.y < -30) s.alive = false;
    }
    for (const m of this.mortarShells) {
      if (!m.alive) continue;
      m.px = m.x; m.py = m.y; m.vy += WEAPONS.mortar.gravity * dt; m.x += m.vx * dt; m.y += m.vy * dt;
      m.trail.push({ x: m.x, y: m.y }); if (m.trail.length > 12) m.trail.shift();
      if (!m.whistled && m.vy > 120) { m.whistled = true; this.events.push({ type: 'mortarWhistle', x: m.x, y: m.y }); }
      let direct = false;
      if (collide) {
        for (const a of this.aircraft) {
          if (!a.alive || a.state === 'dying' || (a.kind === 'jet' && a.state === 'warning')) continue;
          const ht = sweptHit(m.px, m.py, m.x, m.y, a.px, a.py, a.x, a.y, this.airRadius(a) + m.radius);
          if (ht !== null) { m.x = lerp(m.px, m.x, ht); m.y = lerp(m.py, m.y, ht); this.damageAircraft(a, 2); direct = true; break; }
        }
        if (!direct) for (const mine of this.mines) if (mine.alive) {
          const ht = sweptHit(m.px, m.py, m.x, m.y, mine.px, mine.py, mine.x, mine.y, 16 + m.radius);
          if (ht !== null) { m.x = lerp(m.px, m.x, ht); m.y = lerp(m.py, m.y, ht); this.detonateAirMine(mine); direct = true; break; }
        }
        if (!direct) for (const p of this.enemyProjectiles) if (p.alive) {
          const ht = sweptHit(m.px, m.py, m.x, m.y, p.px, p.py, p.x, p.y, 10 + m.radius);
          if (ht !== null) {
            m.x = lerp(m.px, m.x, ht); m.y = lerp(m.py, m.y, ht); p.alive = false;
            if (this.status === 'active' && (p.kind === 'missile' || p.kind === 'rocket')) this.interceptedMissile = true;
            this.triggerHitMarker(COLORS.friendly); direct = true; break;
          }
        }
        if (!direct) for (const t of this.tanks) if (t.alive && (t.state === 'descending' || t.state === 'hardFall')) {
          const ht = sweptHit(m.px, m.py, m.x, m.y, t.px, t.py, t.x, t.y, 22 + m.radius);
          if (ht !== null) { m.x = lerp(m.px, m.x, ht); m.y = lerp(m.py, m.y, ht); this.damageTank(t, 2); direct = true; break; }
        }
      }
      if (direct || m.y >= groundAt(m.x)) { this.detonateMortar(m.x, Math.min(m.y, groundAt(m.x)), !direct); m.alive = false; }
    }
  }
  airRadius(a: Aircraft) { return a.kind === 'transport' ? 34 : a.kind === 'helicopter' ? 22 : 20; }

  private resolveAAHit(s: AAShell) {
    type Hit = { t: number; priority: number; act: () => void };
    const hits: Hit[] = [];
    const add = (t: number | null, priority: number, act: () => void) => { if (t !== null) hits.push({ t, priority, act }); };
    for (const p of this.enemyProjectiles) if (p.alive) add(sweptHit(s.px, s.py, s.x, s.y, p.px, p.py, p.x, p.y, s.radius + p.radius + 2), 1, () => {
      p.alive = false;
      if (this.status === 'active' && (p.kind === 'missile' || p.kind === 'rocket')) this.interceptedMissile = true;
      this.triggerHitMarker(COLORS.friendly); this.events.push({ type: 'impact', x: p.x, y: p.y, strength: 0.6 }); this.explode(p.x, p.y, 0.5, 'air');
    });
    for (const m of this.mines) if (m.alive) add(sweptHit(s.px, s.py, s.x, s.y, m.px, m.py, m.x, m.y, 16 + s.radius), 1, () => this.detonateAirMine(m));
    for (const t of this.troopers) {
      if (!t.alive) continue;
      const bodyR = (t.state === 'parachute' || t.state === 'falling' ? 5 : 6) + s.radius;
      add(sweptHit(s.px, s.py, s.x, s.y, t.px, t.py, t.x, t.y, bodyR), 2, () => this.killTrooper(t, 'shot'));
      if (t.state === 'parachute' && t.canopy > 0.5) add(sweptHit(s.px, s.py, s.x, s.y, t.px, t.py - 26, t.x, t.y - 26, 16 + s.radius), 3, () => this.cutCanopy(t));
    }
    for (const a of this.aircraft) {
      if (!a.alive || a.state === 'dying' || (a.kind === 'jet' && a.state === 'warning')) continue;
      add(sweptHit(s.px, s.py, s.x, s.y, a.px, a.py, a.x, a.y, this.airRadius(a) + s.radius), 4, () => this.damageAircraft(a, 1));
    }
    for (const t of this.tanks) {
      if (!t.alive) continue;
      if (t.state === 'descending' || t.state === 'hardFall') {
        add(sweptHit(s.px, s.py, s.x, s.y, t.px, t.py, t.x, t.y, 17 + s.radius), 4, () => this.damageTank(t, 1));
        if (t.canopy) add(sweptHit(s.px, s.py, s.x, s.y, t.px, t.py - 50, t.x, t.y - 50, 28 + s.radius), 3, () => this.cutTankCanopy(t));
      } else add(sweptHit(s.px, s.py, s.x, s.y, t.px, t.py, t.x, t.y, 20 + s.radius), 5, () => {
        this.events.push({ type: 'ricochet', x: s.x, y: s.y }); this.addBurst(s.x, s.y, 'spark', 6, 160, COLORS.fireCore);
        this.sayOnce('ricochet', 'ARMOR!', 'Bullets bounce off tanks on the ground. Use the mortar (SPACE).', 2.4);
      });
    }
    if (hits.length === 0) return;
    hits.sort((a, b) => a.t - b.t || a.priority - b.priority);
    const best = hits[0]!;
    s.x = s.px + (s.x - s.px) * best.t; s.y = s.py + (s.y - s.py) * best.t; s.alive = false;
    best.act();
  }

  private cutCanopy(t: Trooper) {
    if (t.state !== 'parachute') return;
    t.state = 'hardFall'; t.fallStartY = t.y; t.vy = 40; t.canopy = 0;
    this.triggerHitMarker(COLORS.fireCore);
    this.events.push({ type: 'canopyCut', x: t.x, y: t.y - 24 });
    this.addParticle(t.x, t.y - 26, 'rag', this.fx.range(-20, 20), -30, 1.6, 10, 0, COLORS.canopy);
    if (groundAt(t.x) - t.y > UNITS.lethalFall) this.sayOnce('cut', 'CHUTE CUT', 'High cuts are fatal. Low cuts only stun.', 2);
  }
  private cutTankCanopy(t: Tank) {
    if (!t.canopy) return;
    t.canopy = false; t.fallStartY = t.y; t.state = 'hardFall'; t.vy = 30;
    this.triggerHitMarker(COLORS.fireCore);
    this.events.push({ type: 'canopyCut', x: t.x, y: t.y - 36 });
    this.addParticle(t.x, t.y - 38, 'rag', this.fx.range(-20, 20), -20, 1.8, 16, 0, COLORS.canopy);
  }

  private detonateMortar(x: number, y: number, ground: boolean) {
    this.explode(x, y, 1, ground ? 'ground' : 'air');
    this.events.push({ type: 'impact', x, y, strength: 1.2 });
    if (ground) this.addDecal(x, y, 16, 'crater');
    for (const t of this.troopers) {
      if (!t.alive) continue;
      const d = Math.sqrt(dist2(x, y, t.x, t.y));
      if (d <= WEAPONS.mortar.lethalInner || (d <= WEAPONS.mortar.lethalOuter && t.state !== 'parachute')) this.killTrooper(t, 'blast');
      else if (d <= WEAPONS.mortar.stunOuter && (t.state === 'charging' || t.state === 'climbing' || t.state === 'walking' || t.state === 'rallied' || t.state === 'windup')) {
        t.state = 'stunned'; t.stateTimer = 0.9; t.vx = 0;
      }
    }
    for (const t of this.tanks) {
      if (!t.alive || t.state === 'descending' || t.state === 'hardFall') continue;
      const d2 = dist2(x, y, t.x, t.y);
      if (d2 <= WEAPONS.mortar.tankRadius ** 2) {
        this.damageTank(t, 1);
        if (t.alive && t.state === 'aiming') { t.state = 'recovery'; t.stateTimer = 1.2; }
      } else if (d2 <= WEAPONS.mortar.stunOuter ** 2 && t.state === 'aiming') {
        t.state = 'recovery'; t.stateTimer = 1.2; t.hitFlash = 0.5;
        this.sayOnce('aimSpoiled', 'AIM SPOILED', '', 1.2);
      }
    }
    for (const m of this.mines) if (m.alive && dist2(x, y, m.x, m.y) <= 46 ** 2) this.detonateAirMine(m);
    for (const p of this.enemyProjectiles) if (p.alive && dist2(x, y, p.x, p.y) <= 46 ** 2) {
      p.alive = false;
      if (this.status === 'active' && (p.kind === 'missile' || p.kind === 'rocket')) this.interceptedMissile = true;
      this.triggerHitMarker(COLORS.friendly); this.explode(p.x, p.y, 0.4, 'air'); this.events.push({ type: 'impact', x: p.x, y: p.y, strength: 0.5 });
    }
  }

  // ---- enemy projectiles -------------------------------------------------------
  private updateEnemyProjectiles(dt: number) {
    for (const p of this.enemyProjectiles) {
      if (!p.alive) continue;
      p.px = p.x; p.py = p.y;
      if (p.kind === 'missile') {
        let desired = Math.atan2(BUNKER.y - p.y, BUNKER.x - p.x);
        if (p.weave > 0 && dist2(p.x, p.y, BUNKER.x, BUNKER.y) > 180 ** 2) {
          desired += Math.sin(this.elapsed * 9 + p.id) * p.weave;
        }
        p.angle = turnToward(p.angle, desired, deg(42) * dt);
        const sp = 285; p.vx = Math.cos(p.angle) * sp; p.vy = Math.sin(p.angle) * sp;
        const smokeColor = p.weave > 0 ? 'rgba(245,165,215,0.55)' : 'rgba(225,220,215,0.5)';
        if (this.fx.next() < 0.8) this.addParticle(p.x - Math.cos(p.angle) * 10, p.y - Math.sin(p.angle) * 10, 'smoke', this.fx.range(-8, 8), this.fx.range(-12, 4), 0.9, 2.5, 9, smokeColor);
      } else if (p.kind === 'rocket') {
        p.angle = Math.atan2(p.vy, p.vx);
        if (this.fx.next() < 0.75) this.addParticle(p.x - Math.cos(p.angle) * 8, p.y - Math.sin(p.angle) * 8, 'smoke', this.fx.range(-8, 8), this.fx.range(-10, 4), 0.65, 2.2, 7, 'rgba(255,155,85,0.5)');
      } else {
        p.vy += 70 * dt; p.angle = Math.atan2(p.vy, p.vx);
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 8) p.trail.shift();
      if (this.status !== 'lost' && sweptHit(p.px, p.py, p.x, p.y, BUNKER.x, BUNKER.y, BUNKER.x, BUNKER.y, BUNKER_RADIUS - 8 + p.radius) !== null) {
        p.alive = false; this.queueBunkerDamage(p.kind === 'tankShell' ? 'tank' : 'missile'); this.explode(p.x, p.y, 1.1, 'ground');
      } else if (p.y >= groundAt(p.x)) {
        const gy = groundAt(p.x);
        p.alive = false; this.explode(p.x, gy, 0.6, 'ground'); this.events.push({ type: 'impact', x: p.x, y: gy, strength: 0.7 }); this.addDecal(p.x, gy, 10, 'scorch');
      } else if (p.x < -40 || p.x > W + 40 || p.y < -60) p.alive = false;
    }
  }
  private spawnTankShell(x: number, y: number) {
    if (this.enemyProjectiles.filter(p => p.alive).length >= LIMITS.enemyProjectiles) return;
    // Lob that lands on the bunker: solve with mild gravity.
    const tx = BUNKER.x + 6, ty = BUNKER.y - 4, T = Math.hypot(tx - x, ty - y) / 250;
    const vx = (tx - x) / T, vy = (ty - y - 0.5 * 70 * T * T) / T;
    this.enemyProjectiles.push({ id: this.id(), kind: 'tankShell', x, y, px: x, py: y, vx, vy, alive: true, radius: 5, angle: Math.atan2(vy, vx), trail: [] });
  }
  private spawnMissile(x: number, y: number) {
    if (this.enemyProjectiles.filter(p => p.alive).length >= LIMITS.enemyProjectiles) return;
    const n = norm(BUNKER.x - x, BUNKER.y - y), a = Math.atan2(n.y, n.x) - 0.35;
    const weave = this.elapsed >= PHASE_TIME.holdLine ? 0.48 : 0;
    this.enemyProjectiles.push({ id: this.id(), kind: 'missile', x, y, px: x, py: y, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, alive: true, radius: 7, angle: a, weave, trail: [] });
  }
  private spawnGunshipRocket(x: number, y: number, offsetY: number) {
    if (this.enemyProjectiles.filter(p => p.alive).length >= LIMITS.enemyProjectiles) return;
    const n = norm(BUNKER.x - x, (BUNKER.y + offsetY) - y), a = Math.atan2(n.y, n.x);
    this.enemyProjectiles.push({ id: this.id(), kind: 'rocket', x, y, px: x, py: y, vx: n.x * 310, vy: n.y * 310, alive: true, radius: 6, angle: a, trail: [] });
  }

  // ---- damage ---------------------------------------------------------------
  private damageAircraft(a: Aircraft, dmg: number) {
    if (!a.alive || a.state === 'dying') return;
    a.hp -= dmg; a.hitFlash = 1; this.triggerHitMarker(COLORS.warning); this.events.push({ type: 'vehicleHit', x: a.x, y: a.y }); this.addBurst(a.x, a.y, 'spark', 8, 170, COLORS.fireCore);
    if (a.hp > 0 && a.kind === 'helicopter' && a.variant === 'gunship' && a.state === 'dropTell') {
      a.dropTell = Math.min(1.15, a.dropTell + 0.45);
    }
    if (a.hp <= 0) {
      a.state = 'dying'; a.vy = a.kind === 'helicopter' ? -30 : 0; a.vx *= 0.8;
      const big = a.kind === 'transport' ? 1.8 : a.kind === 'jet' ? 1.4 : 1.1;
      this.explode(a.x, a.y, big * 0.8, 'air'); this.events.push({ type: 'vehicleDestroyed', x: a.x, y: a.y, strength: big });
      this.hitStop = a.kind === 'helicopter' ? 0.03 : 0.06;
      if (a.kind === 'transport' && !a.cargoReleased) {
        if (this.status === 'active') this.downedLoadedTransport = true;
        this.sayOnce('cargo', 'CARGO DESTROYED', 'The tank went down with its transport.', 1.6);
      }
      // Debris
      for (let i = 0; i < (a.kind === 'transport' ? 10 : 6); i++) this.addParticle(a.x, a.y, 'debris', this.fx.range(-140, 140), this.fx.range(-200, -40), this.fx.range(0.8, 1.6), this.fx.range(2, 4), 0, '#3A2A22');
    }
  }
  private damageTank(t: Tank, dmg: number) {
    if (!t.alive) return;
    t.hp -= dmg; t.hitFlash = 1; this.triggerHitMarker(COLORS.warning); this.events.push({ type: 'vehicleHit', x: t.x, y: t.y });
    if (t.hp <= 0) {
      t.alive = false; t.state = 'dead';
      this.explode(t.x, t.y, 1.8, 'big'); this.events.push({ type: 'vehicleDestroyed', x: t.x, y: t.y, strength: 2 }); this.addDecal(t.x, GROUND_Y, 30, 'wreck');
      this.hitStop = 0.06;
      for (let i = 0; i < 9; i++) this.addParticle(t.x, t.y, 'debris', this.fx.range(-150, 150), this.fx.range(-260, -60), this.fx.range(0.9, 1.6), this.fx.range(2, 4.5), 0, '#2E2620');
    }
  }
  private killTrooper(t: Trooper, how: 'shot' | 'blast' | 'splat' | 'crush') {
    if (!t.alive) return;
    t.alive = false; t.state = 'dead';
    if (how === 'crush') {
      this.triggerHitMarker(COLORS.critical);
      if (this.status === 'active') this.didDominoOrCrush = true;
    }
    if (t.officer && this.status === 'active') {
      for (const o of this.troopers) {
        if (o !== t && o.alive && (o.state === 'rallied' || o.state === 'walking' || o.state === 'windup') && Math.abs(o.x - t.x) <= 90) {
          o.state = 'stunned'; o.stateTimer = 0.85; o.vx = 0;
        }
      }
      this.say('OFFICER DOWN', '', 1.1);
    }
    this.events.push({ type: 'trooperDown', x: t.x, y: t.y });
    this.addBurst(t.x, t.y, 'debris', how === 'blast' ? 6 : 3, 110, COLORS.infantryDark);
    if (t.canopy > 0.3 && how === 'shot') this.addParticle(t.x, t.y - 24, 'rag', this.fx.range(-10, 10), -10, 1.6, 10, 0, COLORS.canopy);
  }

  private queueBunkerDamage(source: 'missile' | 'tank' | 'banzai' | 'commando') { this.pendingDamage.push(source); }
  private resolvePendingDamage(): boolean {
    const [src] = this.pendingDamage;
    if (!src) return false;
    this.pendingDamage = [];
    if (this.spawnProtection > 0 || this.damageGrace > 0) { this.events.push({ type: 'impact', x: BUNKER.x, y: BUNKER.y, strength: 0.6 }); return false; }
    this.integrity--; this.damageGrace = 0.8; this.damageVignette = 1;
    this.events.push({ type: 'bunkerHit', x: BUNKER.x, y: BUNKER.y, strength: 4 }); this.addTrauma(0.78); this.flash = 0.6; this.flashColor = COLORS.critical; this.hitStop = 0.08;
    this.explode(BUNKER.x + 10, BUNKER.y - 10, 1.4, 'big');
    const why = { missile: 'MISSILE HIT', tank: 'TANK SHELL HIT', banzai: 'OVERRUN!', commando: 'SATCHEL CHARGE!' }[src];
    if (this.integrity > 0) this.say(why, this.integrity === 1 ? 'One more hit and the position falls.' : 'The sandbags are failing.', 1.8);
    if (this.integrity <= 0) {
      this.integrity = 0; this.status = 'lost'; this.statusTimer = 0;
      this.events.push({ type: 'bunkerDestroyed', x: BUNKER.x, y: BUNKER.y, strength: 6 }); this.events.push({ type: 'lost' });
      this.addTrauma(1); this.flash = 1; this.explode(BUNKER.x, BUNKER.y - 10, 3, 'big'); this.addDecal(BUNKER.x, BUNKER.y + 4, 50, 'scorch');
      this.caption = ''; this.captionTimer = 0;
      return true;
    }
    return false;
  }

  // ---- relief finale ---------------------------------------------------------
  private beginRelief() {
    this.elapsed = MISSION_SECONDS; this.status = 'relief'; this.statusTimer = 0; this.reliefPhase = 0; this.reliefBannerAt = 0;
    for (const s of this.schedule) s.done = true;
    this.say('RELIEF INBOUND', 'Friendly strike wing on approach.', 2.4);
  }
  private awardRibbons() {
    const earned: RibbonId[] = [];
    if (this.integrity === 3) earned.push('ironRidge');
    if (this.didDominoOrCrush) earned.push('domino');
    if (!this.everOverheated && this.hotSwapVents >= 3) earned.push('coldSteel');
    if (this.downedLoadedTransport && this.interceptedMissile) earned.push('interceptor');
    this.earnedRibbons = earned;
    let changed = false;
    for (const id of earned) {
      if (!this.unlockedRibbons.has(id)) { this.unlockedRibbons.add(id); changed = true; }
    }
    if (changed) this.saveRibbons();
  }
  private updateRelief(dt: number) {
    this.statusTimer += dt;
    // Hostile rounds already in the air still count for a moment.
    if (this.statusTimer < 0.5) { this.updateEnemyProjectiles(dt); if (this.resolvePendingDamage()) return; }
    else for (const p of this.enemyProjectiles) if (p.alive) { p.alive = false; this.explode(p.x, p.y, 0.4, 'air'); }
    if (this.reliefPhase === 0 && this.statusTimer >= 0.6) {
      this.reliefPhase = 1;
      for (let i = 0; i < 3; i++) {
        const y = 90 + i * 42;
        this.friendlies.push({ id: this.id(), x: -120 - i * 70, y, px: -120 - i * 70, py: y, vx: 560, vy: 0, alive: true, fired: 0 });
      }
      this.events.push({ type: 'friendlyJet', x: 0, y: 100 });
    }
    // Enemies keep moving (minus spawning/firing) until struck.
    this.updateAircraft(dt); this.updateTroopers(dt); this.updateTanks(dt); this.updateMines(dt);
    for (const f of this.friendlies) {
      if (!f.alive) continue;
      f.px = f.x; f.py = f.y; f.x += f.vx * dt;
      // Each jet looks for the nearest unclaimed hostile just ahead and fires a rocket at it.
      const claimed = new Set(this.rockets.map(r => r.target));
      const pool: Array<{ id: number; x: number; y: number }> = [
        ...this.aircraft.filter(a => a.alive && a.state !== 'dying'), ...this.troopers.filter(t => t.alive), ...this.tanks.filter(t => t.alive), ...this.mines.filter(m => m.alive)
      ];
      for (const e of pool) {
        if (claimed.has(e.id)) continue;
        if (e.x > f.x + 40 && e.x < f.x + 260 && f.fired < 12) {
          const T = 0.45, vx = (e.x - f.x) / T, vy = (e.y - f.y) / T;
          this.rockets.push({ id: this.id(), x: f.x, y: f.y, px: f.x, py: f.y, vx, vy, target: e.id, alive: true, trail: [] });
          f.fired++; claimed.add(e.id); break;
        }
      }
      if (f.x > W + 150) f.alive = false;
    }
    for (const r of this.rockets) {
      if (!r.alive) continue;
      const tgt = [...this.aircraft, ...this.troopers, ...this.tanks, ...this.mines].find(e => e.id === r.target && e.alive);
      if (tgt) { const n = norm(tgt.x - r.x, tgt.y - r.y); r.vx = lerp(r.vx, n.x * 700, dt * 6); r.vy = lerp(r.vy, n.y * 700, dt * 6); }
      r.px = r.x; r.py = r.y; r.x += r.vx * dt; r.y += r.vy * dt; r.trail.push({ x: r.x, y: r.y }); if (r.trail.length > 10) r.trail.shift();
      if (this.fx.next() < 0.7) this.addParticle(r.x, r.y, 'smoke', 0, -10, 0.6, 2, 6, 'rgba(230,240,240,0.5)');
      const hit = tgt ? dist2(r.x, r.y, tgt.x, tgt.y) < 20 * 20 : r.y >= GROUND_Y || r.x > W + 40;
      if (hit) {
        r.alive = false; this.explode(r.x, Math.min(r.y, GROUND_Y), 1, r.y > GROUND_Y - 30 ? 'ground' : 'air');
        if (tgt) {
          if (tgt.kind === 'trooper') this.killTrooper(tgt, 'blast');
          else if (tgt.kind === 'tank') this.damageTank(tgt, 9);
          else if (tgt.kind === 'airMine') this.detonateAirMine(tgt);
          else this.damageAircraft(tgt, 9);
        }
        this.events.push({ type: 'impact', x: r.x, y: r.y, strength: 0.9 });
      }
    }
    this.rockets = this.rockets.filter(r => r.alive);
    this.updatePlayerProjectiles(dt, false);
    this.updateCosmetics(dt);
    this.cleanup();
    const hostiles = this.aircraft.filter(a => a.state !== 'dying').length + this.troopers.length + this.tanks.length + this.mines.length;
    if (this.reliefPhase === 1 && this.statusTimer > 2.2 && (hostiles === 0 || this.statusTimer > 4.5)) {
      // anything that slipped past the strike is mopped up
      for (const a of this.aircraft) if (a.state !== 'dying') this.damageAircraft(a, 9);
      for (const t of [...this.troopers]) { this.explode(t.x, t.y, 0.7, 'ground'); this.killTrooper(t, 'blast'); }
      for (const t of [...this.tanks]) this.damageTank(t, 9);
      for (const m of [...this.mines]) if (m.alive) this.detonateAirMine(m);
      this.awardRibbons();
      this.reliefPhase = 2; this.reliefBannerAt = this.statusTimer;
      this.events.push({ type: 'relief', x: W / 2, y: 150 }); this.flash = 0.5; this.flashColor = COLORS.relief;
      for (let i = 0; i < 40; i++) this.addParticle(this.fx.range(100, 860), this.fx.range(-20, 40), 'spark', this.fx.range(-30, 30), this.fx.range(40, 140), 3, 3, 0, this.fx.next() < 0.5 ? COLORS.relief : COLORS.warning);
    }
    if (this.reliefPhase === 2 && this.statusTimer - this.reliefBannerAt > 1.4) this.reliefPhase = 3;
    if (this.statusTimer > 14) this.reset();
  }

  // ---- cosmetics -------------------------------------------------------------
  explode(x: number, y: number, size: number, kind: Explosion['kind']) {
    this.explosions.push({ x, y, life: 0.42 + size * 0.12, maxLife: 0.42 + size * 0.12, radius: 30 + size * 26, kind });
    this.addTrauma(Math.min(0.45, 0.10 + size * 0.14)); this.flashAt(Math.min(0.5, 0.12 + size * 0.1));
    const n = Math.round(8 + size * 10);
    for (let i = 0; i < n; i++) {
      const a = kind === 'ground' || kind === 'big' ? this.fx.range(Math.PI * 1.05, Math.PI * 1.95) : this.fx.range(0, TAU), sp = this.fx.range(40, 150) * (0.7 + size * 0.4);
      this.addParticle(x, y, 'fire', Math.cos(a) * sp, Math.sin(a) * sp, this.fx.range(0.2, 0.5), this.fx.range(4, 8) * (0.7 + size * 0.3), 12, COLORS.fire, true);
    }
    for (let i = 0; i < n; i++) {
      const a = this.fx.range(Math.PI * 1.1, Math.PI * 1.9), sp = this.fx.range(20, 80) * (0.6 + size * 0.3);
      this.addParticle(x + this.fx.range(-8, 8), y + this.fx.range(-6, 4), 'smoke', Math.cos(a) * sp, Math.sin(a) * sp - 20, this.fx.range(1.0, 2.2) * (0.8 + size * 0.2), this.fx.range(6, 12) * (0.7 + size * 0.3), 18, 'rgba(48,38,34,0.6)');
    }
    for (let i = 0; i < n * 0.8; i++) { const a = this.fx.range(0, TAU), sp = this.fx.range(120, 320) * (0.6 + size * 0.3); this.addParticle(x, y, 'spark', Math.cos(a) * sp, Math.sin(a) * sp, this.fx.range(0.2, 0.6), 1.6, 0, COLORS.fireCore, true); }
    if (kind === 'ground' || kind === 'big') for (let i = 0; i < n; i++) { const a = this.fx.range(Math.PI * 1.15, Math.PI * 1.85), sp = this.fx.range(60, 220); this.addParticle(x, y, 'debris', Math.cos(a) * sp, Math.sin(a) * sp, this.fx.range(0.6, 1.2), this.fx.range(1.5, 3), 0, '#6A4A32'); }
  }
  private flak(x: number, y: number) {
    this.explosions.push({ x, y, life: 0.25, maxLife: 0.25, radius: 14, kind: 'flak' });
    for (let i = 0; i < 4; i++) this.addParticle(x, y, 'smoke', this.fx.range(-20, 20), this.fx.range(-20, 10), 0.9, 3, 8, 'rgba(60,55,55,0.55)');
  }
  private flashAt(k: number) { if (k > this.flash) { this.flash = k; this.flashColor = COLORS.fireCore; } }
  addParticle(x: number, y: number, kind: Particle['kind'], vx: number, vy: number, life: number, size: number, grow: number, color: string, additive = false) {
    if (this.particles.length >= LIMITS.particles) return;
    const gravity = kind === 'debris' || kind === 'brass' ? 520 : kind === 'spark' ? 260 : kind === 'smoke' ? -14 : kind === 'rag' ? 30 : kind === 'fire' ? -40 : kind === 'dust' ? 40 : 0;
    const drag = kind === 'smoke' || kind === 'dust' ? 1.6 : kind === 'fire' ? 3 : kind === 'rag' ? 0.8 : 0.4;
    this.particles.push({ id: 0, x, y, px: x, py: y, vx, vy, alive: true, life, maxLife: life, size, grow, color, gravity, drag, kind, spin: this.fx.range(-8, 8), angle: this.fx.range(0, TAU), additive });
  }
  private addBurst(x: number, y: number, kind: Particle['kind'], count: number, speed: number, color: string) {
    for (let i = 0; i < count; i++) { const a = this.fx.range(0, TAU), s = this.fx.range(speed * 0.3, speed); this.addParticle(x, y, kind, Math.cos(a) * s, Math.sin(a) * s, this.fx.range(0.25, 0.6), this.fx.range(1.5, 3), kind === 'dust' ? 5 : 0, color, kind === 'spark'); }
  }
  private addDecal(x: number, y: number, r: number, kind: Decal['kind']) {
    this.decals.push({ x, y, r, life: kind === 'wreck' ? 45 : 30, kind, seed: this.fx.next() * 1000 });
    if (this.decals.length > LIMITS.decals) this.decals.shift();
  }
  private updateCosmetics(dt: number) {
    for (let i = 0; i < 3 - this.integrity; i++) {
      if (this.fx.next() < dt * 9) {
        const x = BUNKER.x - 40 + i * 38, y = BUNKER.y - 4;
        this.addParticle(x, y, 'smoke', this.fx.range(-5, 5), -30, 1.2, 3, 10, 'rgba(40,34,30,0.5)');
      }
    }
    for (const e of this.explosions) e.life -= dt;
    for (const d of this.decals) d.life -= dt;
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.px = p.x; p.py = p.y; p.life -= dt; if (p.life <= 0) { p.alive = false; continue; }
      p.vy += p.gravity * dt; const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.size += p.grow * dt; p.angle += p.spin * dt;
      if ((p.kind === 'debris' || p.kind === 'brass') && p.y > groundAt(p.x)) { p.y = groundAt(p.x); p.vy *= -0.3; p.vx *= 0.6; }
    }
  }
  private cleanup() {
    this.aircraft = this.aircraft.filter(a => a.alive); this.troopers = this.troopers.filter(t => t.alive); this.tanks = this.tanks.filter(t => t.alive); this.mines = this.mines.filter(m => m.alive);
    this.aaShells = this.aaShells.filter(s => s.alive); this.mortarShells = this.mortarShells.filter(m => m.alive); this.enemyProjectiles = this.enemyProjectiles.filter(p => p.alive);
    this.explosions = this.explosions.filter(e => e.life > 0); this.particles = this.particles.filter(p => p.alive); this.decals = this.decals.filter(d => d.life > 0);
    this.banzai = this.banzai.filter(g => !g.resolved); this.friendlies = this.friendlies.filter(f => f.alive);
  }
  private contextCaptions() {
    if (this.elapsed > 8 && this.troopers.some(t => t.state === 'rallied')) this.sayOnce('rally', 'TROOPS GATHERING', 'Three at the cactus will charge. Mortar them (SPACE).', 2.6);
    if (this.tanks.some(t => t.state === 'aiming')) this.sayOnce('tankAim', 'TANK AIMING', 'A mortar hit spoils its shot.', 2);
  }
  private id() { return this.nextId++; }
}
