// Offline normal-entry track regression. Build separately with BL_OUT, then:
// node tools/t_studio_tracks.mjs --page local/studio/track-tests/preview.html --software
// No simulation or fixture replaces the UI run; only its random seed is fixed.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), arg = process.argv.indexOf('--page');
const page = resolve(arg >= 0 ? process.argv[arg + 1] : process.env.BL_STUDIO_PAGE || join(here, '..', 'beamline-lab.html'));
let n = 0, failed = 0, S;
const check = (ok, label, evidence) => {
  n++; if (!ok) failed++;
  console.log((ok ? 'ok    ' : 'FAIL  ') + label + (evidence === undefined ? '' : '  ' + JSON.stringify(evidence)));
};
const B = await import('./browser.mjs');
if (!B.findBrowser()) { console.log('skip  Studio tracks: no Edge or Chrome found (set BL_BROWSER)'); process.exit(0); }
if (!existsSync(page)) { console.log('skip  Studio tracks: no built page at ' + page); process.exit(0); }

async function offline() {
  await S.send('Network.enable');
  await S.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await S.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
}
async function installProbe() {
  await S.eval(`(() => {
    const original = BL.particles.trackJob;
    window.__tracksTest = { jobs: [], seeds: {p:31,e:41,g:59} };
    BL.particles.trackJob = spec => {
      const job = original({...spec,seed:__tracksTest.seeds[spec.kind]});
      __tracksTest.jobs.push(job); __tracksTest.job = job; return job;
    };
    __tracksTest.click = id => {
      const b = document.getElementById(id);
      if (!b) throw Error('Missing control '+id);
      const visible = e => !!e && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
      if (visible(b) && !b.hasAttribute('data-folded')) { b.click(); return; }
      const more = [...document.querySelectorAll('button[aria-haspopup="menu"]')].find(x => visible(x) && /more tools/i.test(x.getAttribute('aria-label') || x.textContent));
      if (!more) throw Error('Hidden control '+id+' has no More tools menu'); more.click();
      const item = document.getElementById(id+'-folded');
      if (!item) throw Error('Missing folded control '+id); item.click();
    };
  })()`);
}
const frame = () => S.eval('new Promise(r => requestAnimationFrame(() => { __tracksTest.v.renderNow(); requestAnimationFrame(r); }))');
// The animation clock advances by at most 0.1 s per frame. Software rendering
// can take much longer than 6.4 wall seconds to draw the 64+ required frames.
const replayDone = () => S.waitFor(`(() => {
  const nodes = __tracksTest.v.nodes.filter(x => x.mat.timed);
  return nodes.length > 0 && nodes.every(x => x.mat.time === 1e9 && x.mat.decay === null);
})()`, 120000);
async function toggle(renderer) {
  await S.eval('__tracksTest.click("pt-tr-studio")');
  await S.waitFor('document.getElementById("pt-tr-view").dataset.renderer === ' + JSON.stringify(renderer), 90000);
  await S.waitFor('document.getElementById("pt-tr-studio").getAttribute("aria-pressed") === ' + JSON.stringify(String(renderer === 'studio')));
  await frame();
}
async function support(label, L, Wd) {
  await frame();
  const r = await S.eval(`(() => {
    const scene = BLStudioEngine.Engine.LastCreatedScene, mesh = scene.getMeshByName('Water support');
    if (!mesh) throw Error('Missing Water support');
    mesh.computeWorldMatrix(true); const b = mesh.getBoundingInfo().boundingBox;
    return {min:b.minimumWorld.asArray(), max:b.maximumWorld.asArray()};
  })()`);
  const error = Math.max(Math.abs(r.min[0] + L / 2), Math.abs(r.max[0] - L / 2), Math.abs(r.min[2] + Wd / 2), Math.abs(r.max[2] - Wd / 2), Math.abs(r.max[1] + 1.67));
  check(error <= 0.00001, label, { L, Wd, bounds:r, maxErrorCm:error });
}
async function camera(label) {
  const r = await S.eval(`(() => {
    const v=__tracksTest.v,c=v.matrices(),b=BLStudioEngine.Engine.LastCreatedScene.activeCamera;
    const diff=(a,b)=>Math.max(...Array.from(a,(x,i)=>Math.abs(x-b[i])));
    return {view:diff(c.view,b.getViewMatrix(true).asArray()),projection:diff(c.proj,b.getProjectionMatrix(true).asArray()),eye:diff(c.eye,b.position.asArray())};
  })()`);
  check(r.view<=0.002 && r.projection<=0.00002 && r.eye<=0.0001,label,r);
}
async function preserved(label) {
  const r = await S.eval(`(() => {
    const t=__tracksTest, a=t.saved, b=t.snapshot();
    let numericValues=0,maxError=0,mismatches=0;
    const compare=(x,y)=>{
      if(typeof x==='number' && typeof y==='number'){ numericValues++; if(!Object.is(x,y)){ mismatches++; maxError=Math.max(maxError,Math.abs(x-y)); } }
      else if(x && typeof x==='object' && y && typeof y==='object') { const k=Object.keys(x); if(k.join('|')!==Object.keys(y).join('|')) mismatches++; for(const z of k) compare(x[z],y[z]); }
      else if(x!==y) mismatches++;
    }; compare(a,b);
    return {numericValues,maxError,mismatches,sameNodes:t.nodes.length===t.v.nodes.length && t.nodes.every((x,i)=>x===t.v.nodes[i])};
  })()`);
  check(r.mismatches === 0 && r.maxError === 0 && r.sameNodes, label, r);
}

try {
  S = await B.launch({ width:1280, height:1000, dpr:1, raf:'auto', graphics:process.argv.includes('--software') ? 'software' : undefined });
  await offline(); await S.open(page, 'particles-tracks'); await S.waitView();
  check(S.url.startsWith('file:'), 'normal tracks route opens an offline HTML file', S.url);
  if (!(await S.eval('!!document.getElementById("pt-tr-studio")'))) throw Error('Selected build has no Studio tracks control; rebuild integrated sources.');
  await S.waitFor('["off","on"].includes(document.getElementById("pt-tr-view").dataset.studio)', 90000);
  const defaults = await S.eval('({software:BL.studio.software(BL.gl.views[0].gl),phase:document.getElementById("pt-tr-view").dataset.studio})');
  check(defaults.phase === (defaults.software ? 'off' : 'on'), 'initial Studio preference follows actual renderer capability', defaults);
  await installProbe();
  await S.eval(`(() => {
    const t=__tracksTest; t.v=BL.gl.views[0];
    t.snapshot=()=>({
      segs:Array.from(t.job.segs()),stats:t.job.stats(),edep:Array.from(t.job.W.edep),
      tiles:document.getElementById('pt-tr-tiles').textContent,
      nodes:t.v.nodes.map(x=>({kind:x.kind,id:x.mat.pick?.id,M:Array.from(x.M),isData:x.isData,
        arrays:Object.fromEntries(Object.entries(x.data).filter(([k,v])=>ArrayBuffer.isView(v)).map(([k,v])=>[k,Array.from(v)])),
        texture:x.mat.texture ? Array.from(x.mat.texture.getContext('2d').getImageData(0,0,x.mat.texture.width,x.mat.texture.height).data) : null}))
    });
  })()`);
  if (defaults.phase === 'on') await toggle('classic');

  for (const [kind,E] of [['p',150],['e',12],['g',6]]) {
    await S.eval(`(() => { document.getElementById('pt-tr-kind-${kind}').click(); const e=document.getElementById('pt-tr-E'); e.value=${E}; e.dispatchEvent(new Event('change',{bubbles:true})); const n=document.getElementById('pt-tr-n'); n.value='10'; n.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await S.eval('__tracksTest.click("pt-tr-run")');
    await S.waitFor('__tracksTest.job?.done && /^Done:/.test(document.getElementById("pt-tr-status").textContent)', 90000);
    await replayDone();
    const evidence = await S.eval(`(() => {
      const t=__tracksTest,j=t.job,s=j.segs(),at={},ids={2:'tracks-p','-1':'tracks-e',1:'tracks-pos',0:'tracks-g'};
      let lineError=0,coordinates=0;
      for(let k=0;k<s.length;k+=6){ const q=s[k],node=t.v.nodes.find(x=>x.mat.pick?.id===ids[q]); if(!node) throw Error('Missing track node '+q); const i=at[q]||0; at[q]=i+1;
        const expected=[s[k+1]-j.L/2,.06,s[k+2]-j.Wd/2,s[k+3]-j.L/2,.06,s[k+4]-j.Wd/2];
        expected.forEach((v,n)=>{lineError=Math.max(lineError,Math.abs(node.data.buf[15*i+n]-Math.fround(v)));coordinates++;}); }
      const node=t.v.nodes.find(x=>x.mat.pick?.id==='relief'); if(!node || node.isData!==1) throw Error('Missing data relief');
      const sm=new Float32Array(j.nx*j.ny); let mx=0;
      for(let y=0;y<j.ny;y++)for(let x=0;x<j.nx;x++){ let sum=0,n=0; for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const a=x+dx,b=y+dy;if(a>=0&&b>=0&&a<j.nx&&b<j.ny){sum+=j.W.edep[b*j.nx+a];n++;}} const value=sum/n;sm[y*j.nx+x]=value;mx=Math.max(mx,value); }
      let reliefError=0; const H=Math.min(7,.45*j.Wd);
      for(let y=0;y<j.ny;y++)for(let x=0;x<j.nx;x++){const i=y*j.nx+x,expected=[(x+.5)*j.h-j.L/2,H*sm[i]/mx+.1,(y+.5)*j.h-j.Wd/2];expected.forEach((v,k)=>{reliefError=Math.max(reliefError,Math.abs(node.data.pos[3*i+k]-Math.fround(v)));});}
      t.nodes=t.v.nodes.slice(); t.saved=t.snapshot();
      return {kind:j.o.kind,E:j.o.E,seed:j.o.seed,nTrack:j.o.nTrack,nDose:j.o.nDose,segments:s.length/6,coordinates,lineError,reliefVertices:j.nx*j.ny,reliefError,stats:j.stats(),L:j.L,Wd:j.Wd};
    })()`);
    check(evidence.segments > 0 && evidence.lineError === 0 && evidence.reliefError === 0, kind + ': canonical tracks and smoothed relief reproduce the teaching job exactly', evidence);
    await toggle('studio'); await support(kind + ': Studio support fits the current teaching footprint', evidence.L, evidence.Wd);
    await preserved(kind + ': enabling Studio preserves coordinates, stats, nodes, deposited energy and relief texels');

    const before = await S.eval('__tracksTest.v.cam.yaw');
    const p = await S.eval('(() => { const c=__tracksTest.v.canvas;c.scrollIntoView({block:"center"});const r=c.getBoundingClientRect();return {x:r.x+r.width*.5,y:r.y+r.height*.5}; })()');
    await S.send('Input.dispatchMouseEvent', { type:'mousePressed', x:p.x, y:p.y, button:'left', clickCount:1 });
    await S.send('Input.dispatchMouseEvent', { type:'mouseMoved', x:p.x+48, y:p.y+16, button:'left', buttons:1 });
    await S.send('Input.dispatchMouseEvent', { type:'mouseReleased', x:p.x+48, y:p.y+16, button:'left', clickCount:1 });
    await S.waitFor('__tracksTest.v.moving === false'); await frame();
    check(await S.eval('__tracksTest.v.cam.yaw') !== before, kind + ': real pointer drag turns the shared camera');
    await camera(kind + ': Studio camera agrees numerically after the pointer drag');
    await preserved(kind + ': camera interaction preserves teaching data and canonical nodes');
    await S.eval(`(() => {
      const t = __tracksTest;
      t.progress = new Set();
      t.observe = () => {
        const nodes = t.v.nodes.filter(x => x.mat.timed), time = nodes[0]?.mat.time;
        if (t.v.el.dataset.renderer === 'studio' && time > 0 && time < 6.4 &&
            nodes.every(x => x.mat.time === time && x.mat.decay != null)) t.progress.add(time);
      };
      t.v.afterDraw.push(t.observe);
      t.click('pt-tr-replay');
    })()`);
    await replayDone();
    const replay = await S.eval(`(() => {
      const t = __tracksTest;
      t.v.afterDraw.splice(t.v.afterDraw.indexOf(t.observe), 1);
      return { frames: t.progress.size, last: Math.max(...t.progress) };
    })()`);
    check(replay.frames >= 2 && replay.last > 6, kind + ': all Studio tracks visibly advance together through replay', replay);
    await preserved(kind + ': Replay completes without rebuilding or altering teaching data');
    await toggle('classic'); await preserved(kind + ': returning to Classic preserves teaching data');
    // Change actual energy input with Studio active, before any new run.
    await toggle('studio');
    await S.eval(`(() => { const e=document.getElementById('pt-tr-E');e.value=${kind === 'p' ? 80 : kind === 'e' ? 18 : 10};e.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    const dims = await S.eval(`({L:${kind === 'p' ? "Math.ceil(BL.particles.rangeOf(80,'water')*1.15+2)" : kind === 'e' ? 'Math.ceil(18*.6+3)' : '30'},Wd:${kind === 'g' ? 16 : 12}})`);
    await support(kind + ': energy input rebuilds the Studio footprint before Run', dims.L, dims.Wd);
    check(await S.eval('__tracksTest.v.nodes.every(x=>!x.mat.timed && x.mat.pick?.id!=="relief")'), kind + ': changing energy clears the previous tracks and relief');
    const next = kind === 'p' ? 'e' : kind === 'e' ? 'g' : 'p';
    await S.eval('document.getElementById("pt-tr-kind-' + next + '").click()');
    const nextDims = await S.eval(`({L:${next === 'p' ? "Math.ceil(BL.particles.rangeOf(80,'water')*1.15+2)" : next === 'e' ? 'Math.ceil(12*.6+3)' : '30'},Wd:${next === 'g' ? 16 : 12}})`);
    await support(kind + ' -> ' + next + ': particle input rebuilds the active Studio footprint', nextDims.L, nextDims.Wd);
    await toggle('classic');
  }
  await toggle('studio');
  await S.eval('__tracksTest.scene=BLStudioEngine.Engine.LastCreatedScene;__tracksTest.engine=__tracksTest.scene.getEngine();location.hash="about"');
  await S.waitFor('__tracksTest.v.dead && !document.getElementById("pt-tr-view")');
  check(await S.eval('!BL.gl.views.includes(__tracksTest.v) && !__tracksTest.v.canvas.isConnected && __tracksTest.v.anims.size===0 && __tracksTest.scene.isDisposed && !BLStudioEngine.Engine.Instances.includes(__tracksTest.engine)'), 'leaving tracks disposes its view, animations, Studio scene and engine');
  check(S.errors().length === 0, 'normal offline tracks interactions emit no browser errors', S.errors());

  await S.close(); S = await B.launch({ width:1280, height:1000, dpr:1, graphics:'off' });
  await offline(); await S.open(page,'particles-tracks');
  await S.waitFor('!!document.getElementById("pt-tr-2d") && !!document.getElementById("pt-tr-nogl")');
  check(await S.eval('BL.gl.views.length===0 && !document.getElementById("pt-tr-studio")'), 'graphics-off route exposes the explanatory 2D fallback');
  await installProbe(); await S.eval('__tracksTest.click("pt-tr-run")');
  await S.waitFor('__tracksTest.job?.done && /^Done:/.test(document.getElementById("pt-tr-status").textContent)', 90000);
  check(await S.eval('__tracksTest.job.segs().length>0 && document.getElementById("pt-tr-t-stop").textContent.length>0'), '2D fallback runs the real teaching job and updates its results');
  check(S.errors().length === 0, '2D tracks fallback emits no browser errors', S.errors());
} catch (e) { check(false,'integrated Studio tracks regression completes',e.stack || e.message); }
finally { if (S) await S.close(); }
console.log('Studio tracks checks: '+(n-failed)+' of '+n+' passed');
process.exitCode=failed ? 1 : 0;
