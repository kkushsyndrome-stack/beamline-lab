// Integrated offline CT scanner-room regression. Build with BL_OUT first.
// node tools/t_ct_studio.mjs --page local/studio/ct/build/beamline-lab.html
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, findBrowser } from './browser.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const arg = process.argv.indexOf('--page');
const page = resolve(arg < 0 ? process.env.BL_STUDIO_PAGE || join(here, '..', 'beamline-lab.html') : process.argv[arg + 1]);
const out = resolve(here, '..', 'local', 'studio', 'ct');
mkdirSync(out, { recursive: true });
if (!findBrowser() || !existsSync(page)) { console.log('SKIP CT Studio: browser or selected build unavailable.'); process.exit(0); }
let S, count = 0;
function check(value, label, evidence) {
  console.log((value ? 'PASS ' : 'FAIL ') + label + (evidence === undefined ? '' : ' ' + JSON.stringify(evidence)));
  if (!value) throw Error(label); count++;
}
try {
  S = await launch({ width: 1440, height: 1000, dpr: 1, graphics: process.argv.includes('--software') ? 'software' : undefined });
  await S.send('Network.enable');
  await S.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await S.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await S.open(page, 'ct-thorax');
  await S.waitFor('BL.ct.state()?.room3d && !BL.ct.state().job && BL.ct.state().img', 120000);
  await S.eval(`window.__ct = BL.ct.state().room3d;
    window.__ctOriginal = BL.studio.scanner;
    BL.studio.scanner = function(...args) { window.__ctScene = args[1]; window.__ctModel = __ctOriginal.apply(this, args); return __ctModel; };
    document.getElementById('ct-pane-switch-3').click();
    document.getElementById('ct-room-view').scrollIntoView({block:'center'});`);
  await S.waitView(1);
  const settle = async () => {
    await S.eval('new Promise(r => requestAnimationFrame(() => { __ct.v.renderNow(); requestAnimationFrame(r); }))');
    await S.waitFor('!__ct.v.moving', 20000);
  };
  const shot = async name => {
    await settle();
    const clip = await S.eval('(() => { const r=__ct.v.canvas.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; })()');
    const png = await S.screenshot(join(out, name + '.png'), { clip });
    const pixels = S.pixels(png), bins = new Set();
    for (let i = 0; i < pixels.data.length; i += 4) bins.add((pixels.data[i] >> 4) * 256 + (pixels.data[i + 1] >> 4) * 16 + (pixels.data[i + 2] >> 4));
    check(bins.size > 25, name + ' is visibly nonblank', { colours: bins.size, width: pixels.width, height: pixels.height });
  };
  const toggle = async mode => {
    // An automatic first load can still be compiling on a hardware GPU.
    await S.waitFor("['on','off'].includes(__ct.v.el.dataset.studio)", 40000);
    if ((await S.eval('__ct.v.el.dataset.renderer')) !== mode) await S.eval("document.getElementById('ct-room-studio').click()");
    await S.waitFor('__ct.v.el.dataset.renderer === ' + JSON.stringify(mode), 90000);
    await settle();
  };
  check(await S.eval("document.getElementById('ct-room-studio')?.tagName === 'BUTTON'"), 'CT room has real Studio toolbar button');
  // Capture state after acquisition completes, before changing any display.
  await toggle('classic');
  await S.eval(`window.__ctBefore = {nodes:__ct.v.nodes.slice(), image:BL.ct.state().img,
    state:JSON.stringify(BL.ct.state().st), angle:__ct.angle, cam:JSON.stringify(__ct.v.cam)};`);
  await shot('classic-home');
  await toggle('studio');
  check(await S.eval('__ctBefore.image === BL.ct.state().img && __ctBefore.state === JSON.stringify(BL.ct.state().st) && __ctBefore.angle === __ct.angle && __ctBefore.cam === JSON.stringify(__ct.v.cam) && __ctBefore.nodes.every((n,i)=>n===__ct.v.nodes[i])'), 'Studio preserves image, scan state, source angle, camera and canonical nodes');
  check(await S.eval("['housingF','rotor','phantom','fan','plane'].every(k=>!__ct.N[k].mat.studio)"), 'clear housing, rotor and diagnostic teaching surfaces stay in original renderer');
  const poseCheck = `(() => { let worst=0; for(const k of ['tube','coll','det','top','column','floor','wallB','wallL']) { const q=__ctScene.getMeshByName(k), n=__ct.N[k]; q.computeWorldMatrix(true); const a=q.getWorldMatrix().asArray(); for(let i=0;i<16;i++)worst=Math.max(worst,Math.abs(a[i]-n.M[i])); if(q.getTotalVertices()!==n.data.pos.length/3) return {ok:false,key:k}; } return {ok:worst<1e-5,worst}; })()`;
  await shot('studio-home');
  // A second row of floating controls hides the detector and couch labels.
  // Check the real buttons, including their named, visible touch targets.
  for (const width of [320, 390]) {
    await S.send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false });
    await S.eval('BL.ct.showRoom()');
    await S.waitFor('innerWidth === ' + width + ' && __ct.v.w > 0 && __ct.v.w < innerWidth');
    await settle();
    const toolbar = await S.eval(`(() => {
      const bar = document.querySelector('#ct-room-stage .ct-gl-tools');
      const buttons = ['zoom-in','zoom-out','views','save','studio'].map(id => document.getElementById('ct-room-' + id));
      const bounds = bar.parentElement.getBoundingClientRect();
      const rects = buttons.map(b => b.getBoundingClientRect());
      return {
        rows: new Set(rects.map(r => Math.round(r.top))).size,
        minTarget: Math.min(...rects.map(r => Math.min(r.width, r.height))),
        fits: rects.every(r => r.left >= bounds.left && r.right <= bounds.right && r.bottom <= bounds.bottom),
        labels: buttons.slice(2).map(b => b.innerText.trim()).join(' ')
      };
    })()`);
    check(toolbar.rows === 1 && toolbar.minTarget >= 36 && toolbar.fits && toolbar.labels === 'View Save Studio',
      'scanner tools fit one row with visible labels at ' + width + ' px', toolbar);
  }
  await S.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await S.waitFor('innerWidth === 1440 && __ct.v.w > 390');
  await settle();
  for (const angle of [0, 90, 217, 359]) {
    await S.eval(`__ct.turn(${angle}); __ct.v.redraw()`); await settle();
    const pose = await S.eval(poseCheck); check(pose.ok, 'live source and detector pose matches at ' + angle + ' degrees', pose);
  }
  await S.eval('__ct.v.canvas.focus()');
  const yaw = await S.eval('__ct.v.cam.yaw');
  await S.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await S.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  check(Math.abs((await S.eval('__ct.v.cam.yaw')) - yaw) > 1, 'native keyboard input turns scanner camera');
  // Exercise real canonical rebuilds when the phantom and scan field change.
  await S.eval("BL.ct.state().st.phantom='pelvis'; BL.ct.state().st.sfov=45; __ct.update();");
  await settle();
  const rebuild = await S.eval(poseCheck); check(rebuild.ok, 'live couch and detector geometry replacements match canonical nodes', rebuild);
  await S.eval("__ct.N.tube.show(false); __ct.v.redraw()"); await settle();
  check(await S.eval("!__ctScene.getMeshByName('tube').isVisible && __ctScene.meshes.filter(q=>q.name.startsWith('tube/')).every(q=>!q.isVisible)"), 'hidden tube hides supplemental trim');
  await S.eval("__ct.N.tube.show(true); __ct.v.redraw()");
  for (const [name, camera] of [['front', {yaw:0,pitch:0,dist:392}], ['side', {yaw:90,pitch:12,dist:392}], ['top', {yaw:0,pitch:89,dist:392}], ['bore', {target:[0,0,0],yaw:4,pitch:5,dist:150}], ['back-cutaway', {yaw:180,pitch:12,dist:470}]]) {
    if (name === 'back-cutaway') await S.eval('__ct.v.setCamera(' + JSON.stringify(camera) + ',false)');
    else {
      await S.eval(`document.getElementById('ct-room-views').click(); document.querySelector('#ct-room-views-menu [data-preset="${name}"]').click()`);
      await settle();
      check(await S.eval('__ct.v.activePreset() === ' + JSON.stringify(name)), 'View menu activates scanner ' + name + ' preset');
    }
    await shot('studio-' + name);
  }
  await S.eval('__ct.N.det.set({data:true}); __ct.v.redraw()'); await settle();
  check(await S.eval("!__ctScene.getMeshByName('det').isVisible && !__ct.N.det.mat.studio"), 'a diagnostic data surface returns to the original renderer');
  await S.eval('__ct.N.tube.set({alpha:.4}); __ct.v.redraw()'); await settle();
  check(await S.eval("!__ctScene.getMeshByName('tube').isVisible && !__ct.N.tube.mat.studio && __ctScene.meshes.filter(q=>q.name.startsWith('tube/')).every(q=>!q.isVisible)"), 'varying-alpha hardware and trim stay in the original renderer');
  await S.eval("__ct.N.tube.set({alpha:1,layer:'inset'}); __ct.v.redraw()"); await settle();
  check(await S.eval("!__ctScene.getMeshByName('tube').isVisible && __ctScene.meshes.filter(q=>q.name.startsWith('tube/')).every(q=>!q.isVisible)"), 'hardware outside the main layer leaves no supplemental duplicate');
  await S.eval("__ct.N.tube.set({layer:'both'})");
  await S.eval('__ct.N.det.set({data:false}); __ct.N.coll.remove(); __ct.v.redraw()'); await settle();
  check(await S.eval("!__ctScene.getMeshByName('coll').isVisible"), 'removed canonical hardware leaves no Studio duplicate');
  await S.eval("__ct.v.studio.fail(new Error('test fallback'))");
  await S.waitFor('__ct.v.el.dataset.renderer === "classic"');
  await shot('classic-fallback');
  check(await S.eval('!__ct.v.dead && !!BL.ct.state().img'), 'Studio failure leaves canonical CT room and image usable');
  check(S.errors().length === 0, 'offline scanner interactions emit no browser errors', S.errors());
  await S.close(); S = null;
  S = await launch({ width: 1280, height: 1000, graphics: 'off' });
  await S.open(page, 'ct-thorax');
  await S.waitFor('BL.ct.state() && !BL.ct.state().job && BL.ct.state().img', 120000);
  check(await S.eval('!!document.getElementById("ct-room-nogl") && !document.getElementById("ct-room-studio")'), 'no-WebGL fallback keeps CT image accessible without Studio');
  await S.open(page + '?studio', 'ct-thorax');
  await S.waitFor('BL.ct.state()?.img && !BL.ct.state().job && document.querySelector("#ct-image canvas")?.getBoundingClientRect().width > 100', 120000);
  check(await S.eval('!window.BLStudioEngine && !document.getElementById("ct-room-stage").offsetWidth'),
    'direct Studio shortcut without WebGL shows the scan instead of two unavailable panes');
  check(S.errors().length === 0, 'the scanner shortcut without WebGL emits no browser errors', S.errors());
  console.log('CT Studio: ' + count + ' checks passed.');
} finally { if (S) await S.close(); }
