// Offline browser QA, using the project's calm_shots.mjs Chrome DevTools pattern.
// From lab: node tools/visual_browser.mjs before|after shots|timing [seconds=30] [repeats=3]
// Keep local/visual-v2/baseline.html from the unmodified build. Never use the user's profile.
// Timing options by environment: BL_VIEW=1920x1080 (or 1440x900), BL_NOGL=1 for the Canvas 2D fallback,
// BL_SWIFT=1 (software GL, SwiftShader), BL_THROTTLE=4 (CPU throttling rate), BL_REPLAY=closed (the candidate without opening the replay),
// BL_SCENES=shower,orbits,ere, BL_CSS=text (extra style rules, for finding what costs layout), BL_JS=code (run in the page once the replay is open, for trying a change before making it), BL_MODE=cinematic|scientific|educational (replay presentation, default as stored), BL_TAG=name (suffix of the JSON record).
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { findBrowser } from './browser.mjs';
import { createHash } from 'node:crypto';

const [phase, task, seconds = '30', repeats = '3'] = process.argv.slice(2);
assert(['before','after'].includes(phase) && ['shots','timing'].includes(task));
const out = resolve('local/visual-v2'), before = phase === 'before';
const [viewW, viewH] = (process.env.BL_VIEW || '1920x1080').split('x').map(Number), forceNoGL = process.env.BL_NOGL === '1';
const tag = process.env.BL_TAG ? '-' + process.env.BL_TAG : '';
mkdirSync(out, {recursive:true});
const file = before ? join(out, 'baseline.html') : resolve('Beamline-Lab-desktop.html');
const info = { phase, task, fileHash: createHash('sha256').update(readFileSync(file)).digest('hex'),
  seed:9, started:new Date().toISOString(), runs:[] };
const exe = findBrowser();
assert(exe, 'Chrome or Edge required');
const profile = mkdtempSync(join(tmpdir(), 'bl-visual-'));
const chrome = spawn(exe, ['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking',
  ...(process.env.BL_SWIFT === '1' ? ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] : []),
  '--remote-debugging-port=0','--user-data-dir='+profile, '--hide-scrollbars', 'about:blank'], {stdio:['ignore','ignore','pipe']});
let diagnostics='';
chrome.stderr.on('data', chunk=>{ diagnostics=(diagnostics+chunk).slice(-1500); });
const sleep = ms => new Promise(r => setTimeout(r,ms));
let ws, id = 0;
const pending = new Map(), errors = [];
function send(method, params = {}) {
  return new Promise((resolve,reject) => {
    pending.set(++id, {resolve,reject}); ws.send(JSON.stringify({id, method, params}));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate',{expression, awaitPromise:true, returnByValue:true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const invoke = (fn,...args) => evaluate('('+fn.toString()+')(...'+JSON.stringify(args)+')');
async function waitFor(expression) {
  for (let i=0;i<150;i++) { if (await evaluate(expression)) return; await sleep(100); }
  throw new Error('Page did not become ready: '+expression);
}
function record(row) {
  console.log(JSON.stringify(row));
  info.runs.push(row);
  writeFileSync(join(out,phase+'-'+task+tag+'.json'), JSON.stringify({...info,errors},null,2));
}
async function setup(scene, w, h, noGL=false, reduce=false) {
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduce?'reduce':'no-preference'}]});
  await send('Page.navigate',{url:pathToFileURL(file).href+'?qa='+Date.now()+(noGL?'&nogl':'')+'#bench-'+scene});
  await sleep(350);
  await waitFor('!!(window.BL?.started && BL.bench?.scene?.id === "'+scene+'" && BL.bench.sk.w)');
  const data = await invoke(async scene => {
    await document.fonts.ready;
    const b=BL.bench, B=BL.B;
    b.show.live=false;
    cancelAnimationFrame(b.raf);
    if (scene==='ere') b.load(BL.resolveScene(BL.sceneById('ere'),'b15'));
    b.clearTallies(); b.syncToggles(); B.seed(9);
    const W=b.W;
    let segments=0;
    W.trace=(...s)=>{segments++; b.addSeg(...s);};
    const n = scene==='ere' ? 96 : 24;
    for(let i=0;i<n;i+=2) { B.run(W,b.beams,2); b.drawSegs(); }
    W.trace=null; b.tick(performance.now()+300); b.sk.drawNow(); b.emit('update');
    b.canvas.scrollIntoView({block:'center',behavior:'instant'});
    const digest=async array=> Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',array.buffer)),v=>v.toString(16).padStart(2,'0')).join('');
    return {n:W.nPrim,segments,eIn:W.eIn,edep:await digest(W.edep),doseRGBA:await digest(b.dimg.data),
      loadErrors:BL.loadErrors,docWidth:document.documentElement.scrollWidth};
  },scene);
  assert.deepEqual(data.loadErrors,[]);
  if(!before && process.env.BL_REPLAY!=='closed') {
    await evaluate('document.getElementById("bench-replay").click()');
    await waitFor('!!(document.querySelector("#ve-replay[open]") && document.getElementById("ve-backend")?.textContent)');
    if(process.env.BL_JS) await evaluate(process.env.BL_JS);
    if(process.env.BL_CSS) await evaluate('document.head.appendChild(Object.assign(document.createElement("style"),{textContent:'+JSON.stringify(process.env.BL_CSS)+'}))');
    if(process.env.BL_MODE) await evaluate('document.getElementById("ve-'+process.env.BL_MODE+'").click()');
    await sleep(300);
  }
  return data;
}
// Busy node and browser processes on this machine when a run starts (other sessions share it). Windows only; null elsewhere.
function busyProcesses() {
  if (process.platform !== 'win32') return null;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',
      "Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -match '^(node|chrome|msedge)' -and $_.PercentProcessorTime -gt 5 } | Measure-Object | ForEach-Object Count"],
      {encoding:'utf8', timeout:20000});
    return Number(out.trim());
  } catch { return null; }
}
const metricsOf = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
async function timing(scene, pass) {
  const busy=busyProcesses();
  const throttle=Number(process.env.BL_THROTTLE||1), openReplay=!before && process.env.BL_REPLAY!=='closed';
  const data=await setup(scene,viewW,viewH,forceNoGL);
  await send('Performance.enable');
  if(throttle>1) await send('Emulation.setCPUThrottlingRate',{rate:throttle});
  // One page-side loop, run twice: a warm-up that is not counted, then the measured window. Browser task and script time
  // are read between the two, so they cover the measured window only.
  await invoke(()=>{
    const b=BL.bench, W=b.W, original=b.sk.drawNow;
    const st=window.__vt={intervals:[],draw:[],replayDraw:[],measuring:false,frames:0};
    b.sk.drawNow=function(...args){
      const t=performance.now(), r=original.apply(this,args);
      if(st.measuring) st.draw.push(performance.now()-t);
      return r;
    };
    st.restore=()=>{b.sk.drawNow=original;};
    const renderer=BL.visual?.active;
    if(renderer) renderer.observeDraw=ms=>{if(st.measuring) st.replayDraw.push(ms);};
    st.loop=(duration,measure)=>new Promise(resolve=>{
      let start, last;
      st.measuring=measure;
      function frame(t){
        if(start===undefined){ start=t; last=t; }
        else if(measure){ st.intervals.push(t-last); last=t; }
        if(t-start>=duration){ st.measuring=false; resolve(); return; }
        // Same paired main-thread work for each frame of every build. No workers or adaptive live budgets.
        W.trace=b.addSeg; BL.B.run(W,b.beams,2); W.trace=null;
        b.dirty=true; b.tick(t);
        const play=document.getElementById('ve-play');
        if(play && play.getAttribute('aria-pressed')!=='true') play.click();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  });
  await evaluate('window.__vt.loop(2500,false)');
  const m0=await metricsOf();
  await evaluate('window.__vt.loop('+Number(seconds)*1000+',true)');
  const m1=await metricsOf();
  if(throttle>1) await send('Emulation.setCPUThrottlingRate',{rate:1});
  const result=await invoke(()=>{
    const st=window.__vt; st.restore();
    const stats=values=>{
      if(!values.length) return null;
      const sorted=values.slice().sort((a,b)=>a-b), p=f=>+sorted[Math.ceil(f*sorted.length)-1].toFixed(3);
      return {n:values.length,median:p(.5),p95:p(.95),p99:p(.99)};
    };
    const elapsed=st.intervals.reduce((a,b)=>a+b,0);
    return {fps:+(1000*st.intervals.length/elapsed).toFixed(2),elapsed,frames:st.intervals.length,interval:stats(st.intervals),
      benchDraw:stats(st.draw),replayDraw:stats(st.replayDraw),backend:document.getElementById('ve-backend')?.textContent || 'Canvas 2D',
      longFrames:st.intervals.filter(x=>x>25).length,finalHistories:BL.bench.W.nPrim,probe:typeof window.__probe==='function'?window.__probe():null};
  });
  const d=k=>m1[k]-m0[k], frames=result.frames;
  result.browser={taskMsPerFrame:+(1000*d('TaskDuration')/frames).toFixed(3),scriptMsPerFrame:+(1000*d('ScriptDuration')/frames).toFixed(3),
    layoutMsPerFrame:+(1000*d('LayoutDuration')/frames).toFixed(3),styleMsPerFrame:+(1000*d('RecalcStyleDuration')/frames).toFixed(3)};
  result.drawingFrames=openReplay?(result.replayDraw?.n||0):(result.benchDraw?.n||0);
  record({scene,pass,view:viewW+'x'+viewH,nogl:forceNoGL,swiftshader:process.env.BL_SWIFT==='1',throttle,replay:before?'none':openReplay?'open':'closed',
    mode:process.env.BL_MODE||'default',busyProcessesAtStart:busy,...data,...result});
  if(openReplay) assert(result.replayDraw?.n>0 && result.backend===(forceNoGL?'Canvas 2D':'WebGL 2'),'Replay on the requested back end required, got '+result.backend);
}
async function shot(name) {
  const png=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(join(out,phase+'-'+name+'.png'),Buffer.from(png.data,'base64'));
}
async function verifyMarker() {
  const result=await evaluate(`(()=>{
    const el=id=>document.getElementById('ve-'+id),s=BL.visual.active,b=BL.bench,w=b.W;
    el('full').click();
    const stage=el('stage'),bounds=stage.getBoundingClientRect(),pad=bounds.width<500?25:38;
    const wide=w.nx*w.h,high=w.ny*w.h;
    const scale=Math.min((bounds.width-2*pad)/wide,(bounds.height-2*pad)/high);
    const ox=bounds.left+(bounds.width-wide*scale)/2,oy=bounds.top+(bounds.height-high*scale)/2;
    let error=0;
    const check=i=>{
      el('scrub').value=i;el('scrub').dispatchEvent(new Event('input'));
      const rect=el('marker').getBoundingClientRect(),p=(i-1)*5;
      const dx=rect.left+rect.width/2-ox-s.data[p+3]*scale,dy=rect.top+rect.height/2-oy-s.data[p+4]*scale;
      if(!rect.width || s.index!==i)throw Error('Missing raw endpoint');
      error=Math.max(error,Math.hypot(dx,dy));
    };
    const n=s.data.length/5;
    for(const i of [1,2,Math.ceil(n/2),n-1,n]) check(i);
    const box=el('replay-body');
    return {index:s.index,history:s.current.id,backend:el('backend').textContent,
      errorPx:error,overflow:box.scrollWidth-box.clientWidth,mode:s.options.mode,quality:s.options.quality,
      sameSamples:s.data===s.current.samples,fieldVersion:BL.visualField?.version||null};
  })()`);
  assert(result.errorPx<=1 && result.sameSamples && result.overflow<=1, JSON.stringify(result));
  return result;
}
async function controls() {
  await setup('shower',1440,960);
  const initial=await evaluate('BL.visual.active.index');
  await evaluate("document.getElementById('ve-stage').focus()");
  for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});
  assert.equal(await evaluate('BL.visual.active.index'),initial-1);
  const checks=await evaluate(`(async()=>{
    const el=id=>document.getElementById('ve-'+id),s=BL.visual.active,w=BL.bench.W;
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const size=el('lines').width;
    el('scientific').click();el('quality').value='Ultra';el('quality').dispatchEvent(new Event('change'));
    const scale=el('lines').width/size;
    el('cinematic').click();
    const independent=s.options.quality==='Ultra' && s.options.mode==='Cinematic';
    el('q0').click();const electron=s.data.every((v,i)=>i%5!==0||v===-1);
    el('all').click();el('play').click();await wait(400);el('play').click();
    const paused=s.index;await wait(160);
    return {independent,electron,scale,paused,still:s.index===paused,n:w.nPrim};
  })()`);
  assert(checks.independent && checks.electron && checks.scale>1 && checks.paused>1 && checks.still && checks.n===24,JSON.stringify(checks));
  await shot('cinematic');
  const loss=await evaluate(`(async()=>{
    const gl=document.getElementById('ve-lines').getContext('webgl2'),ext=gl.getExtension('WEBGL_lose_context');
    if(!ext)return 'unavailable';
    const backend=()=>document.getElementById('ve-backend').textContent;
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    ext.loseContext(); await wait(250); const fallback=backend(); ext.restoreContext();
    for(let i=0;i<50&&backend()!=='WebGL 2';i++) await wait(50);
    return fallback+' to '+backend();
  })()`);
  assert.equal(loss,'Canvas 2D to WebGL 2');
  await evaluate("document.getElementById('ve-return').click()");
  assert(await evaluate('!BL.visual.active && !document.getElementById("ve-replay")'));
  await setup('orbits',375,812,true,true);
  const fallback=await verifyMarker();
  assert.equal(fallback.backend,'Canvas 2D');
  assert.equal(await evaluate("document.getElementById('ve-play').getAttribute('aria-disabled')"),'true');
  await shot('reduced-fallback');
  record({test:'controls',keyboard:true,loss,...checks,fallback});
}
async function screenshots() {
  const reference=before?null:JSON.parse(readFileSync(join(out,'before-shots.json'),'utf8'));
  for(const scene of ['shower','orbits','ere']) for(const [w,h] of [[1440,960],[375,812]]) {
    const data=await setup(scene,w,h);
    await shot(scene+'-'+w);
    if(reference) {
      const expected=reference.runs.find(r=>r.scene===scene && r.w===w);
      for(const k of ['n','segments','eIn','edep','doseRGBA']) assert.equal(data[k],expected[k],scene+' '+k);
    }
    record({scene,w,h,...data,validation:before?null:await verifyMarker()});
  }
  if(!before) await controls();
}

try {
  const portFile=join(profile,'DevToolsActivePort');
  for(let i=0;i<100&&!existsSync(portFile);i++) await sleep(150);
  const port=readFileSync(portFile,'utf8').split(/\s/)[0];
  await sleep(500);
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  ws.onclose=event=>{ for(const p of pending.values()) p.reject(new Error('Test Chrome disconnected '+event.code+' '+diagnostics)); pending.clear(); };
  ws.onmessage=e=>{
    const msg=JSON.parse(e.data);
    if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    const p=pending.get(msg.id);
    if(p) { pending.delete(msg.id); if(msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result); }
  };
  await send('Runtime.enable'); await send('Page.enable');
  info.browser=(await send('Browser.getVersion')).product;
  info.gpu=await evaluate("(()=>{const g=document.createElement('canvas').getContext('webgl2');const x=g?.getExtension('WEBGL_debug_renderer_info');return x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):'Unavailable';})()");
  console.log(info.browser,info.gpu);
  if(task==='timing') {
    for(const scene of (process.env.BL_SCENES||'shower,orbits,ere').split(',')) for(let pass=1;pass<=Number(repeats);pass++) await timing(scene,pass);
  } else await screenshots();
  assert.deepEqual(errors,[]);
} finally {
  if(ws?.readyState===1) { ws.send(JSON.stringify({id:++id,method:'Browser.close'})); ws.close(); }
  for(let i=0;i<30&&chrome.exitCode===null;i++) await sleep(100);
  if(chrome.exitCode===null) chrome.kill();
  try { rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200}); } catch { console.warn('Chrome profile still locked',profile); }
}
