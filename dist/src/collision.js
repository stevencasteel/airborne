export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
export function norm(x, y) { const d = Math.hypot(x, y) || 1; return { x: x / d, y: y / d }; }
export function angleDelta(a, b) { let d = (b - a + Math.PI) % (Math.PI * 2) - Math.PI; if (d < -Math.PI)
    d += Math.PI * 2; return d; }
export function turnToward(a, b, maxStep) { const d = angleDelta(a, b); return a + clamp(d, -maxStep, maxStep); }
export function segmentCircle(x0, y0, x1, y1, cx, cy, r) {
    const dx = x1 - x0, dy = y1 - y0, fx = x0 - cx, fy = y0 - cy;
    const a = dx * dx + dy * dy;
    if (a < 1e-9)
        return dist2(x0, y0, cx, cy) <= r * r ? 0 : null;
    const b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - r * r;
    let disc = b * b - 4 * a * c;
    if (disc < 0)
        return null;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / (2 * a), t2 = (-b + disc) / (2 * a);
    if (t1 >= 0 && t1 <= 1)
        return t1;
    if (t2 >= 0 && t2 <= 1)
        return t2;
    return null;
}
