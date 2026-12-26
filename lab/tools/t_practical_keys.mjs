// Direct stored-key regression for the practicals omitted or only indirectly checked by other suites.
// node tools/t_practical_keys.mjs: calculations and 300,000 seeded slab histories (no browser/build).
// The remaining bench transport questions are intentionally excluded from this fast suite.
// Reuses application physics functions/settings, not expected answers. Passing checks show internal consistency.
import { boot } from './dom.mjs';
const app = boot({mods:['mods/a_beams.js','mods/a_machines.js','mods/machines.js','mods/hpdose.js','mods/learn.js','mods/accel.js','mods/geom.js','mods/geom_lib.js','mods/particles.js'],content:'all',quiet:true});
if(app.errors.length){console.error(app.errors);process.exit(1);}
const BL=app.BL,H=BL.hpdose,M=BL.machlab.mlc,HOUR=3600,DAY=86400;
let failed=0,checked=0; const seen=new Set();
const questionKeys=new WeakMap();
for(const t of BL.TUTORIALS)t.steps.forEach((s,si)=>[].concat(s.ask||[]).forEach((a,qi)=>questionKeys.set(a,t.id+'.'+si+'.'+qi)));
const tutorial=id=>{const t=BL.TUTORIALS.find(t=>t.id===id);if(!t)throw Error('Missing tutorial '+id);return t;};
const ask=(id,s,i)=>[].concat(tutorial(id).steps[s].ask||[])[i];
const R=(key,a,v)=>{checked++;seen.add(a);const good=Number.isFinite(v)&&Number.isFinite(a.ans)&&Number.isFinite(a.tol)&&a.tol>=0&&Math.abs(a.ans-v)<=a.tol; if(!good)failed++;console.log((good?'PASS ':'FAIL ')+(questionKeys.get(a)||key)+' stored='+a.ans+' computed='+v+' tolerance='+a.tol);return good;};
  const mo = H.halfSec('Mo-99'), tc = H.halfSec('Tc-99m');

  R('gen.1', ask('hpdosegen', 0, 0), H.tmaxDaughter(mo, tc) / HOUR);
  R('gen.2', ask('hpdosegen', 1, 0), H.ratioLimit(mo, tc, 0.876));
  const g = H.generator({ Tp: mo, Td: tc, branch: 0.876, a0: 20e9, eta: 0.85, elutions: [0, 24 * HOUR], tEnd: 5 * DAY, init: 'equilibrium' });
  R('gen.3a', ask('hpdosegen', 2, 0), g.eluted[0].A / 1e9); R('gen.3b', ask('hpdosegen', 2, 1), g.eluted[1].A / 1e9);
  const lamI = H.lamDay(8.0233, 'd'), fr = H.bio(H.KINDS.iodine, lamI, 'inhal', 3).urine24, dcI = H.doseCoeff(H.KINDS.iodine, lamI, 'inhal', 0.2, 0.02), I = 500 / fr, It = 4.1e4 / H.bio(H.KINDS.iodine, lamI, 'inhal', 3).organ;
  R('int.1', ask('hpdoseint', 0, 0), fr); R('int.2', ask('hpdoseint', 1, 0), I); R('int.4', ask('hpdoseint', 3, 0), It); R('int.5', ask('hpdoseint', 4, 0), It * dcI.perBq * 1000);
  const dcS = H.doseCoeff(H.KINDS.organ, H.lamDay(28.80, 'y'), 'ingest', 0.8, 70);
  R('int.6', ask('hpdoseint', 5, 0), 0.05 / dcS.perBq / 1000);
  const tcs = H.transportAnswer({ nuc: 'Cs-137', act: 0.3, form: 'normal', a: 20, mat: 'lead', cm: 8 }, true, H.CONV), tir = H.transportAnswer({ nuc: 'Ir-192', act: 1.5, form: 'special', a: 20, mat: 'lead', cm: 6 }, true, H.CONV);   // the page's own per-line coefficients, as the tiles use
  R('tr.1a', ask('hpdosetrans', 0, 0), tcs.rates.surface); R('tr.1b', ask('hpdosetrans', 0, 1), tcs.TI); R('tr.2', ask('hpdosetrans', 1, 0), tcs.ratio);
  R('tr.3a', ask('hpdosetrans', 2, 0), tir.ratio); R('tr.3b', ask('hpdosetrans', 2, 1), tir.TI); R('tr.4', ask('hpdosetrans', 3, 0), H.transportIndex(0.012));
  const rate = H.makeRate({ nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true });
  const sh = H.makeRate({ nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: true, mat: 'lead', cm: 2 }, wall: { on: false }, buildup: true });
  R('lost.1a', ask('hpdoselost', 0, 0), rate(1, 0)); R('lost.1b', ask('hpdoselost', 0, 1), Math.sqrt(rate(1, 0) / 0.1));
  R('lost.2', ask('hpdoselost', 1, 0), sh(1, 0)); R('lost.3', ask('hpdoselost', 2, 0), 50 / rate(10, 0));
  const pa = H.publicAction(H.makeRate({ nuc: 'Ir-192', A: 3000, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true })(-28, 14), H.halfSec('Ir-192'), {});
  R('lost.4', ask('hpdoselost', 3, 0), pa.none);
  const kk = H.gammaK('Ir-192') * 1.8e6 * 1.2 / 1000, fit = H.locate(H.surveyData(37, -22, kk, 0.0005, 0.08, 4), { bg: 0.0005, rel: 0.08 });
  R('lost.5a', ask('hpdoselost', 4, 0), fit.x); R('lost.5b', ask('hpdoselost', 4, 1), fit.y);

// Machine settings from t_machines.js; read design facts rather than copying their numbers.
const design=id=>(BL.machines.get(id).design||[]).filter(f=>/^Bending/.test(f.item)).map(f=>f.value).join(' ');
const angle=id=>Number(/([0-9.]+) degree/.exec(design(id))?.[1]);
const mm=(id,off=0)=>M.aperture(id,M.circle(1),'fit',off).mismatchPct;
const tb=BL.beams.get('tb6fff'),vh=BL.beams.get('vhd6fff');
const values={
'machbend':[[angle('versahd'),angle('truebeam')-angle('versahd')],[['truebeam','clinac21ex','halcyon','versahd','unity'].filter(id=>/no bend/i.test(design(id))).length]],
'machmlc':[[BL.machines.get('truebeam').mlc.alternative.widthAtIso,mm('truebeam'),mm('truebeam-alt')],[mm('truebeam',0.25),M.meanMismatch('truebeam',M.circle(1),'fit')],[BL.machines.get('halcyon').mlc.transmission]],
'machfff':[[tb.pdd(10,10,100),vh.pdd(10,10,100),vh.pdd(10,10,100)-tb.pdd(10,10,100)],[100*tb.oar(5,10,10,100),tb.scp(3)],[BL.machines.get('truebeam').doseRates['6 MV FFF'].max,BL.machines.get('versahd').doseRates['6 MV FFF'].max]]};
for(const [id,steps] of Object.entries(values))steps.forEach((vs,s)=>vs.forEach((v,i)=>R(id+'.'+s+'.'+i,ask(id,s,i),v)));
// Question explicitly supplies mu=1.26 /cm and asks for 1% transmission: no transport needed.
R('attenlead.3.0',ask('attenlead',3,0),-Math.log(0.01)/1.26);
// Mayneord prediction explicitly starts at 66.8%, dm=1.7 cm, SSD 100 -> 80 cm.
R('pddmv6.3.0',ask('pddmv6',3,0),66.8*((80+1.7)/(80+10))**2/(((100+1.7)/(100+10))**2));
// The lesson calls this a prediction, but this implementation needs sampled electron fluence.
// A short seeded slab run supplies that spectrum; it does not test the separate cavity-dose question.
BL.store.set('chamberTab','cav');BL.store.set('cavity',{});app.visit('chamber');
const pick=(group,v)=>app.click('#'+group+' button[data-v='+JSON.stringify(String(v))+']');
pick('cav-kind','slab');pick('cav-beam','co60');pick('cav-gas','air');pick('cav-wall','water');pick('cav-gap',0.2);
BL.B.seed(4); BL.B.run(BL.bench.W, BL.bench.beams, 300000);
R('chamberfano.1.0',ask('chamberfano',1,0),BL.bench.stoppingRatio('water','air',true));

// Close the hardcoded-reference gap for the wave-2 accelerator, geometry and proton practicals.
// The arrays follow numeric asks in tutorial order; the values come from independent engine calls.
const compareAll=(id,values)=>{const qs=tutorial(id).steps.flatMap(s=>[].concat(s.ask||[])).filter(a=>a.ans!==undefined);if(qs.length!==values.length)throw Error(id+' numeric map incomplete');values.forEach((v,i)=>R(id+'.numeric.'+i,qs[i],v));};
const AC=BL.accel,G=BL.geom,P=BL.particles;
compareAll('w2accradius',[AC.bendRadius(6,0.5)*100,AC.bendRadius(18,0.5)*100,AC.pcOf(18)/(299.792458*AC.bendRadius(6,0.5))]);
const sw=AC.lengthFor(6,70,2,'sw'),tw=AC.lengthFor(6,40,2,'tw',1.26);
compareAll('w2acclength',[sw*100,tw*100,tw/sw]);
compareAll('w2accafc',[(2998e6-AC.resFreq(2998e6,4))/1e3,100*AC.resp(AC.resFreq(2998e6,4)-2998e6,2998e6,6000)]);
const C=G.get('farmer'),e=C.byId.electrode,w=C.byId.wall;
compareAll('w2geolayers',[C.parts.length,G.visible(C,{},1).filter(Boolean).length,G.visible(C,{},2).filter(Boolean).length,G.volume(C,'cavity',110)]);
compareAll('w2geoxray',[G.mu(e.mat,0.03,e.rho),10*Math.LN2/G.mu(e.mat,0.03,e.rho),Math.LN2/G.mu(e.mat,6,e.rho),Math.LN2/G.mu(w.mat,0.1,w.rho)]);
const segs=G.cast(C,[1.2,-1,0],[0,1,0]);
compareAll('w2geoslice',[10*segs.filter(s=>['cavity','electrode'].includes(s.part)).reduce((a,s)=>a+s.length,0),10*segs.find(s=>s.part==='wall').length,10*segs.reduce((a,s)=>a+s.length,0)]);
const sample=P.compareOwn(P.ownCurve(P.ownSample(5)),150,0.3);
compareAll('w2ptown',[sample.rows.find(r=>r.key==='r80').mine,sample.rows.find(r=>r.key==='fall').mine,sample.rangeDiff,sample.eMatch]);

const scope=['hpdosegen','hpdoseint','hpdosetrans','hpdoselost','machbend','machmlc','machfff'];
for(const id of scope)for(const s of tutorial(id).steps)for(const a of [].concat(s.ask||[]))if(a.ans!==undefined&&!seen.has(a))throw Error('Uncovered numeric ask in '+id);
console.log(checked+' stored-key comparisons, '+failed+' failed. Transport questions of pddmv6/chamberfano require a separate statistical run.');
process.exitCode=failed?1:0;
