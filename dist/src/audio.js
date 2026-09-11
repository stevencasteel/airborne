import { W } from './config.js';
export class AudioManager {
    ctx = null;
    master = null;
    compressor = null;
    loops = new Map();
    muted = false;
    suspended = false;
    oneShots = 0;
    async unlock() {
        if (!this.ctx) {
            try {
                const AC = window.AudioContext ?? window.webkitAudioContext;
                if (!AC) return;
                const ctx = new AC(); this.ctx = ctx;
                const master = ctx.createGain(), comp = ctx.createDynamicsCompressor(); master.gain.value = .24; master.connect(comp); comp.connect(ctx.destination); this.master = master; this.compressor = comp;
                this.makeLoops(); this.rampMaster();
            } catch { return; }
        }
        try { if (this.ctx.state === 'suspended') await this.ctx.resume(); } catch {}
    }
    setMuted(v) { this.muted = v; this.rampMaster(); }
    toggle() { this.setMuted(!this.muted); return this.muted; }
    setSuspended(v) { this.suspended = v; this.rampMaster(); if (v) for (const l of this.loops.values()) l.gain.gain.setValueAtTime(0, this.ctx?.currentTime ?? 0); }
    rampMaster() { if (!this.ctx || !this.master) return; const now = this.ctx.currentTime; this.master.gain.cancelScheduledValues(now); this.master.gain.setTargetAtTime(this.muted || this.suspended ? 0 : .24, now, .02); }
    handle(events) { for (const e of events) this.oneShot(e); }
    updateContinuous(g) {
        if (!this.ctx) return;
        const active = (kind) => g.aircraft.find(a => a.alive && a.kind === kind && (a.kind !== 'jet' || a.state !== 'warning'));
        const heli = active('helicopter'), transport = active('transport'), jet = active('jet'), tank = g.tanks.find(t => t.alive && t.state === 'driving');
        this.setLoop('heli', heli?.x, heli?.alive ? .022 : 0); this.setLoop('transport', transport?.x, transport?.alive ? .018 : 0); this.setLoop('jet', jet?.x, jet?.alive ? .035 : 0); this.setLoop('tank', tank?.x, tank?.alive ? .012 : 0);
    }
    setLoop(name, x, gain) { const l = this.loops.get(name); if (!l || !this.ctx) return; const now = this.ctx.currentTime; l.gain.gain.setTargetAtTime(this.suspended ? 0 : gain, now, .05); l.pan.pan.setTargetAtTime(x === undefined ? 0 : Math.max(-1, Math.min(1, (x / W) * 2 - 1)), now, .08); }
    makeLoops() {
        if (!this.ctx || !this.master) return; const ctx = this.ctx;
        const mkOsc = (name, type, f) => { const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(); o.type = type; o.frequency.value = f; g.gain.value = 0; o.connect(g); g.connect(p); p.connect(this.master); o.start(); this.loops.set(name, { osc:o, gain:g, pan:p }); };
        mkOsc('heli','sawtooth',66); mkOsc('transport','triangle',48); mkOsc('tank','square',38);
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); for (let i=0;i<len;i++) d[i] = (Math.random()*2-1)*.45;
        const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), g=ctx.createGain(), p=ctx.createStereoPanner(); src.buffer=buf; src.loop=true; filter.type='bandpass'; filter.frequency.value=1200; filter.Q.value=.7; g.gain.value=0; src.connect(filter); filter.connect(g); g.connect(p); p.connect(this.master); src.start(); this.loops.set('jet',{source:src,gain:g,pan:p});
    }
    oneShot(e) {
        if (!this.ctx || !this.master || this.oneShots>=20) return; const ctx=this.ctx, now=ctx.currentTime; this.oneShots++;
        const g=ctx.createGain(), p=ctx.createStereoPanner(); p.pan.value=e.x===undefined?0:Math.max(-1,Math.min(1,(e.x/W)*2-1)); g.connect(p); p.connect(this.master);
        const o=ctx.createOscillator(); o.connect(g); let f=220, type='triangle', dur=.18;
        switch(e.type){case'aaShot':f=190;type='square';dur=.075;break;case'mortarShot':f=82;type='sine';dur=.22;break;case'overheat':f=115;type='sawtooth';dur=.35;break;case'ricochet':f=1250;dur=.08;break;case'canopyCut':f=650;dur=.08;break;case'vehicleHit':f=170;type='square';dur=.12;break;case'vehicleDestroyed':f=70;type='sawtooth';dur=.34;break;case'tankFire':f=68;type='square';dur=.25;break;case'jetWarning':f=410;type='sawtooth';dur=.7;o.frequency.setValueAtTime(300,now);o.frequency.exponentialRampToValueAtTime(880,now+.68);break;case'missileRelease':f=145;type='square';dur=.22;break;case'banzaiWarning':f=155;type='square';dur=.32;break;case'bunkerHit':f=52;type='sawtooth';dur=.48;break;case'bunkerDestroyed':f=42;type='sawtooth';dur=.75;break;case'relief':f=330;type='sine';dur=.85;o.frequency.setValueAtTime(330,now);o.frequency.setValueAtTime(440,now+.2);o.frequency.setValueAtTime(660,now+.42);break;case'transportDrop':f=92;type='sine';dur=.28;break;case'tankLock':f=780;dur=.1;break;default:f=130;dur=.13;}
        o.type=type; if(e.type!=='jetWarning'&&e.type!=='relief')o.frequency.value=f; g.gain.setValueAtTime(e.type==='bunkerDestroyed'?.28:e.type==='aaShot'?.09:.15,now); g.gain.exponentialRampToValueAtTime(.0001,now+dur); o.start(now); o.stop(now+dur); o.onended=()=>{try{o.disconnect();g.disconnect();p.disconnect();}catch{} this.oneShots=Math.max(0,this.oneShots-1);};
    }
}
