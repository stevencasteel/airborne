export const W = 960;
export const H = 600;
export const HUD_H = 64;
export const FOOTER_Y = 560;
export const GROUND_Y = 468;
export const BUNKER = { x: 480, y: 458 };
export const FIXED_DT = 1 / 60;
export const MISSION_SECONDS = 360;
export const GAMEPLAY_SEED = 1984;
export const TUNING_VERSION = 1;
export const COLORS = {
    skyZenithStart: '#3A78A8', skyHorizonStart: '#8DB7BD', skyZenithEnd: '#25345F', skyHorizonEnd: '#B06F6A',
    terrainFar: '#506A70', terrainNear: '#334D4B', groundDark: '#1F3436', cloudLight: '#B9CED1',
    friendlyPrimary: '#76D8E6', friendlyDeep: '#287A91', friendlyHighlight: '#D8FBFF', mortarAccent: '#A8A0F2',
    helicopterBody: '#C46C55', transportBody: '#A95755', infantryBody: '#D28B61', tankBody: '#9F6950', jetBody: '#B64D68',
    warning: '#F2BD58', hostileProjectile: '#F05A43', criticalDamage: '#E74162', heatWarm: '#F09A45', heatHot: '#E84F38',
    relief: '#79E2C1', text: '#EDF5F2', textMuted: '#AFC0BE', ink: '#183037'
};
export const LIMITS = {
    aaShells: 10, mortarShells: 4, enemyProjectiles: 12, helicopters: 4, transports: 2, jets: 1, infantry: 12, tanks: 3, particles: 500
};
export const WEAPONS = {
    aa: {
        speed: 600, radius: 4, life: 1.65, interval: 0.145, muzzle: 28, steerDegPerSec: 95,
        heatPerShot: 0.095, coolIdle: 0.22, coolHeld: 0.09, warn: 0.72, lockMin: 0.72, resumeHeat: 0.38, turretDegPerSec: 540
    },
    mortar: {
        gravity: 760, radius: 5, interval: 0.58, maxActive: 4, heatPerShot: 0.28, cool: 0.16, warn: 0.65, lockMin: 0.90, resumeHeat: 0.32,
        lethalInner: 36, lethalOuter: 62, tankRadius: 48
    }
};
export const SCHEDULE = [
    { time: 4, kind: 'helicopter', drops: 1, phaseEnd: 72, exact: true }, { time: 14, kind: 'helicopter', drops: 1, phaseEnd: 72 }, { time: 25, kind: 'helicopter', drops: 2, phaseEnd: 72 },
    { time: 38, kind: 'helicopter', drops: 1, phaseEnd: 72 }, { time: 50, kind: 'helicopter', drops: 1, phaseEnd: 72, exact: true }, { time: 53.5, kind: 'helicopter', drops: 1, phaseEnd: 72, exact: true }, { time: 64, kind: 'helicopter', drops: 2, phaseEnd: 72 },
    { time: 76, kind: 'helicopter', drops: 1, phaseEnd: 145 }, { time: 88, kind: 'helicopter', drops: 2, phaseEnd: 145, exact: true }, { time: 91.5, kind: 'helicopter', drops: 1, phaseEnd: 145, exact: true },
    { time: 101, kind: 'helicopter', drops: 2, phaseEnd: 145 }, { time: 112, kind: 'helicopter', drops: 1, phaseEnd: 145 }, { time: 118, kind: 'helicopter', drops: 2, phaseEnd: 145, exact: true }, { time: 121.5, kind: 'helicopter', drops: 1, phaseEnd: 145, exact: true },
    { time: 130, kind: 'helicopter', drops: 2, phaseEnd: 145, exact: true, note: 'fewer-side' }, { time: 141, kind: 'helicopter', drops: 1, phaseEnd: 145 },
    { time: 150, kind: 'transport', phaseEnd: 226, exact: true }, { time: 165, kind: 'helicopter', drops: 1, phaseEnd: 226, exact: true }, { time: 177, kind: 'helicopter', drops: 2, phaseEnd: 226, exact: true },
    { time: 188, kind: 'transport', phaseEnd: 226, exact: true }, { time: 201, kind: 'helicopter', drops: 1, phaseEnd: 226, exact: true }, { time: 204.5, kind: 'helicopter', drops: 1, phaseEnd: 226, exact: true }, { time: 217, kind: 'transport', phaseEnd: 226, exact: true },
    { time: 229, kind: 'helicopter', drops: 1, phaseEnd: 304 }, { time: 234.85, kind: 'jet', phaseEnd: 304, exact: true, note: 'visible-236' }, { time: 242, kind: 'helicopter', drops: 1, phaseEnd: 304 },
    { time: 248, kind: 'transport', phaseEnd: 304, exact: true }, { time: 256, kind: 'helicopter', drops: 2, phaseEnd: 304 }, { time: 268, kind: 'helicopter', drops: 1, phaseEnd: 304 }, { time: 272.85, kind: 'jet', phaseEnd: 304, exact: true, note: 'visible-274' },
    { time: 282, kind: 'helicopter', drops: 1, phaseEnd: 304 }, { time: 290, kind: 'transport', phaseEnd: 304, exact: true }, { time: 300, kind: 'helicopter', drops: 2, phaseEnd: 304 },
    { time: 308, kind: 'helicopter', drops: 1, phaseEnd: 360, exact: true }, { time: 311.5, kind: 'helicopter', drops: 1, phaseEnd: 360, exact: true }, { time: 319, kind: 'transport', phaseEnd: 360, exact: true },
    { time: 327.85, kind: 'jet', phaseEnd: 360, exact: true, note: 'visible-329' }, { time: 336, kind: 'helicopter', drops: 1, phaseEnd: 360, exact: true }, { time: 339.5, kind: 'helicopter', drops: 1, phaseEnd: 360, exact: true },
    { time: 346, kind: 'transport', phaseEnd: 360, exact: true }, { time: 350.85, kind: 'jet', phaseEnd: 360, exact: true, note: 'visible-352' }
];
export const CONTROL_LABELS = { switch: 'SPACE', restart: 'R', mute: 'M', help: 'H' };
