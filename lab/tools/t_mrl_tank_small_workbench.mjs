import { boot } from './dom.mjs';
const app=boot({mods:['mods/a_beams.js','mods/mrl.js','mods/tank.js','mods/small.js']});
const {BL}=app;let bad=0;
const check=(label,ok,detail='')=>{console.log(`${ok?'PASS':'FAIL'} ${label} ${detail}`);if(!ok)bad++;};
const M=BL.mrl;
// a run button is held with aria-disabled while its run goes on (wb.busy): it stays in the Tab order and is never disabled
const held=id=>{const b=BL.$(id);return b.getAttribute('aria-disabled')==='true'&&!b.disabled;},free=id=>{const b=BL.$(id);return b.getAttribute('aria-disabled')!=='true'&&!b.disabled;};
for(const key of ['vacuum','water','air']){
 const a=M.spiral(1,1.5,key),b=M.spiral(1,-1.5,key),z=M.spiral(1,0,key);let err=0;
 a.pts.forEach((p,i)=>{err=Math.max(err,Math.abs(p[0]-b.pts[i][0]),Math.abs(p[1]+b.pts[i][1]));});
 check(`signed analytic orbit mirrors in ${key}`,err<1e-12,`max error ${err}`);
 check(`zero field straight in ${key}`,z.pts.every(p=>Number.isFinite(p[0])&&p[1]===0)&&z.loops===0);
}
check('radius independent of sign',M.gyroradiusMm(1,1.5)===M.gyroradiusMm(1,-1.5),`${M.gyroradiusMm(1,1.5)} mm`);
for(const field of [0,1.5,-1.5]){
 const scene=M.ereScene({B:field,gap:5}),w=M.worldFromScene(scene).W;
 check(`ERE field ${field} T reaches world`,Array.from(w.bz).every(v=>Math.abs(v-field)<1e-6));
 const W=M.runScene(scene,1000,49),a=M.analyseERE(W);
 check(`transport at ${field} T finite`,W.nPrim===1000&&Number.isFinite(a.exit.d),`exit ${a.exit.d}`);
}
for(const field of [1.5,-1.5]) {
 const W=BL.B.createWorld(100,100,0.01),trace=[];W.mat.fill(BL.ID.vacuum);W.bz.fill(field);
 W.trace=(q,x,y,xn,yn)=>{if(trace.length<1)trace.push([x,y,xn,yn]);};BL.B.seed(17);BL.B.run(W,[{q:-1,E:1,x:0.015,y:0.505,angle:0}],1);
 const dy=trace[0][3]-trace[0][1],analytic=M.spiral(1,field,'vacuum').pts[1][1];
 check(`signed gyration agrees with engine ${field} T`,dy*analytic>0,`first engine dy ${dy}`);
}
app.visit('mrl-gyro');app.click('#mrl-B-0');app.pump(3);check('zero orbit text has no Infinity',!app.text('#mrl').includes('Infinity')&&BL.$('mrl-orbit-state')&&/zero field/.test(app.text('#mrl-orbit-state'))&&!app.text('#mrl-orbit-state').includes('Infinity')); app.click('#mrl-B--1_5');app.pump(3);check('zero and reversed orbit routes redraw',app.errors.length===0);
app.visit('mrl-profile');app.click('#mrl-prof-b--1_5');app.pump(3);check('profile field invalidates results',app.text('#mrl-prof-out').includes('Settings changed'));
M.nOverride=2000;
app.click('#mrl-ker-run');const kernelStatus=app.text('#mrl-ker-status');app.click('#mrl-prof-b-1_5');
check('profile settings preserve independent kernel acquisition',held('mrl-ker-run')&&app.text('#mrl-ker-status')===kernelStatus);
await app.until(()=>app.text('#mrl-ker-status').includes('histories per run'),10000);
check('preserved kernel completes and reenables run',free('mrl-ker-run')&&app.text('#mrl-ker-status').includes('histories per run'));
app.click('#mrl-prof-run');app.click('#mrl-ker-run');
check('replacing acquisition resets previous owner',free('mrl-prof-run')&&held('mrl-ker-run')&&app.text('#mrl-prof-status')==='Stopped.');
app.click('#mrl-ker-stop');
app.visit('tank-prof6');app.click('#tank-run');await app.until(()=>BL.tank.state.done,20000);/* the preset no longer scans by itself: press Run scan */
const T=BL.tank.state,old=T.last,logs=T.log.length;
app.input('#tank-sample','4');check('sample inspect links position and uncertainty limit',app.text('#tank-probe').includes('Reading 4:')&&app.text('#tank-probe').includes('uncertainty'));
app.input('#tank-depth','12');check('tank invalidates current scan and preserves log',T.stale&&!T.done&&!T.running&&T.last===old&&T.log.length===logs&&app.text('#tank-notes').includes('Earlier scan'));
app.click('#tank-run');app.input('#tank-depth','13');app.pump(4);check('control change cancels in-flight scan',!T.running&&!T.done&&T.last===old);
app.visit('small-averaging');app.input('#small-probe','0.2');const probe=app.text('#small-tile-reading');check('small probe updates detector reading',BL.small.state.probe===0.2&&probe.includes('0.200 cm'),probe);
app.click('#small-plane-inline');check('small scan plane updates',BL.small.state.plane==='inline');
app.visit('small-centring');app.click('#small-scanx');check('centring updates stage reading',app.text('#small-tile-reading').includes('Position'));
check('no runtime errors',app.errors.length===0,JSON.stringify(app.errors));process.exit(bad?1:0);
