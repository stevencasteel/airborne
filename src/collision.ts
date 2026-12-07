import type { Vec } from './types.js';

export function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
export function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
export function smoothstep(a: number, b: number, x: number) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function dist2(ax: number, ay: number, bx: number, by: number) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
export function norm(x: number, y: number): Vec { const d = Math.hypot(x, y) || 1; return { x: x / d, y: y / d }; }
export function angleDelta(a: number, b: number) { let d = (b - a + Math.PI) % (Math.PI * 2) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return d; }
export function turnToward(a: number, b: number, maxStep: number) { const d = angleDelta(a, b); return a + clamp(d, -maxStep, maxStep); }

// First contact time t in [0,1] of segment (x0,y0)->(x1,y1) with a circle, or null.
// A segment that starts inside the circle hits at t=0 (fixes tunnelling when a
// large target moves over a shell between ticks).
export function segmentCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): number | null {
  const dx = x1 - x0, dy = y1 - y0, fx = x0 - cx, fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a < 1e-9) return null;
  const b = 2 * (fx * dx + fy * dy);
  let disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  return t1 >= 0 && t1 <= 1 ? t1 : null;
}

// Swept test between a moving point and a moving circle, done in the target's
// frame so fast jets can't slip between shell steps.
export function sweptHit(
  px0: number, py0: number, px1: number, py1: number,
  tx0: number, ty0: number, tx1: number, ty1: number, r: number
): number | null {
  return segmentCircle(px0 - tx0, py0 - ty0, px1 - tx1, py1 - ty1, 0, 0, r);
}
