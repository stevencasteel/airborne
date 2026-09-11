export type WeaponMode = 'aa' | 'mortar';
export type Side = -1 | 1;
export interface Vec { x: number; y: number; }
export interface Kinematic { id:number; x:number; y:number; px:number; py:number; vx:number; vy:number; alive:boolean; }
export interface HeatState { value:number; overheated:boolean; lock:number; cooldown:number; }
export interface InputState { mouse:Vec; fireHeld:boolean; focused:boolean; }
export type GameEventType = 'aaShot'|'mortarShot'|'overheat'|'impact'|'vehicleHit'|'vehicleDestroyed'|'ricochet'|'canopyCut'|'tankFire'|'jetWarning'|'missileRelease'|'banzaiWarning'|'bunkerHit'|'bunkerDestroyed'|'relief'|'transportDrop'|'tankLock';
export interface GameEvent { type:GameEventType; x?:number; y?:number; strength?:number; }
export interface Particle extends Kinematic { life:number; maxLife:number; size:number; color:string; gravity:number; alpha:number; }
export interface SpawnEventState { time:number; due:number; kind:'helicopter'|'transport'|'jet'; drops?:1|2; side?:Side; phaseEnd:number; note?:string; done:boolean; }

export interface Helicopter extends Kinematic { kind:'helicopter'; side:Side; hp:number; speed:number; lane:number; dropsTotal:number; dropsDone:number; dropXs:number[]; dropTell:number; state:'flying'|'dropTell'|'dying'; deathTimer:number; }
export interface Transport extends Kinematic { kind:'transport'; side:Side; hp:number; releaseX:number; warned:boolean; tell:number; cargoReleased:boolean; state:'flying'|'dropTell'|'dying'; deathTimer:number; }
export interface Jet extends Kinematic { kind:'jet'; side:Side; hp:number; altitude:number; state:'warning'|'flying'|'dying'; warning:number; lock:number; lockStarted:boolean; locked:number; fired:boolean; deathTimer:number; }
export type Aircraft = Helicopter|Transport|Jet;

export interface Trooper extends Kinematic { kind:'trooper'; side:Side; state:'falling'|'parachute'|'hardFall'|'stunned'|'grounded'|'charging'|'dead'; stateTimer:number; canopy:boolean; drift:number; chargeGroup:number|null; }
export interface Tank extends Kinematic { kind:'tank'; side:Side; state:'descending'|'hardFall'|'driving'|'aiming'|'locked'|'recovery'|'dead'; canopy:boolean; hp:number; stateTimer:number; targetX:number; shotCooldown:number; }
export interface AAShell extends Kinematic { kind:'aa'; life:number; angle:number; initialX:number; initialY:number; initialDx:number; initialDy:number; radius:number; trail:Vec[]; }
export interface MortarShell extends Kinematic { kind:'mortar'; targetX:number; radius:number; }
export interface TankShell extends Kinematic { kind:'tankShell'; radius:number; }
export interface Missile extends Kinematic { kind:'missile'; radius:number; angle:number; }
export type EnemyProjectile = TankShell|Missile;
export interface BanzaiGroup { id:number; side:Side; members:number[]; timer:number; committed:boolean; resolved:boolean; }
export interface Explosion { x:number; y:number; life:number; maxLife:number; radius:number; }
export type Status = 'active'|'relief'|'lost';
