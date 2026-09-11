import { BUNKER, COLORS, FIXED_DT, GAMEPLAY_SEED, GROUND_Y, LIMITS, MISSION_SECONDS, SCHEDULE, WEAPONS } from './config.js';
import { clamp, dist2, norm, segmentCircle, turnToward } from './collision.js';
import { Rng } from './rng.js';
import type { AAShell, Aircraft, BanzaiGroup, EnemyProjectile, Explosion, GameEvent, HeatState, Helicopter, InputState, Jet, Missile, MortarShell, Particle, Side, SpawnEventState, Status, Tank, TankShell, Transport, Trooper, WeaponMode } from './types.js';

const TAU = Math.PI*2;
const deg = (v:number)=>v*Math.PI/180;
const dirForSide = (s:Side)=>s===-1?1:-1;
const rallyX = (s:Side)=>s===-1?300:660;

export class Game {
  elapsed=0;
  status:Status='active';
  statusTimer=0;
  integrity=3;
  spawnProtection=1;
  damageGrace=0;
  weapon:WeaponMode='aa';
  aaHeat:HeatState={value:0,overheated:false,lock:0,cooldown:0};
  mortarHeat:HeatState={value:0,overheated:false,lock:0,cooldown:0};
  aimAngle=Math.PI/2;
  mortarTargetX:number=BUNKER.x;
  nextId=1;
  rng=new Rng(GAMEPLAY_SEED);
  cosmeticRng=new Rng(0xA17B0A);
  schedule:SpawnEventState[]=[];
  aircraft:Aircraft[]=[];
  troopers:Trooper[]=[];
  tanks:Tank[]=[];
  aaShells:AAShell[]=[];
  mortarShells:MortarShell[]=[];
  enemyProjectiles:EnemyProjectile[]=[];
  banzai:BanzaiGroup[]=[];
  explosions:Explosion[]=[];
  particles:Particle[]=[];
  events:GameEvent[]=[];
  hintElapsed=0;
  hintReplay=false;
  hintAimed=false;
  hintFired=false;
  hintSwitched=false;
  caption='';
  captionTimer=0;
  rallyCaptionShown=false;
  transformTimer=0;
  shake=0;
  shakePhase=0;
  lastInput:InputState={mouse:{x:480,y:220},fireHeld:false,focused:true};
  transportSerial=0;
  pendingDamage:Array<'missile'|'tank'|'banzai'>=[];

  constructor(){ this.reset(); }

  reset(){
    this.elapsed=0; this.status='active'; this.statusTimer=0; this.integrity=3; this.spawnProtection=1; this.damageGrace=0;
    this.weapon='aa'; this.aaHeat={value:0,overheated:false,lock:0,cooldown:0}; this.mortarHeat={value:0,overheated:false,lock:0,cooldown:0};
    this.aimAngle=Math.PI/2; this.mortarTargetX=BUNKER.x; this.nextId=1; this.rng=new Rng(GAMEPLAY_SEED); this.cosmeticRng=new Rng(0xA17B0A);
    this.aircraft=[]; this.troopers=[]; this.tanks=[]; this.aaShells=[]; this.mortarShells=[]; this.enemyProjectiles=[]; this.banzai=[]; this.explosions=[]; this.particles=[]; this.events=[];
    this.hintElapsed=0; this.hintReplay=false; this.hintAimed=false; this.hintFired=false; this.hintSwitched=false; this.caption=''; this.captionTimer=0; this.rallyCaptionShown=false;
    this.transformTimer=0; this.shake=0; this.shakePhase=0; this.transportSerial=0; this.pendingDamage=[];
    this.schedule=SCHEDULE.map(s=>{
      const jitter=s.exact?0:this.rng.range(-2,2);
      const e:SpawnEventState={time:s.time,due:s.time+jitter,kind:s.kind,phaseEnd:s.phaseEnd,done:false};
      if(s.drops!==undefined)e.drops=s.drops;
      if(s.side!==undefined)e.side=s.side;
      if(s.note!==undefined)e.note=s.note;
      return e;
    }).sort((a,b)=>a.due-b.due);
  }

  consumeEvents(){ const e=this.events; this.events=[]; return e; }
  showHint(){ this.hintReplay=true; this.hintElapsed=0; }
  toggleWeapon(){ if(this.status!=='active')return; this.weapon=this.weapon==='aa'?'mortar':'aa'; this.transformTimer=.10; this.hintSwitched=true; }

  update(input:InputState,dt=FIXED_DT){
    this.lastInput=input;
    this.shake=Math.max(0,this.shake-dt*8); this.shakePhase+=dt*36;
    if(this.transformTimer>0)this.transformTimer=Math.max(0,this.transformTimer-dt);
    if(this.captionTimer>0){ this.captionTimer-=dt; if(this.captionTimer<=0)this.caption=''; }
    this.hintElapsed+=dt;
    const dx=input.mouse.x-BUNKER.x, dy=-(input.mouse.y-BUNKER.y);
    if(Math.abs(dx)>2||Math.abs(dy)>2)this.hintAimed=true;
    const target=Math.atan2(Math.max(0,dy),dx);
    const clamped=clamp(target,deg(12),deg(168));
    this.aimAngle=turnToward(this.aimAngle,clamped,deg(WEAPONS.aa.turretDegPerSec)*dt);
    this.mortarTargetX=clamp(input.mouse.x,56,904);

    if(this.status==='lost'){
      this.statusTimer-=dt; this.updateCosmetics(dt); if(this.statusTimer<=0)this.reset(); return;
    }
    if(this.status==='relief'){
      this.statusTimer+=dt; this.pendingDamage=[];
      if(this.statusTimer<.4){ this.updateEnemyProjectiles(dt); this.resolvePendingDamage(); if((this.status as Status)==='lost'){this.updateCosmetics(dt);return;} }
      if(this.statusTimer>=.4 && this.aircraft.length+this.troopers.length+this.tanks.length+this.enemyProjectiles.length>0){
        this.aircraft=[]; this.troopers=[]; this.tanks=[]; this.enemyProjectiles=[]; this.banzai=[];
        this.events.push({type:'relief',x:BUNKER.x,y:120,strength:1}); this.addBurst(BUNKER.x,190,COLORS.relief,22,180);
      }
      this.updatePlayerProjectiles(dt,false); this.updateCosmetics(dt);
      if(this.statusTimer>=1.8)this.reset();
      return;
    }

    this.elapsed+=dt;
    this.spawnProtection=Math.max(0,this.spawnProtection-dt); this.damageGrace=Math.max(0,this.damageGrace-dt);
    if(this.elapsed>=MISSION_SECONDS){
      this.elapsed=MISSION_SECONDS; this.status='relief'; this.statusTimer=0; this.events.push({type:'relief',x:BUNKER.x,y:150});
      for(const s of this.schedule)s.done=true;
      this.aircraft=this.aircraft.filter(a=>a.x>=0&&a.x<=960);
      return;
    }

    this.updateHeat(input,dt);
    if(input.fireHeld)this.tryFire(input);
    this.processSchedule();
    this.updateAircraft(dt);
    this.updateTroopers(dt);
    this.updateTanks(dt);
    this.pendingDamage=[];
    this.updateBanzai(dt);
    this.updatePlayerProjectiles(dt,true);
    this.updateEnemyProjectiles(dt);
    this.resolvePendingDamage();
    this.updateCosmetics(dt);
    this.cleanup();
    this.maybeContextCaption();
  }

  private updateHeat(input:InputState,dt:number){
    const aa=this.aaHeat, mo=this.mortarHeat;
    aa.cooldown=Math.max(0,aa.cooldown-dt); mo.cooldown=Math.max(0,mo.cooldown-dt); aa.lock=Math.max(0,aa.lock-dt); mo.lock=Math.max(0,mo.lock-dt);
    const aaCool=input.fireHeld&&this.weapon==='aa'?WEAPONS.aa.coolHeld:WEAPONS.aa.coolIdle;
    aa.value=Math.max(0,aa.value-aaCool*dt); mo.value=Math.max(0,mo.value-WEAPONS.mortar.cool*dt);
    if(aa.overheated&&aa.lock<=0&&aa.value<=WEAPONS.aa.resumeHeat)aa.overheated=false;
    if(mo.overheated&&mo.lock<=0&&mo.value<=WEAPONS.mortar.resumeHeat)mo.overheated=false;
  }

  private tryFire(input:InputState){
    if(this.status!=='active')return;
    if(this.weapon==='aa'){
      const h=this.aaHeat;
      if(h.cooldown>0||h.overheated||this.aaShells.length>=LIMITS.aaShells)return;
      const a=this.aimAngle, ox=BUNKER.x+Math.cos(a)*WEAPONS.aa.muzzle, oy=BUNKER.y-Math.sin(a)*WEAPONS.aa.muzzle;
      const vx=Math.cos(a)*WEAPONS.aa.speed, vy=-Math.sin(a)*WEAPONS.aa.speed;
      this.aaShells.push({id:this.id(),kind:'aa',x:ox,y:oy,px:ox,py:oy,vx,vy,alive:true,life:WEAPONS.aa.life,angle:Math.atan2(vy,vx),initialX:ox,initialY:oy,initialDx:Math.cos(a),initialDy:-Math.sin(a),radius:WEAPONS.aa.radius,trail:[{x:ox,y:oy}]});
      h.cooldown=WEAPONS.aa.interval; h.value=Math.min(1.08,h.value+WEAPONS.aa.heatPerShot); this.events.push({type:'aaShot',x:ox,y:oy}); this.hintFired=true;
      if(h.value>=1){ h.overheated=true; h.lock=WEAPONS.aa.lockMin; this.events.push({type:'overheat',x:BUNKER.x,y:BUNKER.y,strength:.3}); this.shake=Math.max(this.shake,.3); }
    } else {
      const h=this.mortarHeat;
      if(h.cooldown>0||h.overheated||this.mortarShells.length>=LIMITS.mortarShells)return;
      const x0=BUNKER.x, y0=BUNKER.y-12, tx=this.mortarTargetX, range=Math.abs(tx-x0);
      const t=.55+clamp((range-80)/(424-80),0,1)*.50;
      const vx=(tx-x0)/t, vy=(GROUND_Y-y0-.5*WEAPONS.mortar.gravity*t*t)/t;
      this.mortarShells.push({id:this.id(),kind:'mortar',x:x0,y:y0,px:x0,py:y0,vx,vy,alive:true,targetX:tx,radius:WEAPONS.mortar.radius});
      h.cooldown=WEAPONS.mortar.interval; h.value=Math.min(1.08,h.value+WEAPONS.mortar.heatPerShot); this.events.push({type:'mortarShot',x:x0,y:y0}); this.hintFired=true; this.shake=Math.max(this.shake,.45);
      if(h.value>=1){ h.overheated=true; h.lock=WEAPONS.mortar.lockMin; this.events.push({type:'overheat',x:BUNKER.x,y:BUNKER.y,strength:.4}); }
    }
  }

  private processSchedule(){
    for(const s of this.schedule){
      if(s.done||s.due>this.elapsed)continue;
      if(this.atCap(s.kind)){
        s.due+=1; if(s.due>=s.phaseEnd)s.done=true; continue;
      }
      let side=s.side;
      if(side===undefined){
        if(s.note==='fewer-side'){
          const left=this.troopers.filter(t=>t.alive&&t.side===-1&&['grounded','stunned','charging'].includes(t.state)).length;
          const right=this.troopers.filter(t=>t.alive&&t.side===1&&['grounded','stunned','charging'].includes(t.state)).length;
          side=left<right?-1:right<left?1:this.rng.side();
        } else if(s.kind==='transport') side=(this.transportSerial++%2===0?-1:1);
        else side=this.rng.side();
      }
      if(s.kind==='helicopter')this.spawnHelicopter(side,s.drops??1);
      else if(s.kind==='transport')this.spawnTransport(side);
      else this.spawnJet(side);
      s.done=true;
    }
  }

  private atCap(kind:'helicopter'|'transport'|'jet'){
    if(kind==='helicopter')return this.aircraft.filter(a=>a.kind==='helicopter'&&a.alive).length>=LIMITS.helicopters;
    if(kind==='transport')return this.aircraft.filter(a=>a.kind==='transport'&&a.alive).length>=LIMITS.transports;
    return this.aircraft.filter(a=>a.kind==='jet'&&a.alive).length>=LIMITS.jets;
  }

  private spawnHelicopter(side:Side,drops:1|2){
    const dir=dirForSide(side), x=side===-1?-55:1015, lane=this.rng.pick([145,190,235] as const);
    const speed=this.elapsed<72?this.rng.range(92,102):this.elapsed<226?this.rng.range(100,110):this.rng.range(108,118);
    const dropXs=drops===1?[side===-1?350:610]:side===-1?[300,610]:[660,350];
    this.aircraft.push({id:this.id(),kind:'helicopter',side,hp:1,x,y:lane,px:x,py:lane,vx:dir*speed,vy:0,alive:true,speed,lane,dropsTotal:drops,dropsDone:0,dropXs,dropTell:0,state:'flying',deathTimer:0});
  }

  private spawnTransport(side:Side){
    const dir=dirForSide(side),x=side===-1?-90:1050,y=175;
    const releaseX=side===-1?this.rng.range(330,555):this.rng.range(405,630);
    this.aircraft.push({id:this.id(),kind:'transport',side,hp:2,x,y,px:x,py:y,vx:dir*145,vy:0,alive:true,releaseX,warned:false,tell:0,cargoReleased:false,state:'flying',deathTimer:0});
  }

  private spawnJet(side:Side){
    const x=side===-1?-120:1080,altitude=this.rng.pick([120,160,205] as const);
    const j:Jet={id:this.id(),kind:'jet',side,hp:2,x,y:altitude,px:x,py:altitude,vx:dirForSide(side)*440,vy:0,alive:true,altitude,state:'warning',warning:1.15,lock:0,lockStarted:false,locked:0,fired:false,deathTimer:0};
    this.aircraft.push(j);this.events.push({type:'jetWarning',x:side===-1?20:940,y:altitude});
  }

  private updateAircraft(dt:number){
    for(const a of this.aircraft){
      if(!a.alive)continue;a.px=a.x;a.py=a.y;
      if(a.state==='dying'){
        a.deathTimer-=dt;a.vy+=220*dt;a.x+=a.vx*dt*.35;a.y+=a.vy*dt;if(a.deathTimer<=0||a.y>GROUND_Y+40)a.alive=false;continue;
      }
      if(a.kind==='helicopter')this.updateHelicopter(a,dt);
      else if(a.kind==='transport')this.updateTransport(a,dt);
      else this.updateJet(a,dt);
    }
  }

  private updateHelicopter(h:Helicopter,dt:number){
    if(h.state==='flying'&&h.dropsDone<h.dropsTotal){
      const tx=h.dropXs[h.dropsDone]; if(tx!==undefined&&Math.abs(h.x-tx)<h.speed*.20){h.state='dropTell';h.dropTell=.32;h.vx=0;}
    }
    if(h.state==='dropTell'){
      h.dropTell-=dt;if(h.dropTell<=0){this.spawnTrooper(h.x,h.y+16,h.side);h.dropsDone++;h.state='flying';h.vx=dirForSide(h.side)*h.speed;}
    } else h.x+=h.vx*dt;
    if(h.x<-90||h.x>1050)h.alive=false;
  }

  private updateTransport(t:Transport,dt:number){
    if(t.state==='flying'&&!t.cargoReleased&&Math.abs(t.x-t.releaseX)<145*.30){t.state='dropTell';t.tell=.55;t.vx=0;t.warned=true;this.events.push({type:'transportDrop',x:t.x,y:t.y});}
    if(t.state==='dropTell'){
      t.tell-=dt;if(t.tell<=0){this.spawnTank(t.x,t.y+20,t.side);t.cargoReleased=true;t.state='flying';t.vx=dirForSide(t.side)*145;}
    } else t.x+=t.vx*dt;
    if(t.x<-120||t.x>1080)t.alive=false;
  }

  private updateJet(j:Jet,dt:number){
    if(j.state==='warning'){
      j.warning-=dt;if(j.warning<=0){j.state='flying';j.x=j.side===-1?-80:1040;j.px=j.x;j.vx=dirForSide(j.side)*440;}return;
    }
    j.x+=j.vx*dt;
    if(!j.fired){
      const within=Math.abs(j.x-BUNKER.x)<270;
      if(within&&!j.lockStarted){j.lockStarted=true;j.lock=.42;j.locked=0;}
      if(j.lockStarted){j.lock-=dt;j.locked+=dt;if(j.lock<=0){this.spawnMissile(j.x,j.y);j.fired=true;this.events.push({type:'missileRelease',x:j.x,y:j.y});}}
    }
    if(j.x<-110||j.x>1070)j.alive=false;
  }

  private spawnTrooper(x:number,y:number,side:Side){
    if(this.troopers.filter(t=>t.alive).length>=LIMITS.infantry)return;
    this.troopers.push({id:this.id(),kind:'trooper',side,x,y,px:x,py:y,vx:this.rng.range(-12,12),vy:98,alive:true,state:'falling',stateTimer:.28,canopy:true,drift:this.rng.range(-9,9),chargeGroup:null});
  }

  private updateTroopers(dt:number){
    for(const t of this.troopers){
      if(!t.alive)continue;t.px=t.x;t.py=t.y;
      if(t.state==='falling'){
        t.stateTimer-=dt;t.x+=t.vx*dt;t.y+=t.vy*dt;if(t.stateTimer<=0){t.state='parachute';t.vy=74;}
      } else if(t.state==='parachute'){
        t.x+=t.drift*dt;t.y+=74*dt;if(t.y>=GROUND_Y-8){t.y=GROUND_Y-8;t.state='grounded';t.vy=0;t.vx=0;}
      } else if(t.state==='hardFall'){
        t.vy+=430*dt;t.y+=t.vy*dt;if(t.y>=GROUND_Y-8){t.y=GROUND_Y-8;t.state='stunned';t.stateTimer=.55;t.vx=0;t.vy=0;}
      } else if(t.state==='stunned'){
        t.stateTimer-=dt;if(t.stateTimer<=0)t.state='grounded';
      } else if(t.state==='grounded'){
        const rx=rallyX(t.side), dir=Math.sign(rx-t.x);const speed=this.elapsed<145?54:this.elapsed<304?64:72;t.vx=dir*speed;t.x+=t.vx*dt;if(Math.abs(t.x-rx)<4){t.x=rx;t.vx=0;}
      } else if(t.state==='charging'){
        t.vx=(BUNKER.x-t.x>0?1:-1)*112;t.x+=t.vx*dt;if(Math.abs(t.x-BUNKER.x)<28){t.alive=false;this.queueBunkerDamage('banzai');}
      }
    }
  }

  private spawnTank(x:number,y:number,side:Side){
    if(this.tanks.filter(t=>t.alive).length>=LIMITS.tanks)return;
    this.tanks.push({id:this.id(),kind:'tank',side,x,y,px:x,py:y,vx:0,vy:58,alive:true,state:'descending',canopy:true,hp:2,stateTimer:0,targetX:BUNKER.x,shotCooldown:1.3});
  }

  private updateTanks(dt:number){
    for(const t of this.tanks){
      if(!t.alive)continue;t.px=t.x;t.py=t.y;
      if(t.state==='descending'){
        t.y+=58*dt;if(t.y>=GROUND_Y-13){t.y=GROUND_Y-13;t.state='driving';t.vy=0;t.shotCooldown=1.0;}
      } else if(t.state==='hardFall'){
        t.vy+=390*dt;t.y+=t.vy*dt;if(t.y>=GROUND_Y-13){t.y=GROUND_Y-13;t.state='driving';t.vy=0;t.shotCooldown=.7;}
      } else if(t.state==='driving'){
        const target=t.side===-1?370:590;t.vx=(target-t.x>0?1:-1)*38;t.x+=t.vx*dt;t.shotCooldown-=dt;if(Math.abs(t.x-target)<8)t.vx=0;
        if(t.shotCooldown<=0){t.state='aiming';t.stateTimer=.90;this.events.push({type:'tankLock',x:t.x,y:t.y});}
      } else if(t.state==='aiming'){
        t.stateTimer-=dt;if(t.stateTimer<=0)t.state='locked';
      } else if(t.state==='locked'){
        this.spawnTankShell(t.x,t.y-12);t.state='recovery';t.stateTimer=1.65;this.events.push({type:'tankFire',x:t.x,y:t.y});
      } else if(t.state==='recovery'){
        t.stateTimer-=dt;if(t.stateTimer<=0){t.state='driving';t.shotCooldown=.1;}
      }
    }
  }

  private updateBanzai(dt:number){
    for(const side of [-1,1] as const){
      const candidates=this.troopers.filter(t=>t.alive&&t.side===side&&t.state==='grounded'&&Math.abs(t.x-rallyX(side))<18&&t.chargeGroup===null);
      if(candidates.length>=3){
        const existing=this.banzai.find(g=>!g.resolved&&g.side===side);
        if(!existing){const members=candidates.slice(0,3).map(t=>t.id);const group={id:this.id(),side,members,timer:.85,committed:false,resolved:false};this.banzai.push(group);for(const t of candidates.slice(0,3))t.chargeGroup=group.id;this.events.push({type:'banzaiWarning',x:rallyX(side),y:GROUND_Y});}
      }
    }
    for(const g of this.banzai){
      if(g.resolved)continue;const members=g.members.map(id=>this.troopers.find(t=>t.id===id&&t.alive)).filter((t):t is Trooper=>Boolean(t));
      if(members.length<3){for(const t of members)t.chargeGroup=null;g.resolved=true;continue;}
      if(!g.committed){g.timer-=dt;if(g.timer<=0){g.committed=true;for(const t of members)t.state='charging';}}
      if(g.committed&&members.every(t=>!t.alive))g.resolved=true;
    }
  }

  private updatePlayerProjectiles(dt:number,collide:boolean){
    for(const s of this.aaShells){
      if(!s.alive)continue; s.px=s.x;s.py=s.y;s.life-=dt;if(s.life<=0){s.alive=false;continue;}
      if(this.lastInput.mouse.y<GROUND_Y){
        const desired=Math.atan2(this.lastInput.mouse.y-s.y,this.lastInput.mouse.x-s.x);
        let a=turnToward(s.angle,desired,deg(WEAPONS.aa.steerDegPerSec)*dt);
        const ndx=Math.cos(a), ndy=Math.sin(a);
        if(ndx*s.initialDx+ndy*s.initialDy<0)a=s.angle;
        s.angle=a;s.vx=Math.cos(a)*WEAPONS.aa.speed;s.vy=Math.sin(a)*WEAPONS.aa.speed;
      }
      s.x+=s.vx*dt;s.y+=s.vy*dt;s.trail.push({x:s.x,y:s.y});if(s.trail.length>8)s.trail.shift();
      if(collide)this.resolveAAHit(s);
      if(s.x<-30||s.x>990||s.y<60||s.y>GROUND_Y+10)s.alive=false;
    }
    for(const m of this.mortarShells){
      if(!m.alive)continue;m.px=m.x;m.py=m.y;m.vy+=WEAPONS.mortar.gravity*dt;m.x+=m.vx*dt;m.y+=m.vy*dt;
      let direct=false;
      if(collide){
        for(const a of this.aircraft){ if(!a.alive||a.kind==='jet'&&a.state==='warning')continue; const r=a.kind==='transport'?49:a.kind==='helicopter'?34:35; if(segmentCircle(m.px,m.py,m.x,m.y,a.x,a.y,r)!==null){ this.damageAircraft(a,1); direct=true; break; } }
        if(!direct){ for(const t of this.troopers){ if(t.alive&&segmentCircle(m.px,m.py,m.x,m.y,t.x,t.y,10)!==null){this.killTrooper(t);direct=true;break;} } }
        if(!direct){ for(const t of this.tanks){ if(t.alive&&(t.state==='descending'||t.state==='hardFall')&&segmentCircle(m.px,m.py,m.x,m.y,t.x,t.y,22)!==null){t.hp--;if(t.hp<=0)this.killTank(t);direct=true;break;} } }
        if(!direct){ for(const p of this.enemyProjectiles){ if(p.alive&&segmentCircle(m.px,m.py,m.x,m.y,p.x,p.y,10)!==null){p.alive=false;direct=true;break;} } }
      }
      if(direct||m.y>=GROUND_Y){ this.detonateMortar(m.x,Math.min(m.y,GROUND_Y));m.alive=false; }
    }
  }

  private resolveAAHit(s:AAShell){
    type Hit={t:number;priority:number;kind:string;obj:EnemyProjectile|Trooper|Aircraft|Tank};
    const hits:Hit[]=[]; const consider=(t:number|null,priority:number,kind:string,obj:Hit['obj'])=>{if(t!==null)hits.push({t,priority,kind,obj});};
    for(const p of this.enemyProjectiles)if(p.alive)consider(segmentCircle(s.px,s.py,s.x,s.y,p.x,p.y,s.radius+p.radius),1,'projectile',p);
    for(const t of this.troopers){
      if(!t.alive)continue;
      consider(segmentCircle(s.px,s.py,s.x,s.y,t.x,t.y,7+s.radius),2,'trooper',t);
      if(t.state==='parachute'&&t.canopy)consider(segmentCircle(s.px,s.py,s.x,s.y,t.x,t.y-17,17+s.radius),3,'canopy',t);
    }
    for(const a of this.aircraft){
      if(!a.alive||a.kind==='jet'&&a.state==='warning')continue; const r=a.kind==='transport'?49:a.kind==='helicopter'?34:35; consider(segmentCircle(s.px,s.py,s.x,s.y,a.x,a.y,r+s.radius),4,'aircraft',a);
    }
    for(const t of this.tanks){
      if(!t.alive)continue;
      if(t.state==='descending'||t.state==='hardFall'){
        consider(segmentCircle(s.px,s.py,s.x,s.y,t.x,t.y,18+s.radius),4,'tankAir',t);
        if(t.canopy)consider(segmentCircle(s.px,s.py,s.x,s.y,t.x,t.y-24,21+s.radius),3,'tankCanopy',t);
      } else consider(segmentCircle(s.px,s.py,s.x,s.y,t.x,t.y,20+s.radius),5,'tankGround',t);
    }
    if(hits.length===0)return;
    hits.sort((a,b)=>a.t-b.t || a.priority-b.priority); const best=hits[0]; if(!best)return;
    s.x=s.px+(s.x-s.px)*best.t;s.y=s.py+(s.y-s.py)*best.t;s.alive=false;
    const obj=best.obj;
    if(best.kind==='projectile'){ (obj as EnemyProjectile).alive=false; this.events.push({type:'impact',x:s.x,y:s.y}); this.addBurst(s.x,s.y,COLORS.hostileProjectile,7,90); }
    else if(best.kind==='trooper')this.killTrooper(obj as Trooper);
    else if(best.kind==='canopy'){ const t=obj as Trooper; if(t.canopy){t.canopy=false;t.state='hardFall';t.stateTimer=GROUND_Y-t.y;t.vy=135;this.events.push({type:'canopyCut',x:t.x,y:t.y});} }
    else if(best.kind==='aircraft')this.damageAircraft(obj as Aircraft,1);
    else if(best.kind==='tankAir'){ const t=obj as Tank;t.hp--;this.events.push({type:'vehicleHit',x:t.x,y:t.y});if(t.hp<=0)this.killTank(t); }
    else if(best.kind==='tankCanopy'){ const t=obj as Tank;if(t.canopy){t.canopy=false;t.state='hardFall';t.stateTimer=GROUND_Y-t.y;t.vy=100;this.events.push({type:'canopyCut',x:t.x,y:t.y});} }
    else { this.events.push({type:'ricochet',x:s.x,y:s.y}); this.addBurst(s.x,s.y,'#D8FBFF',4,80); }
  }

  private detonateMortar(x:number,y:number){
    this.explosions.push({x,y,life:.34,maxLife:.34,radius:70});this.events.push({type:'impact',x,y,strength:1});this.shake=Math.max(this.shake,1);
    for(const t of this.troopers){ if(!t.alive)continue; const d=Math.sqrt(dist2(x,y,t.x,t.y)); if(d<=WEAPONS.mortar.lethalInner || (d<=WEAPONS.mortar.lethalOuter && d<=WEAPONS.mortar.lethalOuter))this.killTrooper(t); }
    for(const t of this.tanks){ if(t.alive&&t.state!=='descending'&&t.state!=='hardFall'&&dist2(x,y,t.x,t.y)<=WEAPONS.mortar.tankRadius**2){t.hp--;this.events.push({type:'vehicleHit',x:t.x,y:t.y});if(t.hp<=0)this.killTank(t);} }
    for(const p of this.enemyProjectiles){if(p.alive&&dist2(x,y,p.x,p.y)<=48**2)p.alive=false;}
    this.addBurst(x,y,COLORS.warning,18,155);
  }

  private updateEnemyProjectiles(dt:number){
    for(const p of this.enemyProjectiles){
      if(!p.alive)continue;p.px=p.x;p.py=p.y;
      if(p.kind==='missile'){
        const desired=Math.atan2(BUNKER.y-p.y,BUNKER.x-p.x); p.angle=turnToward(p.angle,desired,deg(38)*dt);p.vx=Math.cos(p.angle)*285;p.vy=Math.sin(p.angle)*285;
      }
      p.x+=p.vx*dt;p.y+=p.vy*dt;
      if(segmentCircle(p.px,p.py,p.x,p.y,BUNKER.x,BUNKER.y-2,29+p.radius)!==null){ p.alive=false; this.queueBunkerDamage(p.kind==='missile'?'missile':'tank'); }
      else if(p.x<-40||p.x>1000||p.y>GROUND_Y+20||p.y<50)p.alive=false;
    }
  }

  private spawnTankShell(x:number,y:number){
    if(this.enemyProjectiles.filter(p=>p.alive).length>=LIMITS.enemyProjectiles)return;
    const n=norm(BUNKER.x-x,BUNKER.y-y); const p:TankShell={id:this.id(),kind:'tankShell',x,y,px:x,py:y,vx:n.x*250,vy:n.y*250,alive:true,radius:6};this.enemyProjectiles.push(p);
  }
  private spawnMissile(x:number,y:number){
    if(this.enemyProjectiles.filter(p=>p.alive).length>=LIMITS.enemyProjectiles)return;
    const n=norm(BUNKER.x-x,BUNKER.y-y), a=Math.atan2(n.y,n.x);const p:Missile={id:this.id(),kind:'missile',x,y,px:x,py:y,vx:n.x*285,vy:n.y*285,alive:true,radius:7,angle:a};this.enemyProjectiles.push(p);
  }

  private damageAircraft(a:Aircraft,damage:number){
    if(!a.alive||a.state==='dying')return;a.hp-=damage;this.events.push({type:'vehicleHit',x:a.x,y:a.y});this.addBurst(a.x,a.y,COLORS.warning,6,95);
    if(a.hp<=0){
      if(a.kind==='transport'&&!a.cargoReleased){ /* cargo destroyed with carrier */ }
      a.state='dying';a.deathTimer=.25;this.events.push({type:'vehicleDestroyed',x:a.x,y:a.y,strength:a.kind==='transport'?1.8:a.kind==='jet'?1.4:1.2});this.shake=Math.max(this.shake,a.kind==='transport'?1.8:1.2);this.addBurst(a.x,a.y,COLORS.hostileProjectile,16,a.kind==='transport'?190:145);
    }
  }
  private killTrooper(t:Trooper){ if(!t.alive)return;t.alive=false;t.state='dead';this.addBurst(t.x,t.y,COLORS.infantryBody,5,80); }
  private killTank(t:Tank){ if(!t.alive)return;t.alive=false;t.state='dead';this.events.push({type:'vehicleDestroyed',x:t.x,y:t.y,strength:2});this.shake=Math.max(this.shake,2);this.addBurst(t.x,t.y,COLORS.tankBody,18,145); }

  private queueBunkerDamage(source:'missile'|'tank'|'banzai'){ this.pendingDamage.push(source); }
  private resolvePendingDamage(){
    if(this.pendingDamage.length===0)return;
    if(this.spawnProtection>0||this.damageGrace>0){this.events.push({type:'impact',x:BUNKER.x,y:BUNKER.y});this.pendingDamage=[];return;}
    const priority:{[K in 'missile'|'tank'|'banzai']:number}={missile:0,tank:1,banzai:2};
    this.pendingDamage.sort((a,b)=>priority[a]-priority[b]);
    this.integrity--;this.damageGrace=.85;this.events.push({type:'bunkerHit',x:BUNKER.x,y:BUNKER.y,strength:4});this.shake=4;this.addBurst(BUNKER.x,BUNKER.y,COLORS.criticalDamage,24,210);this.pendingDamage=[];
    if(this.integrity<=0){this.integrity=0;this.status='lost';this.statusTimer=1.0;this.events.push({type:'bunkerDestroyed',x:BUNKER.x,y:BUNKER.y,strength:6});this.shake=6;}
  }

  private updateCosmetics(dt:number){
    for(const e of this.explosions)e.life-=dt;
    for(const p of this.particles){ if(!p.alive)continue;p.px=p.x;p.py=p.y;p.life-=dt;if(p.life<=0){p.alive=false;continue;}p.vy+=p.gravity*dt;p.x+=p.vx*dt;p.y+=p.vy*dt; }
  }
  private addBurst(x:number,y:number,color:string,count:number,speed:number){
    const room=Math.max(0,LIMITS.particles-this.particles.filter(p=>p.alive).length);count=Math.min(count,room);
    for(let i=0;i<count;i++){const a=this.cosmeticRng.range(0,TAU),s=this.cosmeticRng.range(speed*.25,speed);const life=this.cosmeticRng.range(.18,.55);this.particles.push({id:this.id(),x,y,px:x,py:y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,alive:true,life,maxLife:life,size:this.cosmeticRng.range(1.5,4),color,gravity:150,alpha:1});}
  }
  private cleanup(){
    this.aircraft=this.aircraft.filter(a=>a.alive);this.troopers=this.troopers.filter(t=>t.alive);this.tanks=this.tanks.filter(t=>t.alive);this.aaShells=this.aaShells.filter(s=>s.alive);this.mortarShells=this.mortarShells.filter(s=>s.alive);this.enemyProjectiles=this.enemyProjectiles.filter(p=>p.alive);this.explosions=this.explosions.filter(e=>e.life>0);this.particles=this.particles.filter(p=>p.alive);this.banzai=this.banzai.filter(g=>!g.resolved);
  }
  private maybeContextCaption(){
    if(!this.rallyCaptionShown&&this.elapsed>=105){
      const l=this.troopers.filter(t=>t.alive&&t.side===-1&&t.state==='grounded'&&Math.abs(t.x-300)<30).length;
      const r=this.troopers.filter(t=>t.alive&&t.side===1&&t.state==='grounded'&&Math.abs(t.x-660)<30).length;
      if(l>=2||r>=2){this.caption='GROUND ASSAULT FORMING';this.captionTimer=1.4;this.rallyCaptionShown=true;}
    }
  }
  private id(){return this.nextId++;}
}
