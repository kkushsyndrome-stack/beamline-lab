import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/brachy.js'] }); if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, X = BL.brachy;
// synthetic: y = exp(-0.12 (r-1)) * (1+0.05r)
const ytrue = r => Math.exp(-0.12*(r-1))*(1+0.03*r);
const d = []; for (let x=0.4;x<18;x+=0.2) d.push(x);
const D = d.map(x => { let s=0; const n=4000, pm=Math.PI/2*0.9999; for(let k=0;k<n;k++){const ph=(k+.5)/n*pm; s+=ytrue(x/Math.cos(ph));} return 2/x*s*pm/n; });
const noisy = D.map(v=>v*(1+0.01*(Math.random()-.5)*2));
const inv = X.invertLine(d, noisy, D.map(v=>0.01*v));
for (const r of [0.5,1,2,5,10,15]) console.log(r, (X.interp(inv.nodes.map((x,i)=>[x,inv.y[i]]), r)/X.interp(inv.nodes.map((x,i)=>[x,inv.y[i]]),1)).toFixed(4), (ytrue(r)/ytrue(1)).toFixed(4));
// engine
const t0=Date.now();
const res = X.mcRadial(X.LINES.ir192, 3.0e6, { chunks: 6 });
console.log('ms', Date.now()-t0, 'meanE', X.meanE(X.LINES.ir192));
res.r.forEach((r,i)=>console.log(r, res.g[i].toFixed(4), '+-', res.se[i].toFixed(4), 'fit1', X.gFit1(r)/X.gFit1(1), 'fit2', X.gFit2(r)/X.gFit2(1)));
process.exit(0);
