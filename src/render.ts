import { assets, drawSpriteAt, type Sprite } from './assets.js';
import { BUNKER, CACTUS, COLORS, GROUND_Y, H, MISSION_SECONDS, MORTAR_ORIGIN, PHASES, PIVOT, RALLY_X, RIBBONS, SANDBAG_OVERLAY, UNITS, W, WEAPONS, groundAt } from './config.js';
import { clamp, lerp, smoothstep } from './collision.js';
import type { Game } from './game.js';
import type { Aircraft, Kinematic, Particle, Tank, Trooper } from './types.js';

const TAU = Math.PI * 2;
let clock = 0;
const pos = (k: Kinematic, a: number) => ({ x: lerp(k.px, k.x, a), y: lerp(k.py, k.y, a) });

// Pre-rendered radial puff sprites eliminate hundreds of per-frame CanvasGradient allocations.
// Cleared on canvas contextrestored so evicted offscreen canvases are rebuilt automatically.
const PUFF_SIZE = 64;
const puffCache = new Map<string, HTMLCanvasElement>();
export function resetRenderCaches() { puffCache.clear(); }
function clearColor(c: string) {
  return c.startsWith('rgba(') ? c.replace(/,\s*[\d.]+\)$/, ',0)') : 'rgba(0,0,0,0)';
}
function getPuff(color: string, fire = false): HTMLCanvasElement {
  const key = fire ? 'fire' : color;
  let c = puffCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = PUFF_SIZE; c.height = PUFF_SIZE;
  const pctx = c.getContext('2d');
  if (pctx) {
    const half = PUFF_SIZE / 2;
    const gr = pctx.createRadialGradient(half, half, 0, half, half, half);
    if (fire) {
      gr.addColorStop(0, 'rgba(255,240,200,0.9)'); gr.addColorStop(0.5, 'rgba(255,150,50,0.6)'); gr.addColorStop(1, 'rgba(200,60,20,0)');
    } else {
      gr.addColorStop(0, color); gr.addColorStop(0.45, color); gr.addColorStop(1, clearColor(color));
    }
    pctx.fillStyle = gr; pctx.fillRect(0, 0, PUFF_SIZE, PUFF_SIZE);
  }
  puffCache.set(key, c);
  return c;
}

const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null;

export function render(ctx: CanvasRenderingContext2D, g: Game, alpha: number, scaleX: number, scaleY: number, dt: number) {
  clock += dt;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const dusk = duskAmount(g);
  const amp = reducedMotion?.matches ? 0 : g.shake * g.shake;
  const sx = amp > 0.001 ? (Math.sin(g.shakePhase) * 0.65 + Math.sin(g.shakePhase * 1.73 + 1.1) * 0.35) * amp * 6 : 0;
  const sy = amp > 0.001 ? (Math.cos(g.shakePhase * 1.29 + 0.7) * 0.65 + Math.sin(g.shakePhase * 2.11) * 0.35) * amp * 4.5 : 0;
  ctx.save(); ctx.translate(sx, sy);
  drawBackdrop(ctx, dusk);
  drawDecals(ctx, g);
  drawCactus(ctx, g);
  drawShadows(ctx, g, alpha);
  drawRallyMarker(ctx, g);
  drawTanks(ctx, g, alpha);
  drawTroopers(ctx, g, alpha);
  drawMines(ctx, g, alpha);
  drawAircraft(ctx, g, alpha);
  drawFriendlies(ctx, g, alpha);
  drawProjectiles(ctx, g, alpha);
  drawExplosions(ctx, g);
  drawParticles(ctx, g, alpha, false);
  drawBunker(ctx, g, dusk);
  drawParticles(ctx, g, alpha, true);
  drawAimAids(ctx, g);
  drawWarnings(ctx, g);
  ctx.restore();
  drawGrade(ctx, g, dusk);
  drawHud(ctx, g);
  drawCaption(ctx, g);
  drawFooter(ctx, g);
  drawStatus(ctx, g);
  drawCursor(ctx, g);
}

function duskAmount(g: Game) { return smoothstep(0.18, 1, g.elapsed / MISSION_SECONDS); }

// ---- world --------------------------------------------------------------------
function drawPlateWithBleed(ctx: CanvasRenderingContext2D, img: HTMLImageElement) {
  const pad = 10, iw = img.naturalWidth, ih = img.naturalHeight;
  ctx.drawImage(img, 0, 0, W, H);
  // Clamped edge strips prevent black borders during unified world camera shake without zooming.
  ctx.drawImage(img, 0, 0, iw, 2, -pad, -pad, W + pad * 2, pad);
  ctx.drawImage(img, 0, ih - 2, iw, 2, -pad, H, W + pad * 2, pad);
  ctx.drawImage(img, 0, 0, 2, ih, -pad, 0, pad, H);
  ctx.drawImage(img, iw - 2, 0, 2, ih, W, 0, pad, H);
}
function drawBackdrop(ctx: CanvasRenderingContext2D, dusk: number) {
  if (assets.plateDay) drawPlateWithBleed(ctx, assets.plateDay);
  else {
    const pad = 10;
    const gr = ctx.createLinearGradient(0, -pad, 0, GROUND_Y); gr.addColorStop(0, '#3C74B5'); gr.addColorStop(1, '#F2D3A0');
    ctx.fillStyle = gr; ctx.fillRect(-pad, -pad, W + pad * 2, H + pad * 2);
    ctx.fillStyle = '#D9A86A'; ctx.fillRect(-pad, GROUND_Y - 80, W + pad * 2, 90);
    ctx.fillStyle = '#5A3A28'; ctx.fillRect(-pad, GROUND_Y + 8, W + pad * 2, H + pad);
    drawKnollFallback(ctx);
  }
  if (assets.plateDusk && dusk > 0.001) { ctx.globalAlpha = dusk; drawPlateWithBleed(ctx, assets.plateDusk); ctx.globalAlpha = 1; }
}
function drawKnollFallback(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#9A6B45'; ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= 430; x += 10) ctx.lineTo(x, groundAt(x)); ctx.lineTo(430, H); ctx.closePath(); ctx.fill();
}

function drawDecals(ctx: CanvasRenderingContext2D, g: Game) {
  for (const d of g.decals) {
    const a = Math.min(1, d.life / 6) * (d.kind === 'wreck' ? 0.8 : 0.55);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(d.x, d.y + 2);
    const r = d.r;
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, d.kind === 'crater' ? 'rgba(40,26,18,0.9)' : 'rgba(25,18,14,0.9)'); gr.addColorStop(1, 'rgba(40,26,18,0)');
    ctx.fillStyle = gr; ctx.scale(1, 0.28); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.restore();
    if (d.kind === 'wreck') {
      ctx.save(); ctx.globalAlpha = a * 0.9; ctx.fillStyle = '#2B201A';
      const s = d.seed;
      // a few irregular charred shards
      for (let i = 0; i < 4; i++) {
        const ox = Math.sin(s + i * 2.1) * r * 0.55, w = 4 + ((s * (i + 3)) % 6), h = 2 + ((s * (i + 1)) % 4);
        ctx.beginPath(); ctx.moveTo(d.x + ox - w / 2, d.y + 1); ctx.lineTo(d.x + ox - w * 0.2, d.y - h); ctx.lineTo(d.x + ox + w * 0.4, d.y - h * 0.6); ctx.lineTo(d.x + ox + w / 2, d.y + 1); ctx.closePath(); ctx.fill();
      }
      // lingering soft smoke column
      if (d.life > 18) {
        const puff = getPuff('rgba(50,42,38,0.32)');
        const fade = Math.min(1, (d.life - 18) / 6);
        for (let i = 0; i < 6; i++) {
          const t = (clock * 0.22 + i / 6 + s) % 1, y = d.y - 4 - t * 80, x = d.x + Math.sin(t * 4 + s) * 6 + t * 18, rad = 5 + t * 16;
          ctx.globalAlpha = (1 - t) * fade;
          ctx.drawImage(puff, x - rad, y - rad, rad * 2, rad * 2);
        }
      }
      ctx.restore();
    }
  }
}

function drawCactus(ctx: CanvasRenderingContext2D, g: Game) {
  const s = assets.sprites.cactus;
  const x = CACTUS.x, y = CACTUS.y + 2;
  if (s) ctx.drawImage(s.img, x - s.w / 2, y - s.h, s.w, s.h);
  else {
    ctx.fillStyle = '#3F7A3A'; ctx.strokeStyle = '#1E3A1C'; ctx.lineWidth = 2;
    const part = (px: number, py: number, w: number, h: number) => { ctx.beginPath(); ctx.roundRect(px, py, w, h, w / 2); ctx.fill(); ctx.stroke(); };
    part(x - 6, y - 58, 12, 58); part(x - 22, y - 40, 9, 22); part(x - 22, y - 24, 18, 8); part(x + 12, y - 48, 9, 24); part(x + 4, y - 30, 17, 8);
  }
  if (g.christmas) {
    const h = s ? s.h : 58, cols = ['#FF4040', '#FFD040', '#40C0FF', '#FF80FF'];
    for (let i = 0; i < 9; i++) {
      const tw = 0.5 + 0.5 * Math.sin(clock * 4 + i * 1.7);
      ctx.fillStyle = cols[i % 4]!; ctx.globalAlpha = 0.6 + tw * 0.4;
      ctx.beginPath(); ctx.arc(x + Math.sin(i * 2.3) * 9, y - 8 - (i / 9) * (h - 14), 2.4, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = '#FFE070'; star(ctx, x, y - h - 4, 6);
  }
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
}

function drawShadows(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  ctx.fillStyle = 'rgba(40,20,10,0.22)';
  const shadow = (x: number, y: number, w: number) => {
    const gy = groundAt(x), h = gy - y; if (h < 0) return;
    const k = clamp(1 - h / 420, 0.15, 1);
    ctx.globalAlpha = k; ctx.beginPath(); ctx.ellipse(x - h * 0.12, gy + 1, w * (0.6 + 0.4 * k), 2.5 + 2 * k, 0, 0, TAU); ctx.fill();
  };
  for (const c of g.aircraft) { if (c.kind === 'jet' && c.state === 'warning') continue; const p = pos(c, a); shadow(p.x, p.y, c.kind === 'transport' ? 70 : 34); }
  for (const t of g.troopers) if (t.state === 'parachute' || t.state === 'hardFall' || t.state === 'falling') { const p = pos(t, a); shadow(p.x, p.y, 8); }
  for (const m of g.mines) if (m.alive) { const p = pos(m, a); shadow(p.x, p.y, 12); }
  for (const t of g.tanks) if (t.state === 'descending' || t.state === 'hardFall') { const p = pos(t, a); shadow(p.x, p.y, 24); }
  ctx.globalAlpha = 1;
}

function drawRallyMarker(ctx: CanvasRenderingContext2D, g: Game) {
  const n = g.troopers.filter(t => t.state === 'rallied' || t.state === 'windup').length;
  if (n === 0) return;
  const need = g.banzaiSize();
  ctx.save(); ctx.translate(RALLY_X + 30, GROUND_Y + 14);
  for (let i = 0; i < need; i++) { ctx.fillStyle = i < n ? COLORS.hostile : 'rgba(255,240,220,0.25)'; ctx.beginPath(); ctx.arc(-((need - 1) * 7) / 2 + i * 7, 0, 2.6, 0, TAU); ctx.fill(); }
  ctx.restore();
}

// ---- aircraft -------------------------------------------------------------------
function drawSprite(ctx: CanvasRenderingContext2D, s: Sprite, flash: number) { drawSpriteAt(ctx, s, 0, 0, flash); }
function drawAircraft(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  for (const c of g.aircraft) {
    if (!c.alive || (c.kind === 'jet' && c.state === 'warning')) continue;
    const p = pos(c, a);
    ctx.save(); ctx.translate(p.x, p.y);
    if (c.state === 'dying') ctx.rotate(c.kind === 'helicopter' ? Math.sin(c.spin) * 0.6 + c.spin * 0.15 : -c.spin * 0.25);
    else ctx.rotate(c.tilt);
    if (c.kind === 'helicopter') drawHeli(ctx, c, g);
    else if (c.kind === 'transport') drawTransport(ctx, c);
    else drawJet(ctx, c);
    ctx.restore();
  }
}
function drawHeli(ctx: CanvasRenderingContext2D, h: Aircraft & { kind: 'helicopter' }, g: Game) {
  const s = assets.sprites.heli;
  const gunship = h.variant === 'gunship';
  if (s) {
    if (gunship) drawSpriteAt(ctx, s, 0, 0, h.hitFlash, false, 'brightness(0.76) contrast(1.22)');
    else drawSprite(ctx, s, h.hitFlash);
  } else {
    ctx.fillStyle = gunship ? '#5D544E' : '#C79A62'; ctx.beginPath(); ctx.ellipse(-8, 0, 26, 13, 0, 0, TAU); ctx.fill(); ctx.fillRect(10, -5, 32, 6);
  }
  const w = s?.w ?? 84, hh = s?.h ?? 36;
  if (gunship) {
    // underslung twin rocket pods + red warhead tips
    ctx.fillStyle = '#2B282B';
    ctx.beginPath(); ctx.roundRect(-w * 0.22, hh * 0.16, 18, 7, 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-w * 0.08, hh * 0.22, 16, 6, 2); ctx.fill();
    ctx.fillStyle = COLORS.hostile;
    ctx.fillRect(-w * 0.24, hh * 0.175, 3, 2); ctx.fillRect(-w * 0.24, hh * 0.215, 3, 2);
    ctx.fillRect(-w * 0.10, hh * 0.235, 3, 2.5);
  }
  // main rotor: blurred disc + two flickering blades
  const mx = -w * 0.08, my = -hh * 0.5 - 1, R = w * 0.56, spin = clock * 38 + h.id;
  ctx.fillStyle = 'rgba(40,40,40,0.16)'; ctx.beginPath(); ctx.ellipse(mx, my, R, 2.6, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,30,0.75)'; ctx.lineWidth = 2;
  for (let i = 0; i < 2; i++) { const k = Math.cos(spin + i * Math.PI); ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + k * R, my + Math.sin(spin + i * Math.PI) * 1.2); ctx.stroke(); }
  // tail rotor
  const tx = w * 0.43, ty = -hh * 0.18;
  ctx.fillStyle = 'rgba(40,40,40,0.25)'; ctx.beginPath(); ctx.arc(tx, ty, 8, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,30,0.7)'; ctx.lineWidth = 1.5; const ts = clock * 45;
  ctx.beginPath(); ctx.moveTo(tx + Math.cos(ts) * 8, ty + Math.sin(ts) * 8); ctx.lineTo(tx - Math.cos(ts) * 8, ty - Math.sin(ts) * 8); ctx.stroke();
  if (h.state === 'dropTell') {
    const k = 0.5 + 0.5 * Math.sin(clock * 30);
    if (gunship) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,61,110,${0.55 + k * 0.45})`;
      ctx.beginPath(); ctx.arc(-w * 0.32, hh * 0.14, 4.5 + k * 2.2, 0, TAU); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = `rgba(255,197,80,${0.5 + k * 0.5})`; ctx.beginPath(); ctx.moveTo(-6, hh * 0.45); ctx.lineTo(6, hh * 0.45); ctx.lineTo(0, hh * 0.45 + 8); ctx.closePath(); ctx.fill();
    }
  }
  if (gunship && h.hp < h.maxHp && h.state !== 'dying') {
    for (let i = 0; i < h.maxHp; i++) { ctx.fillStyle = i < h.hp ? COLORS.warning : 'rgba(0,0,0,0.35)'; ctx.fillRect(-8 + i * 9, -hh * 0.65, 7, 3); }
  }
  if (h.commando && !h.commandoDone && h.state !== 'dying' && g.status === 'active') {
    const pulse = 0.5 + 0.5 * Math.sin(clock * 18);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,61,110,${0.45 + 0.55 * pulse})`;
    ctx.beginPath(); ctx.arc(-w * 0.32, hh * 0.12, 4 + pulse * 1.8, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = COLORS.critical; ctx.font = '700 10px system-ui'; ctx.textAlign = 'center'; ctx.fillText('!', 0, -hh * 0.5 - 10);
  }
}
function drawTransport(ctx: CanvasRenderingContext2D, t: Aircraft & { kind: 'transport' }) {
  const s = assets.sprites.transport;
  const w = s?.w ?? 168, hh = s?.h ?? 74;
  if (t.state === 'dropTell' && !t.cargoReleased) {
    // open rear ramp + pulsing jump light
    ctx.fillStyle = '#1E1612'; ctx.beginPath(); ctx.moveTo(w * 0.18, hh * 0.18); ctx.lineTo(w * 0.36, hh * 0.18); ctx.lineTo(w * 0.32, hh * 0.42); ctx.closePath(); ctx.fill();
  }
  if (s) drawSprite(ctx, s, t.hitFlash);
  else { ctx.fillStyle = '#C79A62'; ctx.beginPath(); ctx.ellipse(0, 4, 80, 14, 0, 0, TAU); ctx.fill(); }
  // propellers (side-on discs at the nacelle fronts)
  for (const [px, py] of [[-w * 0.2, hh * 0.05], [-w * 0.165, hh * 0.19]] as const) {
    ctx.fillStyle = 'rgba(30,30,30,0.18)'; ctx.beginPath(); ctx.ellipse(px, py, 2.4, 13, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(20,20,20,0.55)'; ctx.lineWidth = 2; const k = Math.sin(clock * 50 + px);
    ctx.beginPath(); ctx.moveTo(px, py - 13 * k); ctx.lineTo(px, py + 13 * k); ctx.stroke();
  }
  if (t.state === 'dropTell' && !t.cargoReleased) {
    const k = 0.5 + 0.5 * Math.sin(clock * 24);
    ctx.fillStyle = `rgba(255,197,80,${0.4 + k * 0.6})`; ctx.beginPath(); ctx.arc(w * 0.28, hh * 0.2, 3, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(255,197,80,${0.3 + k * 0.5})`; ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) { const yy = hh * 0.5 + 4 + i * 7; ctx.beginPath(); ctx.moveTo(w * 0.22, yy); ctx.lineTo(w * 0.28, yy + 5); ctx.lineTo(w * 0.34, yy); ctx.stroke(); }
  }
  // hp pips
  if (t.hp < t.maxHp && t.state !== 'dying') for (let i = 0; i < t.maxHp; i++) { ctx.fillStyle = i < t.hp ? COLORS.warning : 'rgba(0,0,0,0.35)'; ctx.fillRect(-12 + i * 9, -hh * 0.62, 7, 3); }
}
function drawJet(ctx: CanvasRenderingContext2D, j: Aircraft & { kind: 'jet' }) {
  const s = assets.sprites.jet, w = s?.w ?? 82;
  // afterburner
  const fl = 14 + Math.sin(clock * 60) * 4;
  const gr = ctx.createLinearGradient(w * 0.44, 0, w * 0.44 + fl * 2, 0); gr.addColorStop(0, 'rgba(255,250,220,0.95)'); gr.addColorStop(0.4, 'rgba(255,170,60,0.8)'); gr.addColorStop(1, 'rgba(255,90,40,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(w * 0.44, -4); ctx.lineTo(w * 0.44 + fl * 2, 0); ctx.lineTo(w * 0.44, 5); ctx.closePath(); ctx.fill();
  if (s) drawSprite(ctx, s, j.hitFlash);
  else { ctx.fillStyle = '#C79A62'; ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(30, -8); ctx.lineTo(30, 8); ctx.closePath(); ctx.fill(); }
  if (j.lockStarted && !j.fired && Math.sin(clock * 40) > 0) { ctx.fillStyle = COLORS.critical; ctx.beginPath(); ctx.arc(-w * 0.1, 12, 3.5, 0, TAU); ctx.fill(); }
}

function drawFriendlies(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  const s = assets.sprites.jet;
  for (const f of g.friendlies) {
    const p = pos(f, a);
    ctx.save(); ctx.translate(p.x, p.y);
    const w = s?.w ?? 82;
    const gr = ctx.createLinearGradient(-w * 0.44, 0, -w * 0.44 - 30, 0); gr.addColorStop(0, 'rgba(220,255,255,0.95)'); gr.addColorStop(1, 'rgba(80,200,255,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-w * 0.44, -4); ctx.lineTo(-w * 0.44 - 30, 0); ctx.lineTo(-w * 0.44, 5); ctx.closePath(); ctx.fill();
    if (s) drawSpriteAt(ctx, s, 0, 0, 0, true, 'hue-rotate(165deg) saturate(0.75) brightness(1.05)');
    else { ctx.fillStyle = '#4FA9C8'; ctx.beginPath(); ctx.moveTo(40, 0); ctx.lineTo(-30, -8); ctx.lineTo(-30, 8); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  for (const r of g.rockets) {
    const p = pos(r, a);
    ctx.strokeStyle = 'rgba(200,255,250,0.8)'; ctx.lineWidth = 2; ctx.beginPath();
    r.trail.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)); ctx.stroke();
    ctx.fillStyle = COLORS.relief; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill();
  }
}

// ---- ground units ---------------------------------------------------------------
function drawTanks(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  for (const t of g.tanks) { if (!t.alive) continue; drawTank(ctx, t, pos(t, a)); }
}
function drawTank(ctx: CanvasRenderingContext2D, t: Tank, p: { x: number; y: number }) {
  const s = assets.sprites.tank, w = s?.w ?? 64, h = s?.h ?? 35;
  const air = t.state === 'descending' || t.state === 'hardFall';
  if (air && t.canopy) drawCanopy(ctx, p.x, p.y - h * 0.45, 1, 42, 30, Math.sin(clock * 1.6 + t.id) * 0.06, true);
  ctx.save(); ctx.translate(p.x + t.recoil * 2.5, p.y);
  if (air) ctx.rotate(Math.sin(clock * 2 + t.id) * 0.05);
  // barrel from the turret mantlet (shared with sim muzzle calculation)
  const bx = UNITS.tankBarrelOffset.x, by = UNITS.tankBarrelOffset.y, len = UNITS.tankBarrelLen - t.recoil * 6;
  ctx.strokeStyle = '#3A2E24'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(t.barrel) * len, by + Math.sin(t.barrel) * len); ctx.stroke();
  ctx.strokeStyle = '#8D7556'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(t.barrel) * (len - 1), by + Math.sin(t.barrel) * (len - 1)); ctx.stroke();
  ctx.lineCap = 'butt';
  if (s) drawSpriteAt(ctx, s, 0, 0, t.hitFlash);
  else { ctx.fillStyle = '#B48A5A'; ctx.fillRect(-28, -6, 56, 14); ctx.fillRect(-14, -16, 26, 11); }
  if (t.state === 'aiming') {
    const k = 1 - clamp(t.stateTimer / UNITS.tankAimTime, 0, 1), tip = { x: bx + Math.cos(t.barrel) * len, y: by + Math.sin(t.barrel) * len };
    if (t.stateTimer <= 0.55) {
      const pulse = 0.5 + 0.5 * Math.sin(clock * 28);
      ctx.save();
      ctx.strokeStyle = `rgba(255,75,55,${(0.22 + 0.25 * k) * (0.7 + 0.3 * pulse)})`;
      ctx.lineWidth = 1.2; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(BUNKER.x - (p.x + t.recoil * 2.5), BUNKER.y - p.y); ctx.stroke();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,${200 - k * 120},80,${0.35 + k * 0.6})`;
    ctx.beginPath(); ctx.arc(tip.x, tip.y, 3 + k * 5 + Math.sin(clock * 40) * 1.5, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
  }
  if (!air && t.hp < 2) { ctx.fillStyle = 'rgba(255,120,40,0.7)'; ctx.beginPath(); ctx.arc(w * 0.1 + Math.sin(clock * 20) * 1, -h * 0.4, 2.5, 0, TAU); ctx.fill(); }
  ctx.restore();
}

function drawCanopy(ctx: CanvasRenderingContext2D, x: number, y: number, open: number, wide: number, lines: number, swing: number, big = false, officer = false) {
  const r = wide * (0.25 + 0.75 * open), hh = r * 0.62 * (0.6 + 0.4 * open);
  ctx.save(); ctx.translate(x, y); ctx.rotate(swing);
  ctx.strokeStyle = 'rgba(60,50,40,0.6)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(-r * 0.92, -lines); ctx.lineTo(0, 0); ctx.lineTo(r * 0.92, -lines); ctx.moveTo(-r * 0.4, -lines - hh * 0.2); ctx.lineTo(0, 0); ctx.lineTo(r * 0.4, -lines - hh * 0.2); ctx.stroke();
  ctx.translate(0, -lines);
  ctx.fillStyle = officer ? '#B83232' : COLORS.canopy; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r, -hh * 1.3, r, -hh * 1.3, r, 0);
  for (let i = 3; i >= -3; i--) ctx.quadraticCurveTo(i * r / 3.5 + r / 7, -hh * 0.18, i * r / 3.5 - r / 7 + (i === -3 ? -r / 7 : 0), 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = officer ? '#FFD24D' : big ? '#8C6F4A' : COLORS.canopyStripe; ctx.beginPath(); ctx.moveTo(-r * 0.25, 0); ctx.bezierCurveTo(-r * 0.25, -hh * 1.1, r * 0.25, -hh * 1.1, r * 0.25, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,50,40,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r, -hh * 1.3, r, -hh * 1.3, r, 0); ctx.stroke();
  ctx.restore();
}

function drawTroopers(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  for (const t of g.troopers) { if (!t.alive) continue; drawTrooper(ctx, t, pos(t, a), g); }
}
function drawTrooper(ctx: CanvasRenderingContext2D, t: Trooper, p: { x: number; y: number }, g: Game) {
  const air = t.state === 'parachute' || t.state === 'falling' || t.state === 'hardFall';
  const y = p.y + (air ? 0 : t.depth * 0.4);
  if (t.state === 'parachute' && t.canopy > 0) drawCanopy(ctx, p.x, y - 8, t.canopy, 17, 18, t.swing, false, t.officer);
  ctx.save(); ctx.translate(p.x, y); ctx.scale(1.3, 1.3);
  if (t.state === 'parachute') ctx.rotate(t.swing * 0.6);
  if (t.state === 'hardFall' || t.state === 'falling') ctx.rotate(Math.sin(t.phase * 14) * 0.5);
  const run = t.state === 'walking' || t.state === 'charging' || t.state === 'climbing';
  const stunned = t.state === 'stunned';
  const lean = t.state === 'charging' || t.state === 'climbing' ? -0.35 : t.state === 'windup' ? 0.15 : 0;
  const stride = run ? Math.sin(t.phase * (t.state === 'walking' ? 13 : 19)) : 0;
  if (stunned) ctx.rotate(Math.PI / 2 * 0.9);
  ctx.rotate(lean);
  ctx.lineCap = 'round';
  // legs
  ctx.strokeStyle = COLORS.infantryDark; ctx.lineWidth = 2.6;
  const flail = t.state === 'hardFall' ? Math.sin(t.phase * 30) * 0.9 : 0;
  ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(-stride * 3.5 + flail * 3, 9); ctx.moveTo(0, 2); ctx.lineTo(stride * 3.5 - flail * 3, 9); ctx.stroke();
  // torso
  ctx.strokeStyle = t.officer ? '#46542B' : COLORS.infantry; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, -5); ctx.stroke();
  // arms + rifle
  ctx.strokeStyle = COLORS.infantryDark; ctx.lineWidth = 2;
  if (air && t.state !== 'hardFall') { ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(-4, -10); ctx.moveTo(0, -4); ctx.lineTo(4, -10); ctx.stroke(); }
  else if (t.state === 'hardFall') { ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(-6, -6 + flail * 4); ctx.moveTo(0, -4); ctx.lineTo(6, -6 - flail * 4); ctx.stroke(); }
  else {
    const raise = t.state === 'windup' ? Math.sin(clock * 16 + t.id) * 2 - 4 : 0;
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(-5, -2 + raise); ctx.stroke();
    if (t.commando && t.state === 'ledge') {
      ctx.fillStyle = '#3B2820'; ctx.fillRect(-7.5, -3.5, 4.5, 3.8);
      if (Math.sin(clock * 26) > 0) { ctx.fillStyle = COLORS.critical; ctx.beginPath(); ctx.arc(-5.3, -1.6, 1.5, 0, TAU); ctx.fill(); }
    } else {
      ctx.strokeStyle = '#2A221C'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-1, -1 + raise); ctx.lineTo(-10, -4 + raise * 1.6); ctx.stroke();
      if (t.state === 'windup' || t.state === 'charging' || t.state === 'climbing') { ctx.fillStyle = '#E8E8E0'; ctx.beginPath(); ctx.arc(-10.5, -4.5 + raise * 1.6, 1, 0, TAU); ctx.fill(); }
    }
  }
  // helmet / officer peaked cap
  if (t.officer) {
    ctx.fillStyle = '#2F3A1E'; ctx.beginPath(); ctx.arc(0, -8.5, 3.5, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#FFD24D'; ctx.fillRect(-3.5, -8.8, 7, 1.2);
    ctx.fillStyle = '#1C2214'; ctx.fillRect(-4.8, -8, 3.2, 1.1);
  } else {
    ctx.fillStyle = '#4A5A2C'; ctx.beginPath(); ctx.arc(0, -8, 3.4, Math.PI, 0); ctx.fill();
  }
  ctx.fillStyle = '#D9A47C'; ctx.beginPath(); ctx.arc(-0.5, -7, 2.2, 0, Math.PI); ctx.fill();
  ctx.restore();
  if (t.officer && !air && !stunned) {
    // bright gold officer chevron above head
    const cy = y - 19 + Math.sin(clock * 8 + t.id) * 1.2;
    ctx.strokeStyle = '#FFD24D'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x - 4, cy + 2); ctx.lineTo(p.x, cy - 2); ctx.lineTo(p.x + 4, cy + 2); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (stunned) { ctx.fillStyle = COLORS.warning; for (let i = 0; i < 3; i++) { const ang = clock * 6 + i * TAU / 3; ctx.beginPath(); ctx.arc(p.x + Math.cos(ang) * 6, y - 8 + Math.sin(ang) * 2, 1.2, 0, TAU); ctx.fill(); } }
  if (t.commando && (t.state === 'parachute' || t.state === 'ledge') && g.status === 'active') {
    ctx.strokeStyle = COLORS.critical; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(clock * 20);
    ctx.beginPath(); ctx.arc(p.x, y - 4, 13, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
}

function drawMines(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  for (const m of g.mines) {
    if (!m.alive) continue;
    const p = pos(m, a);
    const swing = Math.sin(clock * 2.1 + m.id) * 0.14;
    // dark charcoal parachute with crimson trim
    ctx.save(); ctx.translate(p.x, p.y - 8); ctx.rotate(swing);
    const r = 18, hh = 11, lines = 16;
    ctx.strokeStyle = 'rgba(40,36,36,0.7)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(-r * 0.9, -lines); ctx.lineTo(0, 0); ctx.lineTo(r * 0.9, -lines); ctx.moveTo(-r * 0.35, -lines - hh * 0.15); ctx.lineTo(0, 0); ctx.lineTo(r * 0.35, -lines - hh * 0.15); ctx.stroke();
    ctx.translate(0, -lines);
    ctx.fillStyle = '#2B282C'; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r, -hh * 1.3, r, -hh * 1.3, r, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#A8263A'; ctx.beginPath(); ctx.moveTo(-r * 0.28, 0); ctx.bezierCurveTo(-r * 0.28, -hh * 1.15, r * 0.28, -hh * 1.15, r * 0.28, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,16,18,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r, -hh * 1.3, r, -hh * 1.3, r, 0); ctx.stroke();
    ctx.restore();

    // spiked black mine body + pulsing crimson LED
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(swing * 0.5);
    ctx.strokeStyle = '#1B191D'; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const ang = i * (TAU / 8);
      ctx.beginPath(); ctx.moveTo(Math.cos(ang) * 7, Math.sin(ang) * 7); ctx.lineTo(Math.cos(ang) * 12, Math.sin(ang) * 12); ctx.stroke();
    }
    ctx.fillStyle = '#242228'; ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#4B4652'; ctx.lineWidth = 1; ctx.stroke();
    const pulse = 0.5 + 0.5 * Math.sin(m.pulse * 14);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,61,110,${0.55 + 0.45 * pulse})`;
    ctx.beginPath(); ctx.arc(0, 0, 3 + pulse * 1.8, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    // outer faint blast hint ring on pulse peak
    ctx.strokeStyle = `rgba(255,61,110,${0.18 + 0.22 * pulse})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, 14 + pulse * 2, 0, TAU); ctx.stroke();
  }
}

// ---- projectiles ------------------------------------------------------------------
function drawProjectiles(ctx: CanvasRenderingContext2D, g: Game, a: number) {
  ctx.globalCompositeOperation = 'lighter';
  for (const s of g.aaShells) {
    if (!s.alive) continue;
    const curving = s.turnRate > 0.008;
    for (let i = 1; i < s.trail.length; i++) {
      const p0 = s.trail[i - 1]!, p1 = s.trail[i]!, k = i / s.trail.length;
      ctx.strokeStyle = curving ? `rgba(220,252,255,${k * 0.85})` : `rgba(150,240,255,${k * 0.55})`;
      ctx.lineWidth = (curving ? 1.8 : 1) + k * (curving ? 2.8 : 2);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    const p = pos(s, a);
    const r = curving ? 8.5 : 7;
    const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.4, curving ? 'rgba(200,250,255,0.85)' : 'rgba(160,240,255,0.7)'); gr.addColorStop(1, 'rgba(120,220,255,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const m of g.mortarShells) {
    if (!m.alive) continue;
    ctx.strokeStyle = 'rgba(225,215,240,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([2, 4]); ctx.beginPath();
    m.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); ctx.setLineDash([]);
    const p = pos(m, a); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(m.vy, m.vx));
    ctx.fillStyle = '#2A2630'; ctx.beginPath(); ctx.ellipse(0, 0, 6, 3.2, 0, 0, TAU); ctx.fill(); ctx.fillStyle = COLORS.mortar; ctx.fillRect(-7, -2, 3, 4); ctx.restore();
  }
  for (const pr of g.enemyProjectiles) {
    if (!pr.alive) continue;
    const p = pos(pr, a);
    if (pr.kind === 'missile') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(pr.angle);
      ctx.globalCompositeOperation = 'lighter'; const fl = 8 + Math.sin(clock * 70) * 3;
      ctx.fillStyle = 'rgba(255,190,90,0.9)'; ctx.beginPath(); ctx.moveTo(-8, -2.5); ctx.lineTo(-8 - fl, 0); ctx.lineTo(-8, 2.5); ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#E8E2D8'; ctx.beginPath(); ctx.roundRect(-9, -2.4, 16, 4.8, 2.4); ctx.fill();
      ctx.fillStyle = COLORS.hostile; ctx.beginPath(); ctx.moveTo(7, -2.4); ctx.lineTo(11, 0); ctx.lineTo(7, 2.4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#C24330'; ctx.beginPath(); ctx.moveTo(-9, -2.4); ctx.lineTo(-12, -6); ctx.lineTo(-5, -2.4); ctx.moveTo(-9, 2.4); ctx.lineTo(-12, 6); ctx.lineTo(-5, 2.4); ctx.fill();
      ctx.restore();
      const ringRate = pr.weave > 0 ? 48 : 30;
      ctx.strokeStyle = `rgba(255,61,110,${0.4 + 0.4 * Math.sin(clock * ringRate)})`; ctx.lineWidth = pr.weave > 0 ? 1.8 : 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, TAU); ctx.stroke();
    } else if (pr.kind === 'rocket') {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < pr.trail.length; i++) { const p0 = pr.trail[i - 1]!, p1 = pr.trail[i]!, k = i / pr.trail.length; ctx.strokeStyle = `rgba(255,155,75,${k * 0.65})`; ctx.lineWidth = 1 + k * 2.5; ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(pr.angle);
      ctx.fillStyle = '#3A3230'; ctx.beginPath(); ctx.roundRect(-7, -2, 12, 4, 1.5); ctx.fill();
      ctx.fillStyle = COLORS.hostile; ctx.beginPath(); ctx.moveTo(5, -2); ctx.lineTo(9, 0); ctx.lineTo(5, 2); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = `rgba(255,110,70,${0.35 + 0.35 * Math.sin(clock * 26)})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, TAU); ctx.stroke();
    } else {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < pr.trail.length; i++) { const p0 = pr.trail[i - 1]!, p1 = pr.trail[i]!, k = i / pr.trail.length; ctx.strokeStyle = `rgba(255,120,60,${k * 0.6})`; ctx.lineWidth = 1 + k * 3; ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 9); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.5, 'rgba(255,110,50,0.8)'); gr.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

function drawExplosions(ctx: CanvasRenderingContext2D, g: Game) {
  for (const e of g.explosions) {
    if (e.life <= 0) continue;
    const k = clamp(1 - e.life / e.maxLife, 0, 1);
    if (e.kind === 'flak') {
      ctx.fillStyle = `rgba(55,50,50,${0.7 * (1 - k)})`; ctx.beginPath(); ctx.arc(e.x, e.y, e.radius * (0.5 + k), 0, TAU); ctx.fill();
      continue;
    }
    // shock ring
    ctx.strokeStyle = `rgba(255,240,210,${0.6 * (1 - k)})`; ctx.lineWidth = 3 * (1 - k) + 0.5;
    ctx.beginPath(); if (e.kind === 'ground' || e.kind === 'big') ctx.ellipse(e.x, e.y, e.radius * (0.4 + k * 1.2), e.radius * (0.4 + k * 1.2) * 0.35, 0, 0, TAU); else ctx.arc(e.x, e.y, e.radius * (0.3 + k), 0, TAU); ctx.stroke();
    // fireball
    ctx.globalCompositeOperation = 'lighter';
    const r = e.radius * (0.35 + 0.5 * Math.sqrt(k)) * (1 - k * 0.4), cy = e.kind === 'ground' || e.kind === 'big' ? e.y - r * 0.5 : e.y;
    const gr = ctx.createRadialGradient(e.x, cy, 0, e.x, cy, r);
    gr.addColorStop(0, `rgba(255,250,220,${1 - k})`); gr.addColorStop(0.35, `rgba(255,190,80,${0.9 * (1 - k)})`); gr.addColorStop(0.75, `rgba(230,80,30,${0.6 * (1 - k)})`); gr.addColorStop(1, 'rgba(120,30,10,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(e.x, cy, r, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, g: Game, a: number, front: boolean) {
  for (const p of g.particles) {
    if (!p.alive) continue;
    const isFront = p.kind === 'brass' || (p.kind === 'smoke' && p.x < 230 && p.y < 400 && p.y > 300);
    if (isFront !== front) continue;
    drawParticle(ctx, p, a);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
function drawParticle(ctx: CanvasRenderingContext2D, p: Particle, a: number) {
  if (p.life <= 0) return;
  const x = lerp(p.px, p.x, a), y = lerp(p.py, p.y, a), k = clamp(p.life / p.maxLife, 0, 1);
  ctx.globalCompositeOperation = p.additive ? 'lighter' : 'source-over';
  switch (p.kind) {
    case 'smoke': case 'dust': {
      // soft puff: solid core fading to transparent edge so overlapping puffs blend into a plume
      const r = Math.max(0.5, p.size) * 1.35;
      ctx.globalAlpha = Math.min(1, k * 1.8) * 0.85;
      ctx.drawImage(getPuff(p.color), x - r, y - r, r * 2, r * 2);
      break;
    }
    case 'fire': {
      ctx.globalAlpha = k; const r = Math.max(0.5, p.size);
      ctx.drawImage(getPuff(p.color, true), x - r, y - r, r * 2, r * 2);
      break;
    }
    case 'spark':
      ctx.globalAlpha = k; ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * 0.03, y - p.vy * 0.03); ctx.stroke(); break;
    case 'debris': case 'brass':
      ctx.globalAlpha = Math.min(1, k * 3); ctx.save(); ctx.translate(x, y); ctx.rotate(p.angle); ctx.fillStyle = p.color; ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size); ctx.restore(); break;
    case 'rag':
      ctx.globalAlpha = Math.min(1, k * 2); ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(p.angle) * 0.8); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.moveTo(-p.size, 0); ctx.quadraticCurveTo(0, -p.size * (0.4 + 0.4 * Math.sin(p.angle * 3)), p.size, 0); ctx.quadraticCurveTo(0, p.size * 0.3, -p.size, 0); ctx.fill(); ctx.restore(); break;
  }
}

// ---- player emplacement ----------------------------------------------------------
function drawBunker(ctx: CanvasRenderingContext2D, g: Game, dusk: number) {
  const lost = g.status === 'lost';
  const sw = g.switchAnim;
  // Mortar tube: sits left of the AA mount, angle follows the actual ballistic solution.
  const sol = g.mortarSolution(g.mortarTargetX);
  const mAng = Math.atan2(sol.vy, sol.vx);
  const mx = MORTAR_ORIGIN.x, my = MORTAR_ORIGIN.y;
  if (!lost) {
    ctx.save(); ctx.translate(mx, my + g.mortarRecoil * 2); ctx.rotate(mAng);
    const hot = g.mortarHeat.value;
    ctx.fillStyle = mixHeat('#5C5A6E', hot); ctx.beginPath(); ctx.roundRect(-3, -4.5, 26, 9, 2); ctx.fill();
    ctx.fillStyle = '#2C2A36'; ctx.fillRect(21, -5.5, 4, 11);
    ctx.restore();
    ctx.strokeStyle = '#3A3644'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - 8, my + 14); ctx.moveTo(mx + 4, my + 2); ctx.lineTo(mx + 10, my + 14); ctx.stroke();
  }
  // AA gun: twin barrels on a swivel.
  if (!lost) {
    ctx.save(); ctx.translate(PIVOT.x, PIVOT.y); ctx.rotate(-g.aimAngle);
    const rec = g.aaRecoil * 5, hot = g.aaHeat.value;
    ctx.fillStyle = mixHeat('#4E5A60', hot);
    ctx.fillRect(4 - rec, -5, 30, 3.4); ctx.fillRect(4 - rec * 0.7, 1.6, 30, 3.4);
    ctx.fillStyle = '#2A3236'; ctx.fillRect(32 - rec, -5.6, 4, 4.6); ctx.fillRect(32 - rec * 0.7, 1, 4, 4.6);
    ctx.fillStyle = '#5E6B70'; ctx.beginPath(); ctx.roundRect(-10, -8, 18, 16, 4); ctx.fill();
    ctx.fillStyle = '#3B4549'; ctx.fillRect(-14, -3, 6, 10);
    if (g.muzzleFlash > 0) {
      ctx.globalCompositeOperation = 'lighter'; const r = 11.5 + Math.sin(clock * 90) * 2.5;
      const gr = ctx.createRadialGradient(40, 0, 0, 40, 0, r); gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.5, 'rgba(160,240,255,0.8)'); gr.addColorStop(1, 'rgba(120,220,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(40, 0, r, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    // pedestal
    ctx.fillStyle = '#3B4549'; ctx.beginPath(); ctx.moveTo(PIVOT.x - 7, PIVOT.y + 4); ctx.lineTo(PIVOT.x + 7, PIVOT.y + 4); ctx.lineTo(PIVOT.x + 10, PIVOT.y + 18); ctx.lineTo(PIVOT.x - 10, PIVOT.y + 18); ctx.closePath(); ctx.fill();
  }
  // Gunner slides between the AA mount and the mortar.
  if (!lost) {
    const gx = lerp(PIVOT.x - 14, mx - 12, sw), gy = PIVOT.y + 4 - Math.sin(sw * Math.PI) * 3;
    ctx.save(); ctx.translate(gx, gy);
    ctx.strokeStyle = '#2F4A3A'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -2); ctx.stroke();
    ctx.strokeStyle = '#263A2E'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(8, sw > 0.5 ? 2 : -3); ctx.stroke();
    ctx.fillStyle = '#3E5A44'; ctx.beginPath(); ctx.arc(0, -6, 4.4, Math.PI, 0); ctx.fill(); ctx.fillRect(-5, -6, 10, 1.6);
    ctx.fillStyle = '#E2B08C'; ctx.beginPath(); ctx.arc(0.6, -4.6, 2.6, 0, Math.PI); ctx.fill();
    ctx.restore(); ctx.lineCap = 'butt';
  }
  // Re-draw the front sandbags over the gun bases so the pit has depth.
  const src = [assets.plateDay, assets.plateDusk];
  const { x: fx, y: fy, w: fw, h: fh } = SANDBAG_OVERLAY;
  for (let i = 0; i < 2; i++) {
    const img = src[i]; if (!img) continue;
    const al = i === 0 ? 1 : dusk; if (al <= 0.001) continue;
    const sxk = img.naturalWidth / W, syk = img.naturalHeight / H;
    ctx.globalAlpha = al; ctx.drawImage(img, fx * sxk, fy * syk, fw * sxk, fh * syk, fx, fy, fw, fh);
  }
  ctx.globalAlpha = 1;
  // damage: scorch marks per missing integrity (smoke emitted in sim)
  for (let i = 0; i < 3 - g.integrity; i++) {
    const x = BUNKER.x - 40 + i * 38, y = BUNKER.y + 2;
    ctx.fillStyle = 'rgba(20,14,10,0.55)'; ctx.beginPath(); ctx.ellipse(x, y, 16, 7, 0, 0, TAU); ctx.fill();
  }
}
function mixHeat(base: string, heat: number) {
  if (heat < 0.55) return base;
  const k = clamp((heat - 0.55) / 0.5, 0, 1), b = parseInt(base.slice(1), 16);
  const r = (b >> 16) & 255, gg = (b >> 8) & 255, bb = b & 255;
  return `rgb(${Math.round(lerp(r, 255, k * 0.85))},${Math.round(lerp(gg, 110, k * 0.7))},${Math.round(lerp(bb, 50, k * 0.8))})`;
}

function drawAimAids(ctx: CanvasRenderingContext2D, g: Game) {
  if (g.status !== 'active') return;
  if (g.weapon === 'mortar') {
    const s = g.mortarSolution(g.mortarTargetX), gy = groundAt(g.mortarTargetX);
    ctx.strokeStyle = 'rgba(200,190,255,0.35)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 6]); ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const t = s.t * i / 24, x = s.x0 + s.vx * t, y = s.y0 + s.vy * t + 0.5 * WEAPONS.mortar.gravity * t * t; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); ctx.setLineDash([]);
    const pulse = 0.5 + 0.5 * Math.sin(clock * 6);
    ctx.strokeStyle = `rgba(200,190,255,${0.55 + pulse * 0.3})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(g.mortarTargetX, gy, WEAPONS.mortar.lethalOuter, WEAPONS.mortar.lethalOuter * 0.18, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,190,255,0.25)'; ctx.beginPath(); ctx.ellipse(g.mortarTargetX, gy, WEAPONS.mortar.stunOuter, WEAPONS.mortar.stunOuter * 0.18, 0, 0, TAU); ctx.stroke();
  }
}

function drawWarnings(ctx: CanvasRenderingContext2D, g: Game) {
  for (const j of g.aircraft) {
    if (j.kind !== 'jet' || j.state !== 'warning') continue;
    const k = 0.5 + 0.5 * Math.sin(clock * 22);
    ctx.fillStyle = `rgba(255,197,80,${0.5 + k * 0.5})`;
    for (let i = 0; i < 2; i++) { const x = W - 12 - i * 12; ctx.beginPath(); ctx.moveTo(x, j.y - 10); ctx.lineTo(x - 10, j.y); ctx.lineTo(x, j.y + 10); ctx.lineTo(x - 4, j.y); ctx.closePath(); ctx.fill(); }
  }
  for (const b of g.banzai) {
    if (b.committed) continue;
    const k = 0.5 + 0.5 * Math.sin(clock * 20);
    ctx.fillStyle = `rgba(255,61,110,${0.5 + 0.5 * k})`; ctx.font = '800 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('!!', RALLY_X + 30, GROUND_Y - 30);
  }
}

// ---- grade, HUD -------------------------------------------------------------
function drawGrade(ctx: CanvasRenderingContext2D, g: Game, dusk: number) {
  // warm sun haze + vignette
  const v = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.5, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(25,10,20,${0.32 + dusk * 0.15})`);
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (g.flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = g.flash * 0.35; ctx.fillStyle = g.flashColor; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  if (g.damageVignette > 0) {
    const r = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
    r.addColorStop(0, 'rgba(255,40,70,0)'); r.addColorStop(1, `rgba(255,40,70,${g.damageVignette * 0.5})`); ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  }
  if (g.integrity === 1 && g.status === 'active') {
    const k = 0.5 + 0.5 * Math.sin(clock * 5);
    const r = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.9);
    r.addColorStop(0, 'rgba(255,40,70,0)'); r.addColorStop(1, `rgba(255,40,70,${0.12 + 0.1 * k})`); ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  }
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = COLORS.hudBg; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,220,0.12)'; ctx.lineWidth = 1; ctx.stroke();
}
function drawHud(ctx: CanvasRenderingContext2D, g: Game) {
  ctx.textBaseline = 'middle';
  // Relief clock
  panel(ctx, 14, 12, 190, 40);
  const remain = Math.max(0, Math.ceil(MISSION_SECONDS - g.elapsed)), mm = Math.floor(remain / 60), ss = remain % 60;
  ctx.fillStyle = COLORS.textMuted; ctx.font = '700 10px system-ui'; ctx.textAlign = 'left'; ctx.fillText('RELIEF IN', 26, 25);
  ctx.fillStyle = remain <= 30 && g.status === 'active' ? COLORS.relief : COLORS.text; ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}`, 26, 41);
  // phase progress ticks
  for (let i = 0; i < PHASES.length; i++) {
    const s = PHASES[i]!.start, e = PHASES[i + 1]?.start ?? MISSION_SECONDS, k = clamp((g.elapsed - s) / (e - s), 0, 1);
    const x = 104 + i * 19;
    ctx.fillStyle = 'rgba(255,240,220,0.18)'; ctx.fillRect(x, 37, 16, 4);
    ctx.fillStyle = k >= 1 ? COLORS.relief : COLORS.warning; ctx.fillRect(x, 37, 16 * k, 4);
  }
  ctx.fillStyle = COLORS.textMuted; ctx.font = '700 10px system-ui'; ctx.fillText(PHASES[Math.max(0, g.phaseIndex)]!.name, 104, 25);

  // Weapons
  const cx = W / 2; panel(ctx, cx - 150, 12, 300, 40);
  weaponChip(ctx, cx - 142, 18, 'AA GUN', g.weapon === 'aa', g.aaHeat, WEAPONS.aa.warn, COLORS.friendly, g.weapon !== 'aa' ? g.ventFlash : 0);
  weaponChip(ctx, cx + 4, 18, 'MORTAR', g.weapon === 'mortar', g.mortarHeat, WEAPONS.mortar.warn, COLORS.mortar, g.weapon !== 'mortar' ? g.ventFlash : 0);

  // Integrity
  panel(ctx, W - 150, 12, 136, 40);
  ctx.fillStyle = COLORS.textMuted; ctx.font = '700 10px system-ui'; ctx.textAlign = 'left'; ctx.fillText('POSITION', W - 138, 25);
  for (let i = 0; i < 3; i++) {
    const x = W - 138 + i * 38, on = i < g.integrity;
    ctx.fillStyle = on ? '#D8B57A' : 'rgba(255,61,110,0.25)';
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2 - r; c++) { ctx.beginPath(); ctx.roundRect(x + c * 14 + r * 7, 42 - r * 7, 13, 6.5, 3); ctx.fill(); }
    if (!on) { ctx.strokeStyle = COLORS.critical; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 2, 34); ctx.lineTo(x + 26, 46); ctx.stroke(); }
  }
}
function weaponChip(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, active: boolean, heat: { value: number; overheated: boolean }, warn: number, color: string, ventFlash = 0) {
  ctx.globalAlpha = active ? 1 : Math.max(0.45, ventFlash);
  if (active) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.roundRect(x, y, 138, 28, 7); ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(); }
  else if (ventFlash > 0.02) {
    ctx.fillStyle = `rgba(255,255,255,${ventFlash * 0.22})`; ctx.beginPath(); ctx.roundRect(x, y, 138, 28, 7); ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${ventFlash * 0.9})`; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.fillStyle = active ? color : COLORS.textMuted; ctx.font = '800 11px system-ui'; ctx.textAlign = 'left'; ctx.fillText(label, x + 8, y + 10);
  const bw = 122, bx = x + 8, by = y + 18;
  ctx.fillStyle = 'rgba(255,240,220,0.15)'; ctx.fillRect(bx, by, bw, 5);
  let c: string = color; if (heat.value > warn) c = COLORS.warning; if (heat.value > 0.85) c = COLORS.heatWarm; if (heat.value > 0.95) c = COLORS.heatHot;
  ctx.fillStyle = c; ctx.fillRect(bx, by, bw * clamp(heat.value, 0, 1), 5);
  if (heat.overheated) { ctx.fillStyle = Math.sin(clock * 18) > 0 ? COLORS.heatHot : COLORS.text; ctx.font = '800 10px system-ui'; ctx.textAlign = 'right'; ctx.fillText('VENTING', x + 130, y + 10); }
  ctx.globalAlpha = 1;
}

function drawCaption(ctx: CanvasRenderingContext2D, g: Game) {
  if (!g.caption) return;
  const a = clamp(g.captionTimer / 0.3, 0, 1);
  ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 26px system-ui'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,10,8,0.55)'; ctx.strokeText(g.caption, W / 2, 92);
  ctx.fillStyle = COLORS.text; ctx.fillText(g.caption, W / 2, 92);
  if (g.captionSub) { ctx.font = '600 14px system-ui'; ctx.lineWidth = 4; ctx.strokeText(g.captionSub, W / 2, 118); ctx.fillStyle = COLORS.textMuted; ctx.fillText(g.captionSub, W / 2, 118); }
  ctx.globalAlpha = 1;
}

function drawFooter(ctx: CanvasRenderingContext2D, g: Game) {
  const all = g.hintAimed && g.hintFired && g.hintSwitched;
  const show = g.status === 'active' && g.hintElapsed < 14 && (g.hintElapsed < 6 || !all || g.hintReplay);
  if (!show) return;
  const a = clamp((14 - g.hintElapsed) / 1, 0, 1);
  ctx.globalAlpha = a;
  ctx.textBaseline = 'middle'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'left';
  const items: Array<[string, string, boolean]> = [['MOUSE', 'aim', g.hintAimed], ['CLICK / HOLD', 'fire', g.hintFired], ['SPACE / RIGHT-CLICK', 'switch gun ↔ mortar', g.hintSwitched], ['M', 'mute', false], ['H', 'help', false]];
  const gap = 22, widths = items.map(([k, v]) => ctx.measureText(k).width + 6 + ctx.measureText(v).width);
  const total = widths.reduce((s, w) => s + w, 0) + gap * (items.length - 1);
  panel(ctx, W / 2 - total / 2 - 16, H - 44, total + 32, 30);
  let x = W / 2 - total / 2;
  items.forEach(([k, v, done], i) => {
    ctx.fillStyle = done ? COLORS.relief : COLORS.warning; ctx.fillText(k, x, H - 29);
    const kw = ctx.measureText(k).width; ctx.fillStyle = done ? COLORS.relief : COLORS.text; ctx.font = '500 12px system-ui'; ctx.fillText(v, x + kw + 6, H - 29); ctx.font = '700 12px system-ui';
    x += widths[i]! + gap;
  });
  ctx.globalAlpha = 1;
}

export function drawRibbonBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, stripes: readonly [string, string, string]) {
  const outer = w * 0.3, mid = w - outer * 2;
  ctx.fillStyle = stripes[0]; ctx.fillRect(x, y, outer, h);
  ctx.fillStyle = stripes[1]; ctx.fillRect(x + outer, y, mid, h);
  ctx.fillStyle = stripes[2]; ctx.fillRect(x + outer + mid, y, outer, h);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x, y, w, Math.max(1, h * 0.25));
  ctx.strokeStyle = 'rgba(15,10,8,0.65)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function drawStatus(ctx: CanvasRenderingContext2D, g: Game) {
  if (g.status === 'relief' && g.reliefPhase >= 2) {
    const k = clamp((g.statusTimer - g.reliefBannerAt) / 0.6, 0, 1);
    ctx.fillStyle = `rgba(10,30,30,${0.35 * k})`; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 54px system-ui'; ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(10,20,20,0.6)'; ctx.strokeText('RELIEF ARRIVED', W / 2, H / 2 - 48);
    ctx.fillStyle = COLORS.relief; ctx.fillText('RELIEF ARRIVED', W / 2, H / 2 - 48);
    ctx.font = '600 17px system-ui'; ctx.fillStyle = COLORS.text; ctx.fillText('You held the ridge for six minutes.', W / 2, H / 2 - 2);
    const earned = RIBBONS.filter(r => g.earnedRibbons.includes(r.id));
    if (earned.length > 0) {
      const bw = 76, bh = 14, gap = 16;
      const total = earned.length * bw + (earned.length - 1) * gap;
      let rx = W / 2 - total / 2;
      const ry = H / 2 + 28;
      for (const r of earned) {
        drawRibbonBar(ctx, rx, ry, bw, bh, r.stripes);
        ctx.font = '800 9px system-ui'; ctx.fillStyle = COLORS.textMuted;
        ctx.fillText(r.label, rx + bw / 2, ry + bh + 10);
        rx += bw + gap;
      }
    }
    const promptY = earned.length > 0 ? H / 2 + 80 : H / 2 + 44;
    if (g.reliefPhase >= 3) { ctx.font = '700 13px system-ui'; ctx.fillStyle = COLORS.textMuted; ctx.globalAlpha = k * (0.6 + 0.4 * Math.sin(clock * 3)); ctx.fillText('CLICK TO DEFEND AGAIN', W / 2, promptY); }
    ctx.globalAlpha = 1;
  }
  if (g.status === 'lost') {
    const k = clamp(g.statusTimer / 0.8, 0, 1);
    ctx.fillStyle = `rgba(30,5,10,${0.45 * k})`; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 50px system-ui'; ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,0,5,0.6)'; ctx.strokeText('POSITION LOST', W / 2, H / 2 - 40);
    ctx.fillStyle = COLORS.critical; ctx.fillText('POSITION LOST', W / 2, H / 2 - 40);
    const held = Math.floor(g.heldFor), mm = Math.floor(held / 60), ss = held % 60, left = Math.ceil(MISSION_SECONDS - g.heldFor);
    ctx.font = '600 17px system-ui'; ctx.fillStyle = COLORS.text; ctx.fillText(`Held for ${mm}:${String(ss).padStart(2, '0')}. Relief was ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} away.`, W / 2, H / 2 + 6);
    if (g.canRestart()) { ctx.font = '700 13px system-ui'; ctx.fillStyle = COLORS.textMuted; ctx.globalAlpha = k * (0.6 + 0.4 * Math.sin(clock * 3)); ctx.fillText('CLICK TO TRY AGAIN', W / 2, H / 2 + 46); }
    ctx.globalAlpha = 1;
  }
}

function drawCursor(ctx: CanvasRenderingContext2D, g: Game) {
  const m = g.lastInput.mouse;
  if (!g.lastInput.focused) return;
  ctx.save(); ctx.translate(m.x, m.y);
  if (g.status !== 'active') {
    ctx.strokeStyle = COLORS.text; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.stroke(); ctx.restore(); return;
  }
  const col = g.weapon === 'aa' ? COLORS.friendly : COLORS.mortar;
  const heat = g.weapon === 'aa' ? g.aaHeat : g.mortarHeat;
  ctx.strokeStyle = 'rgba(10,10,10,0.5)'; ctx.lineWidth = 3.5; reticle(ctx, g.weapon === 'aa');
  ctx.strokeStyle = heat.overheated ? COLORS.heatHot : col; ctx.lineWidth = 1.6; reticle(ctx, g.weapon === 'aa');
  // heat arc around the reticle
  ctx.strokeStyle = heat.value > 0.85 ? COLORS.heatHot : heat.value > 0.65 ? COLORS.warning : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 17, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(heat.value, 0, 1)); ctx.stroke();
  if (g.hitMarker > 0) {
    const hm = clamp(g.hitMarker / 0.11, 0, 1);
    ctx.globalAlpha = hm;
    ctx.strokeStyle = g.hitMarkerColor; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      ctx.moveTo(dx * 6, dy * 6); ctx.lineTo(dx * 12, dy * 12);
    }
    ctx.stroke();
    ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function reticle(ctx: CanvasRenderingContext2D, aa: boolean) {
  ctx.beginPath();
  if (aa) { ctx.arc(0, 0, 10, 0, TAU); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { ctx.moveTo(dx * 5, dy * 5); ctx.lineTo(dx * 13, dy * 13); } }
  else { ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -12); ctx.lineTo(0, 4); ctx.moveTo(-6, -6); ctx.lineTo(0, 0); ctx.lineTo(6, -6); }
  ctx.stroke();
}
