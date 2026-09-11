import { FIXED_DT, H, W } from './config.js';
import { AudioManager } from './audio.js';
import { Game } from './game.js';
import { render } from './render.js';
const canvasEl = document.querySelector('#game');
if (!canvasEl)
    throw new Error('Missing game canvas');
const canvas = canvasEl;
const context = canvas.getContext('2d');
if (!context)
    throw new Error('Canvas 2D unavailable');
const ctx = context;
const game = new Game(), audio = new AudioManager();
const input = { mouse: { x: W / 2, y: 220 }, fireHeld: false, focused: true };
let running = true, last = performance.now(), acc = 0, dpr = 1;
function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
function toLogical(ev) { const r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height }; }
function updatePointer(ev) { const p = toLogical(ev); input.mouse.x = Math.max(0, Math.min(W, p.x)); input.mouse.y = Math.max(64, Math.min(560, p.y)); }
canvas.addEventListener('pointermove', updatePointer);
canvas.addEventListener('pointerdown', ev => { if (ev.button !== 0)
    return; updatePointer(ev); canvas.focus(); input.fireHeld = true; void audio.unlock(); canvas.setPointerCapture?.(ev.pointerId); });
canvas.addEventListener('pointerup', ev => { if (ev.button === 0)
    input.fireHeld = false; });
canvas.addEventListener('pointercancel', () => input.fireHeld = false);
canvas.addEventListener('contextmenu', ev => ev.preventDefault());
canvas.addEventListener('keydown', ev => {
    if (ev.repeat)
        return;
    if (ev.code === 'Space') {
        ev.preventDefault();
        game.toggleWeapon();
        void audio.unlock();
    }
    else if (ev.code === 'KeyR') {
        game.reset();
    }
    else if (ev.code === 'KeyM') {
        void audio.unlock();
        audio.toggle();
    }
    else if (ev.code === 'KeyH') {
        game.showHint();
    }
});
function suspend() { input.fireHeld = false; input.focused = false; audio.setSuspended(true); last = performance.now(); acc = 0; }
function resume() { input.focused = true; audio.setSuspended(false); last = performance.now(); acc = 0; }
window.addEventListener('blur', suspend);
window.addEventListener('focus', resume);
document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume());
window.addEventListener('resize', resize);
function frame(now) {
    if (!running)
        return;
    const delta = Math.min(.25, (now - last) / 1000);
    last = now;
    if (input.focused)
        acc += delta;
    let ticks = 0;
    while (acc >= FIXED_DT && ticks < 5) {
        game.update(input, FIXED_DT);
        acc -= FIXED_DT;
        ticks++;
    }
    if (ticks === 5 && acc >= FIXED_DT)
        acc = 0;
    const events = game.consumeEvents();
    audio.handle(events);
    audio.updateContinuous(game);
    render(ctx, game, Math.min(1, acc / FIXED_DT), dpr);
    requestAnimationFrame(frame);
}
resize();
canvas.focus();
requestAnimationFrame(frame);
window.addEventListener('beforeunload', () => { running = false; input.fireHeld = false; audio.setSuspended(true); });
