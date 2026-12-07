import { FIXED_DT, H, W } from './config.js';
import { AudioManager } from './audio.js';
import { loadAssets } from './assets.js';
import { Game } from './game.js';
import { render } from './render.js';
import type { InputState } from './types.js';

const canvasEl = document.querySelector<HTMLCanvasElement>('#game');
if (!canvasEl) throw new Error('Missing game canvas');
const canvas: HTMLCanvasElement = canvasEl;
const context = canvas.getContext('2d', { alpha: false });
if (!context) throw new Error('Canvas 2D unavailable');
const ctx: CanvasRenderingContext2D = context;
const game = new Game(), audio = new AudioManager();
const input: InputState = { mouse: { x: 560, y: 220 }, fireHeld: false, focused: true };
let running = true, last = performance.now(), acc = 0, started = false;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1), r = canvas.getBoundingClientRect();
  canvas.width = Math.max(W, Math.round(r.width * dpr)); canvas.height = Math.max(H, Math.round(r.height * dpr));
}
function updatePointer(ev: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  input.mouse.x = Math.max(0, Math.min(W, (ev.clientX - r.left) * W / r.width));
  input.mouse.y = Math.max(0, Math.min(H, (ev.clientY - r.top) * H / r.height));
}

canvas.addEventListener('pointermove', updatePointer);
canvas.addEventListener('pointerdown', ev => {
  if (ev.button !== 0) return;
  updatePointer(ev); canvas.focus(); void audio.unlock();
  if (!started) { started = true; document.body.classList.add('playing'); }
  if (game.canRestart()) { game.reset(); return; }
  input.fireHeld = true; canvas.setPointerCapture?.(ev.pointerId);
});
canvas.addEventListener('pointerup', ev => { if (ev.button === 0) input.fireHeld = false; });
canvas.addEventListener('pointercancel', () => { input.fireHeld = false; });
canvas.addEventListener('contextmenu', ev => { ev.preventDefault(); game.toggleWeapon(); });

// Keys live on window so clicking the page margin never breaks controls;
// modified keys (Cmd+R, Ctrl+M ...) are left to the browser.
window.addEventListener('keydown', ev => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return;
  if (ev.code === 'Space') { ev.preventDefault(); game.toggleWeapon(); void audio.unlock(); }
  else if (ev.code === 'KeyR') game.reset();
  else if (ev.code === 'KeyM') { void audio.unlock(); audio.toggle(); }
  else if (ev.code === 'KeyH') game.showHint();
});

function suspend() { input.fireHeld = false; input.focused = false; audio.setSuspended(true); last = performance.now(); acc = 0; }
function resume() { input.focused = true; audio.setSuspended(false); last = performance.now(); acc = 0; }
window.addEventListener('blur', suspend); window.addEventListener('focus', resume);
document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume());
window.addEventListener('resize', resize);
// A 2D canvas can be evicted in the background; we repaint every frame, so just resize on restore.
canvas.addEventListener('contextrestored', resize);

function frame(now: number) {
  if (!running) return;
  requestAnimationFrame(frame); // queue first so one bad frame can never freeze the game
  try { tick(now); } catch (err) { console.error(err); }
}
function tick(now: number) {
  const delta = Math.min(0.25, (now - last) / 1000); last = now;
  if (input.focused && started) acc += delta;
  let ticks = 0;
  while (acc >= FIXED_DT && ticks < 5) { game.update(input, FIXED_DT); acc -= FIXED_DT; ticks++; }
  if (ticks === 5 && acc >= FIXED_DT) acc = 0;
  audio.handle(game.consumeEvents()); audio.updateContinuous(game);
  render(ctx, game, Math.min(1, acc / FIXED_DT), canvas.width / W, canvas.height / H, delta);
  if (!started) drawTitle();
  if (!input.focused && started) drawPaused();
}

function drawTitle() {
  ctx.fillStyle = 'rgba(20,10,8,0.45)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 64px system-ui'; ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(20,10,8,0.6)'; ctx.strokeText('AIRBORNE!', W / 2, H / 2 - 50);
  ctx.fillStyle = '#FFF7EA'; ctx.fillText('AIRBORNE!', W / 2, H / 2 - 50);
  ctx.font = '600 16px system-ui'; ctx.fillStyle = '#E7D3BE'; ctx.fillText('Hold the ridge for six minutes until relief arrives.', W / 2, H / 2 + 2);
  ctx.font = '800 14px system-ui'; ctx.fillStyle = '#7FE3F0'; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(performance.now() / 300);
  ctx.fillText('CLICK TO MAN THE GUN', W / 2, H / 2 + 44); ctx.globalAlpha = 1;
}
function drawPaused() {
  ctx.fillStyle = 'rgba(20,10,8,0.5)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 28px system-ui'; ctx.fillStyle = '#FFF7EA'; ctx.fillText('PAUSED', W / 2, H / 2);
  ctx.font = '600 13px system-ui'; ctx.fillStyle = '#E7D3BE'; ctx.fillText('Click to resume', W / 2, H / 2 + 28);
}

resize();
void loadAssets().then(() => { requestAnimationFrame(frame); });
window.addEventListener('beforeunload', () => { running = false; input.fireHeld = false; audio.setSuspended(true); });
canvas.focus();

// Test hook for automated playtesting; only exposed on a local dev server.
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') (window as unknown as { __airborne: unknown }).__airborne = {
  game, input,
  start: () => { started = true; document.body.classList.add('playing'); },
  step: (seconds: number) => {
    started = true;
    const n = Math.round(seconds / FIXED_DT);
    for (let i = 0; i < n; i++) { game.update(input, FIXED_DT); game.consumeEvents(); }
    render(ctx, game, 1, canvas.width / W, canvas.height / H, seconds);
  },
  // Dev-only: post a crop of the canvas (logical coords) to the local dev server.
  shot: async (name: string, x = 0, y = 0, w = W, h = H) => {
    const k = canvas.width / W, c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d')!.drawImage(canvas, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height);
    await fetch(`/__shot?n=${encodeURIComponent(name)}`, { method: 'POST', body: c.toDataURL('image/png') });
    return `${c.width}x${c.height}`;
  }
};
