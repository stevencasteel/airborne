// Image assets generated with Nano Banana, keyed and trimmed offline (see
// tools/process_art.py). Every sprite is optional: if one fails to load the
// renderer falls back to procedural shapes, so the game never blocks.
//
// Sprites are drawn straight from decoded <img> elements (never cached in
// offscreen canvases, which browsers may silently evict in background tabs).

export type SpriteName = 'heli' | 'transport' | 'jet' | 'tank' | 'cactus';
export interface Sprite { img: HTMLImageElement; w: number; h: number; }

export const SPRITE_SIZE: Record<SpriteName, number> = { heli: 84, transport: 168, jet: 82, tank: 64, cactus: 46 };

export const assets: {
  plateDay: HTMLImageElement | null; plateDusk: HTMLImageElement | null;
  sprites: Partial<Record<SpriteName, Sprite>>; ready: boolean;
} = { plateDay: null, plateDusk: null, sprites: {}, ready: false };

function load(src: string) {
  return new Promise<HTMLImageElement | null>(res => {
    const i = new Image(); i.decoding = 'async';
    i.onload = () => { i.decode().catch(() => undefined).finally(() => res(i)); };
    i.onerror = () => res(null); i.src = src;
  });
}

export async function loadAssets(base = './assets/') {
  const names = ['heli', 'transport', 'jet', 'tank', 'cactus'] as const;
  const [day, dusk, ...sprites] = await Promise.all([load(base + 'plate_day.jpg'), load(base + 'plate_dusk.jpg'), ...names.map(n => load(`${base}${n}.png`))]);
  assets.plateDay = day; assets.plateDusk = dusk;
  names.forEach((n, i) => {
    const img = sprites[i]; if (!img) return;
    const w = SPRITE_SIZE[n]; assets.sprites[n] = { img, w, h: img.naturalHeight * w / img.naturalWidth };
  });
  assets.ready = true;
}

// Canvas filters are widely supported; where they aren't, the effect simply degrades.
const filterOK = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

export function drawSpriteAt(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number, flash = 0, flip = false, filter = '') {
  ctx.save();
  ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
  if (filter && filterOK) ctx.filter = filter;
  ctx.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h);
  if (flash > 0.02 && filterOK) { ctx.filter = 'brightness(0) invert(1)'; ctx.globalAlpha = flash * 0.75; ctx.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h); }
  ctx.restore();
}
