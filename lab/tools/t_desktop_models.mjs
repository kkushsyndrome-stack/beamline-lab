// Offline normal-entry geometry, visibility and image proofs for desktop trim.
// Build with node lab/build.mjs first, or pass the HTML build using --page.
// Use --out to isolate the fixture, screenshots and report for a check run.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { launch,findBrowser } from './browser.mjs';
import { lab } from './files.mjs';
if(!findBrowser()){console.log('skip  desktop models: no offline browser available');process.exit(0)}
const outputArg = process.argv.indexOf('--out');
const out = outputArg < 0 ? join(lab,'local','desktop','models') : resolve(process.argv[outputArg + 1]);
mkdirSync(out, { recursive: true });
const arg = process.argv.indexOf('--page');
const page = resolve(arg < 0 ? join(lab, 'Beamline-Lab-desktop.html') : process.argv[arg + 1]);
const fixture = join(out, 'desktop-models.html');
// The installed renderer reads its fittings over beamline://. Feed the same
// file to its normal loader as a data URL for this offline file:// fixture.
const detail=readFileSync(join(lab,'desktop/assets/room-detail.json'));
const batches=JSON.parse(detail).batches;
const loader=readFileSync(join(lab,'desktop/ui/55-room-detail.js'),'utf8')
  .replace("'assets/room-detail.json'","'data:application/json;base64,"+detail.toString('base64')+"'");
const markup=readFileSync(page,'utf8'),start='// ---- app.js\ntry {';
assert(markup.includes(start)&&loader.includes('data:application/json;base64,'));
writeFileSync(fixture,markup.replace(/<html\b/,'<html data-desktop="studio"')
  .replace(start,()=>'window.BL.desktop={};\n'+loader+'\n'+start));
const rows = [], results = []; let checks = 0;
function check(ok, label, evidence) {
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (evidence === undefined ? '' : ' ' + JSON.stringify(evidence)));
  results.push({ pass: !!ok, label, evidence });
  assert.ok(ok, label); checks++;
}
const S = await launch({ width: 1600, height: 1000, dpr: 1,
  graphics: process.argv.includes('--software') ? 'software' : undefined });
try {
  await S.send('Network.enable');
  await S.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await S.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  async function frame() {
    await S.eval('new Promise(r => requestAnimationFrame(() => { __model.v.renderNow(); requestAnimationFrame(r); }))');
  }
  async function enable(id) {
    await S.waitFor(`!!document.getElementById(${JSON.stringify(id)}) && ['on','off','loading','restoring'].includes(__model.v.el.dataset.studio)`, 90000);
    // A newly revealed pane can auto-start between CDP commands. Inspect and
    // click in one task: clicking while loading would select Classic instead.
    const request = await S.eval(`(() => {
      const before = __model.v.el.dataset.studio;
      if (before === 'off') document.getElementById(${JSON.stringify(id)}).click();
      return { before, clicked: before === 'off', after: __model.v.el.dataset.studio };
    })()`);
    check(['on','loading','restoring'].includes(request.after), id + ': Studio request retains active startup', request);
    await S.waitFor('__model.v.el.dataset.renderer === "studio"', 90000); await frame();
    await S.eval(`__model.scene = BLStudioEngine.Engine.Instances.flatMap(e => e.scenes).find(s => s.meshes.some(q => q.name === __model.anchor)); void 0;`);
    check(await S.eval('!!__model.scene'), id + ': live supplemental scene exists');
  }
  async function shot(tag) {
    await S.eval('__model.v.canvas.scrollIntoView({block:"center",behavior:"instant"})'); await frame();
    const clip = await S.eval('(() => {const r=__model.v.canvas.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()');
    const png = await S.screenshot(join(out, tag + '.png'), { clip });
    const pixels = S.pixels(png), bins = new Set();
    for (let i = 0; i < pixels.data.length; i += 4) bins.add((pixels.data[i] >> 4) * 256 + (pixels.data[i + 1] >> 4) * 16 + (pixels.data[i + 2] >> 4));
    check(bins.size > 30, tag + ': real browser image is nonblank', { colours: bins.size, ...clip });
    rows.push({ tag, camera: await S.eval('__model.v.cam'), clip });
  }
  async function geometry(label) {
    const r = await S.eval(`(() => {
      const a=__model; let local=0,world=0,vertices=0;
      for(const [name,n] of Object.entries(a.nodes)) {
        const q=a.scene.getMeshByName(name); if(!q)throw Error('Missing '+name);
        const p=q.getVerticesData('position'),M=q.computeWorldMatrix(true).asArray();
        if(p.length!==n.data.pos.length)throw Error('Vertex count '+name);
        for(let i=0;i<p.length;i++){local=Math.max(local,Math.abs(p[i]-n.data.pos[i]));vertices++;}
        for(let i=0;i<16;i++)world=Math.max(world,Math.abs(M[i]-n.M[i]));
      } return {local,world,coordinates:vertices};
    })()`);
    check(r.local <= 1e-5 && r.world <= .002 && r.coordinates > 1000, label, r);
  }
  await S.open(fixture, 'machines-room'); await S.waitView();
  await S.eval(`window.__model={v:BL.gl.views[0],anchor:'stand'};
    BL.machlab.roomSet({g:25,c:16,t:0,labels:false,bev:false,lasers:false,field:true}); void 0;`);
  await enable('machines-room-studio');
  // Pair named surfaces with the same canonical order used by room construction.
  await S.eval(`__model.nodes=Object.fromEntries(['floor','wallB','wallL','stand','drum','arm','head','band','coll','win','cross','turn','ring','base','column','top','rails'].map((k,i)=>[k,__model.v.nodes.filter(n=>n.mat.studio)[i]])); void 0;`);
  await geometry('treatment: exact canonical vertices and live matrices retained');
  await S.waitFor('BL.desktop.roomDetail.revision===1 && __model.scene.meshes.some(m=>m.name.startsWith("Craft/"))');
  const installed=await S.eval(`__model.scene.meshes.filter(m=>m.name.startsWith("Craft/")).map(m=>[m.name,m.getTotalVertices(),m.getTotalIndices(),m.isPickable]).sort()`);
  const expected=batches.map(b=>[['Craft',b.frame,b.group,b.material].join('/'),b.pos.length/3,b.idx.length,false]).sort();
  check(batches.length===22&&JSON.stringify(installed)===JSON.stringify(expected),'treatment: all 22 desktop groups use the supplied geometry and stay outside picking');
  check(await S.eval('__model.scene.materials.some(m=>m.name==="Craft pearl enamel")'), 'treatment: desktop construction gate enabled');
  await S.eval('__model.v.setCamera({yaw:34,pitch:14,dist:660,target:[0,-9,-25]},false)');
  await shot('treatment-hero');
  await S.eval('BL.machlab.roomSet({g:112,c:33,t:24});void 0'); await frame();
  await geometry('treatment: rotated gantry, collimator and couch match');
  await S.eval('__model.nodes.head.show(false); __model.v.redraw()'); await frame();
  check(await S.eval('(()=>{const q=__model.scene.meshes.filter(q=>q.name.startsWith("Craft/gantry/head/"));return q.length===4&&q.every(q=>!q.isVisible)})()'), 'treatment: hidden head hides all four decorative panels');
  await S.open(fixture, 'ct-thorax');
  await S.waitFor('!!BL.ct.state()?.room3d?.v',90000);
  await S.eval(`BL.ct.showRoom(); window.__model={v:BL.ct.state().room3d.v,anchor:'housing',nodes:{}};
    for(const k of ['housing','liner','trim','plinth','rotorRim','tube','coll','det','top','carriage','column','base'])__model.nodes[k]=BL.ct.state().room3d.N[k]; void 0;`);
  await enable('ct-room-studio'); await geometry('CT: exact canonical vertices and matrices retained');
  check(await S.eval('["housingF","rotor","phantom","fan","plane"].every(k=>!BL.ct.state().room3d.N[k].mat.studio)'), 'CT: all clear shells and teaching overlays retain original renderer');
  await S.eval('__model.v.setCamera({yaw:34,pitch:12,dist:470,target:[0,-13,12]},false)'); await shot('ct-hero');
  for (const angle of [0, 90, 217]) {
    await S.eval(`BL.ct.state().room3d.turn(${angle}); __model.v.redraw()`); await frame();
    await geometry('CT: live tube/detector matrices at ' + angle);
  }
  await S.eval('BL.ct.state().room3d.N.carriage.show(false);__model.v.redraw()'); await frame();
  check(await S.eval('(()=>{const q=__model.scene.meshes.filter(q=>q.name.split("/")[1]==="carriage");return q.length>0&&q.every(q=>!q.isVisible)})()'), 'CT: hidden carriage hides supplemental side inserts');
  await S.open(fixture, 'particles-tracks');
  await S.eval('document.getElementById("pt-tr-run").click()');
  await S.waitFor('BL.gl.views.length>0 && /^Done:/.test(document.getElementById("pt-tr-status").textContent)',120000);
  await S.eval('window.__model={v:BL.gl.views[0],anchor:"Water support"};void 0');
  await enable('pt-tr-studio');
  await S.waitFor('__model.v.nodes.filter(n=>n.mat.timed).every(n=>n.mat.time===1e9)',120000);
  const bounds = await S.eval(`(() => {const q=__model.scene.getMeshByName('Water support');q.computeWorldMatrix(true);const b=q.getBoundingInfo().boundingBox;return {min:b.minimumWorld.asArray(),max:b.maximumWorld.asArray()}})()`);
  check(Math.abs(bounds.max[1]+1.67)<1e-5, 'tracks: support stays below calibrated water plane', bounds);
  await S.eval('__model.v.setCamera({yaw:18,pitch:26,dist:34,target:[-1,0,0]},false)'); await shot('tracks-hero');
  await S.eval('__model.v.setCamera({yaw:90,pitch:0,dist:43,target:[0,.05,0]},false)'); await frame();
  check(await S.eval('(()=>{const q=__model.scene.meshes.filter(q=>q.name.startsWith("Source / "));return q.length>0&&q.every(q=>!q.isVisible)})()'), 'tracks: axial beam view hides source and added fittings');
  check(S.errors().length === 0, 'all desktop scenes emit no browser errors', S.errors());
  // The same build, without the desktop marker, must not instantiate new trim.
  await S.open(page, 'machines-room'); await S.waitView();
  await S.eval('window.__model={v:BL.gl.views[0],anchor:"stand"};void 0'); await enable('machines-room-studio');
  check(await S.eval('!__model.scene.materials.some(m=>/^(Desktop|Craft) /.test(m.name))&&!__model.scene.meshes.some(m=>m.name.startsWith("Craft/")||m.name==="Equipment cart")'), 'web: desktop materials and trim stay absent');
  writeFileSync(join(out, 'report.json'), JSON.stringify({ checks, browser: S.version, offline: true,
    method: 'Ordinary routes in file HTML with HTTP/HTTPS/WS/WSS blocked and browser network emulated offline; exact position arrays and live canonical matrices compared.',
    tolerances: { localVerticesCm: 1e-5, canonicalMatrix: .002, waterSupportCm: 1e-5 }, results, rows }, null, 2));
  console.log('Desktop models: ' + checks + ' checks passed.');
} finally { await S.close(); }
