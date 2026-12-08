export type WeaponMode = 'aa' | 'mortar';
export interface Vec { x: number; y: number; }
export interface Kinematic { id: number; x: number; y: number; px: number; py: number; vx: number; vy: number; alive: boolean; }
export interface HeatState { value: number; overheated: boolean; lock: number; cooldown: number; }
export interface InputState { mouse: Vec; fireHeld: boolean; focused: boolean; }

export type GameEventType =
  | 'aaShot' | 'mortarShot' | 'mortarWhistle' | 'overheat' | 'vented' | 'hotSwapVent' | 'impact' | 'vehicleHit' | 'vehicleDestroyed' | 'ricochet'
  | 'canopyCut' | 'trooperDown' | 'splat' | 'crush' | 'officerWhistle' | 'airMineDrop' | 'tankFire' | 'tankLock' | 'jetWarning' | 'missileRelease' | 'banzaiWarning'
  | 'commandoWarning' | 'bunkerHit' | 'bunkerDestroyed' | 'relief' | 'friendlyJet' | 'transportDrop' | 'lost';
export interface GameEvent { type: GameEventType; x?: number; y?: number; strength?: number; }

export interface Particle extends Kinematic {
  life: number; maxLife: number; size: number; grow: number; color: string; gravity: number; drag: number;
  kind: 'spark' | 'smoke' | 'fire' | 'debris' | 'dust' | 'brass' | 'rag';
  spin: number; angle: number; additive: boolean;
}
export interface Decal { x: number; y: number; r: number; life: number; kind: 'crater' | 'scorch' | 'wreck'; seed: number; }
export interface SpawnEventState { time: number; due: number; kind: 'helicopter' | 'transport' | 'jet'; drops: number; phaseEnd: number; commando: boolean; lane: 0 | 1 | 2 | undefined; variant: 'troop' | 'gunship'; done: boolean; }

interface AirBase extends Kinematic { hp: number; maxHp: number; spin: number; tilt: number; hitFlash: number; smokeTimer: number; }
export interface Helicopter extends AirBase { kind: 'helicopter'; variant: 'troop' | 'gunship'; speed: number; lane: number; dropXs: number[]; dropsDone: number; dropTell: number; commando: boolean; commandoDone: boolean; state: 'flying' | 'dropTell' | 'dying'; }
export interface Transport extends AirBase { kind: 'transport'; speed: number; releaseX: number; tell: number; cargoReleased: boolean; mineReleased: boolean; state: 'flying' | 'dropTell' | 'dying'; }
export interface Jet extends AirBase { kind: 'jet'; altitude: number; state: 'warning' | 'flying' | 'dying'; warning: number; lock: number; lockStarted: boolean; fired: boolean; }
export type Aircraft = Helicopter | Transport | Jet;

export type TrooperState = 'falling' | 'parachute' | 'hardFall' | 'stunned' | 'walking' | 'rallied' | 'windup' | 'charging' | 'climbing' | 'ledge' | 'dead';
export interface Trooper extends Kinematic {
  kind: 'trooper'; state: TrooperState; stateTimer: number; canopy: number; fallStartY: number; drift: number;
  chargeGroup: number | null; slot: number; depth: number; phase: number; swing: number; commando: boolean; officer: boolean; speedMult: number;
}
export interface Tank extends Kinematic {
  kind: 'tank'; state: 'descending' | 'hardFall' | 'driving' | 'aiming' | 'recovery' | 'dead'; canopy: boolean; fallStartY: number;
  hp: number; stateTimer: number; slotX: number; shotCooldown: number; recoil: number; hitFlash: number; barrel: number; smokeTimer: number;
}
export interface AirMine extends Kinematic { kind: 'airMine'; pulse: number; }
export interface AAShell extends Kinematic { kind: 'aa'; life: number; angle: number; turnRate: number; initialDx: number; initialDy: number; radius: number; trail: Vec[]; }
export interface MortarShell extends Kinematic { kind: 'mortar'; radius: number; whistled: boolean; trail: Vec[]; }
export interface TankShell extends Kinematic { kind: 'tankShell'; radius: number; angle: number; trail: Vec[]; }
export interface Missile extends Kinematic { kind: 'missile'; radius: number; angle: number; weave: number; trail: Vec[]; }
export interface GunshipRocket extends Kinematic { kind: 'rocket'; radius: number; angle: number; trail: Vec[]; }
export type EnemyProjectile = TankShell | Missile | GunshipRocket;
export interface BanzaiGroup { id: number; members: number[]; timer: number; committed: boolean; resolved: boolean; }
export interface Explosion { x: number; y: number; life: number; maxLife: number; radius: number; kind: 'ground' | 'air' | 'big' | 'flak'; }
export interface FriendlyJet extends Kinematic { fired: number; }
export interface ReliefRocket extends Kinematic { target: number; trail: Vec[]; }
export type Status = 'active' | 'relief' | 'lost';
export type RibbonId = 'ironRidge' | 'domino' | 'coldSteel' | 'interceptor';
