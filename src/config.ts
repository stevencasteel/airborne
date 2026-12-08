// Logical composition is 960x600 (16:10). All gameplay geometry is measured
// against the painted battlefield plate in assets/plate_day.jpg.
import type { RibbonId } from './types.js';

export const W = 960;
export const H = 600;
export const FIXED_DT = 1 / 60;
export const MISSION_SECONDS = 360;
export const GAMEPLAY_SEED = 1984;

export const RIBBONS: ReadonlyArray<{ id: RibbonId; label: string; stripes: readonly [string, string, string] }> = [
  { id: 'ironRidge', label: 'IRON RIDGE', stripes: ['#3C5A3E', '#D8B57A', '#8C3A2B'] },
  { id: 'domino', label: 'DOMINO', stripes: ['#2E3A4A', '#F2E7D3', '#C9442E'] },
  { id: 'coldSteel', label: 'COLD STEEL', stripes: ['#294B5C', '#7FE3F0', '#E8F7FA'] },
  { id: 'interceptor', label: 'INTERCEPTOR', stripes: ['#4A2538', '#FF9F43', '#FFD24D'] }
];

// Desert floor: where infantry feet and tank treads sit.
export const GROUND_Y = 478;
// Gun emplacement on the low knoll at the left edge (like the 1984 original).
export const BUNKER = { x: 140, y: 384 } as const;           // centre of the sandbag ring (hitbox)
export const PIVOT = { x: 152, y: 364 } as const;            // AA gun pivot, shared by sim + render
export const MORTAR_ORIGIN = { x: PIVOT.x - 26, y: PIVOT.y + 6 } as const; // mortar tube pivot, shared by sim + render
export const SANDBAG_OVERLAY = { x: 62, y: 376, w: 160, h: 30 } as const;
export const BUNKER_RADIUS = 46;

export const PHASE_TIME = { banzai: 72, heavyDrop: 145, airAlarm: 226, holdLine: 304 } as const;

export const UNITS = {
  trooperH: 9,          // trooper (x,y) is the body centre; feet are y+9
  tankH: 13,            // tank (x,y) is hull centre; treads touch y+13
  lethalFall: 80,       // a cut canopy above this height is a fatal fall
  tankCrashFall: 100,
  tankAimTime: 1.15,
  tankBarrelOffset: { x: -11.5, y: -9.8 },
  tankBarrelLen: 30,
  commandoDropOffset: 115, // drops on right slope of knoll (x ~255), cleanly inside AA arc
  commandoLedgeTime: 1.45,
  crushRadius: 26,
  crushStunRadius: 38,
  airMineRadius: 115,
  banzaiSizeEarly: 3,
  banzaiSizeLate: 4
} as const;

// Knoll profile, left -> right, used for mortar impacts and the banzai climb.
export const KNOLL: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0, y: 378 }, { x: 70, y: 376 }, { x: 214, y: 392 }, { x: 250, y: 412 },
  { x: 300, y: 438 }, { x: 350, y: 455 }, { x: 395, y: 470 }, { x: 420, y: GROUND_Y }
];
export const KNOLL_FOOT_X = 420;
export const CACTUS = { x: 566, y: GROUND_Y } as const;     // landmark + infantry rally point
export const RALLY_X = 600;                                   // troops gather just right of the cactus
export const TANK_SLOTS = [470, 545, 620] as const;

export function groundAt(x: number) {
  if (x >= KNOLL_FOOT_X) return GROUND_Y;
  for (let i = 1; i < KNOLL.length; i++) {
    const a = KNOLL[i - 1]!, b = KNOLL[i]!;
    if (x <= b.x) { const t = (x - a.x) / (b.x - a.x); return a.y + (b.y - a.y) * t; }
  }
  return GROUND_Y;
}

export const COLORS = {
  friendly: '#7FE3F0', mortar: '#B9AEFF',
  hostile: '#FF5A3C', warning: '#FFC550', critical: '#FF3D6E', heatWarm: '#FF9B45', heatHot: '#FF4F38',
  relief: '#7DF0C8', text: '#FFF7EA', textMuted: '#E7D3BE', hudBg: 'rgba(28,18,14,0.55)',
  fire: '#FFB347', fireCore: '#FFF3C4', canopy: '#EDE6D6', canopyStripe: '#C9533B',
  infantry: '#5B6B3A', infantryDark: '#2F3A1E'
} as const;

export const LIMITS = {
  aaShells: 12, mortarShells: 4, enemyProjectiles: 14, helicopters: 6, transports: 2, jets: 2, infantry: 16, tanks: 3, particles: 900, decals: 36
} as const;

export const WEAPONS = {
  stowedCoolMult: 1.6,
  hotSwapVent: 0.18,
  aa: {
    speed: 640, radius: 4, life: 1.7, interval: 0.13, muzzle: 30, nudgeGain: 1.0, maxNudgeDeg: 30, maxNudgeStepDeg: 10,
    heatPerShot: 0.085, coolIdle: 0.26, coolHeld: 0.1, warn: 0.72, lockMin: 0.7, resumeHeat: 0.36, turretDegPerSec: 620,
    minDeg: -14, maxDeg: 102
  },
  mortar: {
    gravity: 760, radius: 5, interval: 0.5, heatPerShot: 0.26, cool: 0.18, warn: 0.65, lockMin: 0.85, resumeHeat: 0.3,
    lethalInner: 34, lethalOuter: 60, stunOuter: 84, tankRadius: 46, minX: 250, maxX: 940, minT: 0.62, maxT: 1.2
  }
} as const;

export type SpawnKind = 'helicopter' | 'transport' | 'jet';
export interface SpawnSpec { time: number; kind: SpawnKind; drops?: 1 | 2 | 3; exact?: boolean; phaseEnd: number; commando?: boolean; lane?: 0 | 1 | 2; variant?: 'troop' | 'gunship'; }

// Authored six-minute mission. Everything enters from the right, as in the original.
export const PHASES = [
  { start: 0, name: 'CONTACT' }, { start: 72, name: 'BANZAI' }, { start: 145, name: 'HEAVY DROP' },
  { start: 226, name: 'AIR ALARM' }, { start: 304, name: 'HOLD THE LINE' }
] as const;

export const SCHEDULE: SpawnSpec[] = [
  // Phase 0: CONTACT (0:00-1:12)
  { time: 3, kind: 'helicopter', drops: 1, phaseEnd: 72, exact: true, lane: 1 },
  { time: 10, kind: 'helicopter', drops: 1, phaseEnd: 72 },
  { time: 19, kind: 'helicopter', drops: 2, phaseEnd: 72 },
  { time: 33, kind: 'helicopter', drops: 1, phaseEnd: 72 },
  { time: 42, kind: 'helicopter', drops: 2, phaseEnd: 72, exact: true },
  { time: 45.5, kind: 'helicopter', drops: 1, phaseEnd: 72, exact: true },
  { time: 51, kind: 'helicopter', drops: 2, phaseEnd: 72 },
  { time: 56, kind: 'helicopter', drops: 2, phaseEnd: 72 },
  { time: 64, kind: 'helicopter', drops: 1, phaseEnd: 72 },
  // Phase 1: BANZAI (1:12-2:25)
  { time: 74, kind: 'helicopter', drops: 2, phaseEnd: 145 },
  { time: 84, kind: 'helicopter', drops: 2, phaseEnd: 145, exact: true },
  { time: 87.5, kind: 'helicopter', drops: 1, phaseEnd: 145, exact: true },
  { time: 97, kind: 'helicopter', drops: 3, phaseEnd: 145 },
  { time: 107, kind: 'helicopter', drops: 1, phaseEnd: 145 },
  { time: 113, kind: 'helicopter', drops: 2, phaseEnd: 145, exact: true },
  { time: 116.5, kind: 'helicopter', drops: 2, phaseEnd: 145, exact: true },
  { time: 127, kind: 'helicopter', drops: 3, phaseEnd: 145 },
  { time: 137, kind: 'helicopter', drops: 1, phaseEnd: 145, commando: true },
  // Phase 2: HEAVY DROP (2:25-3:46)
  { time: 148, kind: 'transport', phaseEnd: 226, exact: true },
  { time: 155, kind: 'helicopter', drops: 2, phaseEnd: 226 },
  { time: 160, kind: 'helicopter', drops: 2, phaseEnd: 226 },
  { time: 166, kind: 'helicopter', variant: 'gunship', phaseEnd: 226, exact: true },
  { time: 171, kind: 'helicopter', drops: 2, phaseEnd: 226, exact: true },
  { time: 182, kind: 'transport', phaseEnd: 226, exact: true },
  { time: 186, kind: 'helicopter', drops: 3, phaseEnd: 226 },
  { time: 192, kind: 'helicopter', drops: 1, phaseEnd: 226, commando: true },
  { time: 196, kind: 'helicopter', drops: 2, phaseEnd: 226 },
  { time: 203, kind: 'helicopter', drops: 2, phaseEnd: 226 },
  { time: 208, kind: 'transport', phaseEnd: 226, exact: true },
  { time: 212, kind: 'helicopter', variant: 'gunship', phaseEnd: 226, exact: true },
  { time: 216, kind: 'helicopter', drops: 3, phaseEnd: 226 },
  { time: 222, kind: 'helicopter', drops: 2, phaseEnd: 226 },
  // Phase 3: AIR ALARM (3:46-5:04)
  { time: 229, kind: 'helicopter', drops: 2, phaseEnd: 304 },
  { time: 236, kind: 'jet', phaseEnd: 304, exact: true },
  { time: 239, kind: 'helicopter', drops: 3, phaseEnd: 304 },
  { time: 244, kind: 'helicopter', drops: 2, phaseEnd: 304 },
  { time: 250, kind: 'transport', phaseEnd: 304, exact: true },
  { time: 253, kind: 'helicopter', drops: 2, phaseEnd: 304 },
  { time: 254, kind: 'helicopter', variant: 'gunship', phaseEnd: 304, exact: true },
  { time: 259, kind: 'helicopter', drops: 1, phaseEnd: 304, commando: true },
  { time: 263, kind: 'helicopter', drops: 2, phaseEnd: 304 },
  { time: 266, kind: 'jet', phaseEnd: 304, exact: true },
  { time: 272, kind: 'helicopter', drops: 3, phaseEnd: 304 },
  { time: 278, kind: 'helicopter', drops: 3, phaseEnd: 304 },
  { time: 282, kind: 'transport', phaseEnd: 304, exact: true },
  { time: 286, kind: 'helicopter', drops: 2, phaseEnd: 304 },
  { time: 290, kind: 'jet', phaseEnd: 304, exact: true },
  { time: 296, kind: 'helicopter', drops: 2, phaseEnd: 304 },
  { time: 300, kind: 'transport', phaseEnd: 304, exact: true },
  // Phase 4: HOLD THE LINE (5:04-6:00)
  { time: 306, kind: 'helicopter', drops: 2, phaseEnd: 360, exact: true },
  { time: 309.5, kind: 'helicopter', drops: 2, phaseEnd: 360, exact: true },
  { time: 313, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 314, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 316, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 320, kind: 'helicopter', drops: 2, phaseEnd: 360 },
  { time: 323, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 326, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 329, kind: 'helicopter', drops: 1, phaseEnd: 360, commando: true },
  { time: 333, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 337, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 338, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 340, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 342, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 345, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 349, kind: 'helicopter', drops: 2, phaseEnd: 360, exact: true },
  { time: 352, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 355, kind: 'helicopter', drops: 2, phaseEnd: 360 }
];
