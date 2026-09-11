export class Rng {
    state;
    constructor(seed) { this.state = seed >>> 0 || 1; }
    next() { let x = this.state; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.state = x >>> 0; return this.state / 4294967296; }
    range(a, b) { return a + (b - a) * this.next(); }
    pick(arr) { const v = arr[Math.floor(this.next() * arr.length)]; if (v === undefined)
        throw new Error('empty pick'); return v; }
    side() { return this.next() < 0.5 ? -1 : 1; }
}
