export class Rng {
  private state:number;
  constructor(seed:number){ this.state=seed>>>0 || 1; }
  next(){ let x=this.state; x ^= x<<13; x ^= x>>>17; x ^= x<<5; this.state=x>>>0; return this.state/4294967296; }
  range(a:number,b:number){ return a+(b-a)*this.next(); }
  pick<T>(arr:readonly T[]):T { const v=arr[Math.floor(this.next()*arr.length)]; if(v===undefined) throw new Error('empty pick'); return v; }
  side():-1|1 { return this.next()<0.5?-1:1; }
}
