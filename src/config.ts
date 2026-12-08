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

export const PHASE_TIME = { heavyDrop: 36, airAlarm: 85, combinedArms: 150, holdLine: 255 } as const;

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
  aaShells: 8, mortarShells: 4, enemyProjectiles: 14, helicopters: 6, transports: 2, jets: 2, infantry: 16, tanks: 3, particles: 900, decals: 36
} as const;

export const WEAPONS = {
  stowedCoolMult: 1.6,
  hotSwapVent: 0.18,
  aa: {
    speed: 680, radius: 5, life: 1.7, interval: 0.21, muzzle: 30, nudgeGain: 1.0, maxNudgeDeg: 30, maxNudgeStepDeg: 10,
    heatPerShot: 0.055, coolIdle: 0.34, coolHeld: 0.10, warn: 0.72, lockMin: 0.55, resumeHeat: 0.32, turretDegPerSec: 620,
    minDeg: -14, maxDeg: 102
  },
  mortar: {
    gravity: 760, radius: 5, interval: 0.48, heatPerShot: 0.24, cool: 0.20, warn: 0.65, lockMin: 0.75, resumeHeat: 0.3,
    lethalInner: 34, lethalOuter: 60, stunOuter: 84, tankRadius: 46, minX: 250, maxX: 940, minT: 0.62, maxT: 1.2
  }
} as const;

export type SpawnKind = 'helicopter' | 'transport' | 'jet';
export interface SpawnSpec { time: number; kind: SpawnKind; drops?: 1 | 2 | 3; exact?: boolean; phaseEnd: number; commando?: boolean; lane?: 0 | 1 | 2; variant?: 'troop' | 'gunship'; }

// Authored six-minute mission with rapid threat escalation. Everything enters from the right.
export const PHASES = [
  { start: 0, name: 'CONTACT' }, { start: 36, name: 'HEAVY DROP' }, { start: 85, name: 'AIR ALARM' },
  { start: 150, name: 'COMBINED ARMS' }, { start: 255, name: 'HOLD THE LINE' }
] as const;

export const SCHEDULE: SpawnSpec[] = [
  // Phase 0: CONTACT (0:00-0:36) — immediate drops, first officer & first commando
  { time: 2, kind: 'helicopter', drops: 1, phaseEnd: 36, exact: true, lane: 1 },
  { time: 7.5, kind: 'helicopter', drops: 2, phaseEnd: 36 },
  { time: 13, kind: 'helicopter', drops: 2, phaseEnd: 36, exact: true },
  { time: 16.5, kind: 'helicopter', drops: 2, phaseEnd: 36, exact: true },
  { time: 22, kind: 'helicopter', drops: 3, phaseEnd: 36 },
  { time: 29, kind: 'helicopter', drops: 1, phaseEnd: 36, commando: true, exact: true },
  // Phase 1: HEAVY DROP (0:36-1:25) — tanks, attack gunships, officers, commandos
  { time: 37, kind: 'transport', phaseEnd: 85, exact: true },
  { time: 42, kind: 'helicopter', drops: 2, phaseEnd: 85 },
  { time: 46.5, kind: 'helicopter', drops: 2, phaseEnd: 85 },
  { time: 52, kind: 'helicopter', variant: 'gunship', phaseEnd: 85, exact: true },
  { time: 57, kind: 'helicopter', drops: 3, phaseEnd: 85 },
  { time: 63, kind: 'transport', phaseEnd: 85, exact: true },
  { time: 67.5, kind: 'helicopter', drops: 2, phaseEnd: 85 },
  { time: 72, kind: 'helicopter', drops: 1, phaseEnd: 85, commando: true },
  { time: 77, kind: 'helicopter', variant: 'gunship', phaseEnd: 85, exact: true },
  { time: 80.5, kind: 'helicopter', drops: 2, phaseEnd: 85 },
  // Phase 2: AIR ALARM (1:25-2:30) — jets, missiles, parachute air-mines, overlapping armor & gunships
  { time: 86, kind: 'jet', phaseEnd: 150, exact: true },
  { time: 90, kind: 'helicopter', drops: 3, phaseEnd: 150 },
  { time: 94, kind: 'transport', phaseEnd: 150, exact: true },
  { time: 99, kind: 'helicopter', variant: 'gunship', phaseEnd: 150, exact: true },
  { time: 103, kind: 'helicopter', drops: 2, phaseEnd: 150 },
  { time: 109, kind: 'jet', phaseEnd: 150, exact: true },
  { time: 113, kind: 'helicopter', drops: 1, phaseEnd: 150, commando: true },
  { time: 117, kind: 'helicopter', drops: 3, phaseEnd: 150 },
  { time: 122, kind: 'transport', phaseEnd: 150, exact: true },
  { time: 126, kind: 'helicopter', variant: 'gunship', phaseEnd: 150, exact: true },
  { time: 132, kind: 'jet', phaseEnd: 150, exact: true },
  { time: 136, kind: 'helicopter', drops: 2, phaseEnd: 150 },
  { time: 141, kind: 'helicopter', drops: 3, phaseEnd: 150 },
  { time: 145, kind: 'transport', phaseEnd: 150, exact: true },
  // Phase 3: COMBINED ARMS (2:30-4:15) — sustained multi-threat pressure
  { time: 151, kind: 'helicopter', drops: 2, phaseEnd: 255, exact: true },
  { time: 154.5, kind: 'helicopter', variant: 'gunship', phaseEnd: 255, exact: true },
  { time: 158, kind: 'jet', phaseEnd: 255, exact: true },
  { time: 162, kind: 'helicopter', drops: 3, phaseEnd: 255 },
  { time: 167, kind: 'transport', phaseEnd: 255, exact: true },
  { time: 171, kind: 'helicopter', drops: 1, phaseEnd: 255, commando: true },
  { time: 175, kind: 'helicopter', drops: 2, phaseEnd: 255 },
  { time: 179, kind: 'jet', phaseEnd: 255, exact: true },
  { time: 183, kind: 'helicopter', variant: 'gunship', phaseEnd: 255, exact: true },
  { time: 187, kind: 'helicopter', drops: 3, phaseEnd: 255 },
  { time: 192, kind: 'transport', phaseEnd: 255, exact: true },
  { time: 196, kind: 'helicopter', drops: 2, phaseEnd: 255 },
  { time: 200, kind: 'jet', phaseEnd: 255, exact: true },
  { time: 204, kind: 'helicopter', drops: 1, phaseEnd: 255, commando: true },
  { time: 208, kind: 'helicopter', variant: 'gunship', phaseEnd: 255, exact: true },
  { time: 212, kind: 'helicopter', drops: 3, phaseEnd: 255 },
  { time: 217, kind: 'transport', phaseEnd: 255, exact: true },
  { time: 221, kind: 'jet', phaseEnd: 255, exact: true },
  { time: 225, kind: 'helicopter', drops: 2, phaseEnd: 255 },
  { time: 229, kind: 'helicopter', drops: 3, phaseEnd: 255 },
  { time: 233, kind: 'helicopter', variant: 'gunship', phaseEnd: 255, exact: true },
  { time: 237, kind: 'transport', phaseEnd: 255, exact: true },
  { time: 241, kind: 'helicopter', drops: 1, phaseEnd: 255, commando: true },
  { time: 245, kind: 'jet', phaseEnd: 255, exact: true },
  { time: 249, kind: 'helicopter', drops: 3, phaseEnd: 255 },
  // Phase 4: HOLD THE LINE (4:15-6:00) — weaving missiles, heavy armor & non-stop assault
  { time: 256, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 259, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 262, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 266, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 270, kind: 'helicopter', drops: 2, phaseEnd: 360 },
  { time: 274, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 277, kind: 'helicopter', drops: 1, phaseEnd: 360, commando: true },
  { time: 281, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 285, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 289, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 293, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 297, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 301, kind: 'helicopter', drops: 2, phaseEnd: 360 },
  { time: 305, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 309, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 312, kind: 'helicopter', drops: 1, phaseEnd: 360, commando: true },
  { time: 315, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 318, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 322, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 325, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 328, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 332, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 335, kind: 'transport', phaseEnd: 360, exact: true },
  { time: 338, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 341, kind: 'helicopter', drops: 1, phaseEnd: 360, commando: true },
  { time: 344, kind: 'helicopter', drops: 3, phaseEnd: 360 },
  { time: 347, kind: 'jet', phaseEnd: 360, exact: true },
  { time: 350, kind: 'helicopter', variant: 'gunship', phaseEnd: 360, exact: true },
  { time: 353, kind: 'helicopter', drops: 2, phaseEnd: 360 },
  { time: 355, kind: 'jet', phaseEnd: 360, exact: true }
];
