// Real offline integration checks. Supply an existing build; this test never builds it.
// node lab/tools/t_studio_recovery.mjs [--page existing.html] [--out scratch-directory]
import { launch, findBrowser } from './browser.mjs';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
const here = dirname(fileURLToPath(import.meta.url)),
  arg = n => {
    const i = process.argv.indexOf(n);
    return i < 0 ? null : process.argv[i + 1];
  };
const page = resolve(arg('--page') || join(here, '../Beamline-Lab-desktop.html'));
if (!findBrowser()) {
  console.log('skip  Studio recovery needs Edge or Chrome (set BL_BROWSER)');
  process.exit(0);
}
const out = resolve(arg('--out') || join(here, '../local/studio/recovery'));
mkdirSync(out, { recursive: true });
const copy = join(out, 'app.html');
if (page !== copy) copyFileSync(page, copy);
const report = { inputSha256: createHash('sha256').update(readFileSync(copy)).digest('hex'), cases: [] };
const s = await launch({ width: 1280, height: 1000, dpr: 1, graphics: 'software' });
report.browser = s.version;
const inject = `window.__probe={contexts:[],uploads:0,deletes:0};const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){const gl=original.call(this,type,...args);if(type==='webgl2'&&gl&&!__probe.contexts.includes(gl)){__probe.contexts.push(gl);const parameter=gl.getParameter.bind(gl);gl.getParameter=p=>p===37446?'software raster':parameter(p);const upload=gl.texImage2D.bind(gl);gl.texImage2D=(...a)=>{if(a.length===6&&a[5] instanceof HTMLCanvasElement){__probe.uploads++;if(__probe.rejectUpload&&gl===window.v?.gl){__probe.rejectUpload=false;__probe.rejected=true;__probe.rendererAtFailure=v.el.dataset.renderer;__probe.phaseAtFailure=v.el.dataset.studio;return upload(a[0],a[1],-1,...a.slice(3))}}return upload(...a)};const del=gl.deleteTexture.bind(gl);gl.deleteTexture=t=>{__probe.deletes++;return del(t)}}return gl};`;
const ev = code => s.eval(code),
  wait = (code, t = 30000) => s.waitFor(code, t);
const phase = () => ev('v.el.dataset.studio');
const engines = () => ev('window.BLStudioEngine?.Engine.Instances.length||0');
const tick = () => ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
const state = () => ev('JSON.stringify({camera:v.cam,room:BL.machlab.roomState().room})');
async function fresh() {
  await s.open(copy, 'machines-room');
  await wait('BL.gl.views[0]?.studio&&BL.machlab.roomState()');
  await ev('window.v=BL.gl.views[0];document.getElementById("machines-3d").scrollIntoView({block:"center"});true');
  await wait('v.canvas.width>200&&v.canvas.height>150');
  await tick();
  assert.equal(await phase(), 'off');
}
async function on() {
  await ev('document.getElementById("machines-room-studio").click();true');
  await wait('v.el.dataset.studio==="on"');
  await tick();
}
async function pixels() {
  await tick();
  const p = await s.canvasPixels(0, 40, 40, 400, 250);
  let min = 255,
    max = 0,
    sum = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    min = Math.min(min, p.data[i]);
    max = Math.max(max, p.data[i]);
    sum += p.data[i + 3];
  }
  assert.ok(max - min > 25 && sum / (400 * 250) > 250, 'nonblank opaque canonical framebuffer');
  return p.data;
}
function diff(a, b) {
  let sum = 0,
    max = 0;
  for (let i = 0; i < a.length; i++) {
    if (i % 4 === 3) continue;
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    max = Math.max(max, d);
  }
  return { mean: sum / (a.length * 0.75), max, tolerance: 2 };
}
async function run(name, fn) {
  const row = { name };
  try {
    await fresh();
    Object.assign(row, await fn());
    row.errors = s.errors();
    assert.deepEqual(row.errors, []);
    row.network = await ev('performance.getEntriesByType("resource").filter(r=>/^(https?|wss?):/.test(r.name)).map(r=>r.name)');
    assert.deepEqual(row.network, []);
    row.pass = true;
    console.log('ok', name);
  } catch (e) {
    row.pass = false;
    row.error = String(e.stack);
    console.log('FAIL', name, row.error);
    await s.screenshot(join(out, name + '.png')).catch(() => {});
  }
  report.cases.push(row);
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
}
try {
  await s.send('Network.enable');
  await s.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await s.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await s.send('Page.addScriptToEvaluateOnNewDocument', { source: inject });
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await run('integrity', async () => {
    const malicious = gzipSync(Buffer.from('window.__unexpectedStudioExecution=true;')).toString('base64');
    await ev(
      `document.getElementById('bl-studio-data').textContent=${JSON.stringify(malicious)};document.getElementById('machines-room-studio').click();true`
    );
    await wait('!!v.studio.error');
    assert.match(await ev('v.studio.error'), /integrity/i);
    assert.equal(await ev('!!window.__unexpectedStudioExecution||!!window.BLStudioEngine'), false);
    assert.equal(await engines(), 0);
    assert.equal(await phase(), 'off');
    await pixels();
    return { executed: false, error: await ev('v.studio.error') };
  });
  await run('context-refused', async () => {
    await ev(`window.originalContext=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args) {
        if (/webgl/.test(type) && this!==v.canvas) return null;
        return originalContext.call(this,type,...args);
      };
      document.getElementById('machines-room-studio').click();true`);
    await wait('!!v.studio.error');
    assert.equal(await engines(), 0);
    assert.equal(await phase(), 'off');
    await pixels();
    await ev('HTMLCanvasElement.prototype.getContext=originalContext;true');
    await on();
    assert.equal(await engines(), 1);
    await ev('document.getElementById("machines-room-studio").click();true');
    assert.equal(await engines(), 0);
    return { retry: true, engines: await engines() };
  });
  for (const navigation of [false, true])
    await run(navigation ? 'cancel-navigation' : 'cancel-toggle', async () => {
      await ev(
        `window.originalLoad=BL.studio.load;BL.studio.load=()=>new Promise(r=>window.releaseLoad=()=>originalLoad().then(r));document.getElementById('machines-room-studio').click();true`
      );
      await wait('!!window.releaseLoad&&v.el.dataset.studio==="loading"');
      if (navigation) {
        await ev('location.hash="home";true');
        await wait('v.dead');
      } else await ev('document.getElementById("machines-room-studio").click();true');
      await ev('releaseLoad();true');
      await wait('!!window.BLStudioEngine');
      await tick();
      await tick();
      assert.equal(await engines(), 0);
      return { dead: await ev('v.dead'), engines: await engines() };
    });
  await run('studio-context', async () => {
    await on();
    await ev('BL.machlab.roomSet({g:54,c:312,t:-45});v.setCamera({yaw:38,pitch:15,dist:660},false);true');
    await tick();
    const before = await state(),
      a = await pixels();
    await ev(
      'window.studioGL=BLStudioEngine.Engine.Instances[0]._gl;window.loss=studioGL.getExtension("WEBGL_lose_context");loss.loseContext();true'
    );
    await wait('v.el.dataset.studio==="restoring"&&v.el.dataset.renderer==="classic"');
    await pixels();
    await ev('loss.restoreContext();true');
    await wait('v.el.dataset.studio==="on"&&!studioGL.isContextLost()');
    await tick();
    const b = await pixels(),
      difference = diff(a, b);
    assert.equal(await state(), before);
    assert.ok(difference.mean <= 2, JSON.stringify(difference));
    assert.equal(await engines(), 1);
    return { difference, uploads: await ev('__probe.uploads') };
  });
  await run('canonical-context', async () => {
    await on();
    const a = await pixels(),
      before = await state();
    const uploaded = await ev('__probe.uploads');
    await ev(
      'window.oldGPU=v.nodes.map(n=>n.gpu);window.savedEngine=BLStudioEngine.Engine.Instances[0];window.loss=v.gl.getExtension("WEBGL_lose_context");loss.loseContext();true'
    );
    await wait('v.lost&&v.gl.isContextLost()');
    assert.equal(await engines(), 1);
    await ev('loss.restoreContext();true');
    await wait('!v.lost&&!v.gl.isContextLost()');
    await tick();
    const b = await pixels(),
      difference = diff(a, b);
    assert.ok(difference.mean <= 2, JSON.stringify(difference));
    assert.equal(await state(), before);
    assert.ok(await ev('v.nodes.filter(n=>n.gpu).every(n=>!oldGPU.includes(n.gpu))&&BLStudioEngine.Engine.Instances[0]===savedEngine'));
    assert.ok((await ev('__probe.uploads')) > uploaded, 'Studio texture uploaded again after canonical context restoration');
    return { difference, uploadsBefore: uploaded, uploadsAfter: await ev('__probe.uploads') };
  });
  await run('first-upload-failure', async () => {
    await ev('__probe.rejectUpload=true;document.getElementById("machines-room-studio").click();true');
    await wait('__probe.rejected&&v.el.dataset.studio==="off"');
    assert.equal(await ev('__probe.rendererAtFailure'), 'classic');
    assert.equal(await ev('__probe.phaseAtFailure'), 'loading');
    assert.equal(await engines(), 0);
    await pixels();
    assert.match(await ev('v.studio.error'), /upload failed/);
    return {
      phaseAtFailure: await ev('__probe.phaseAtFailure'),
      rendererAtFailure: await ev('__probe.rendererAtFailure'),
      error: await ev('v.studio.error')
    };
  });
  await run('upload-failure', async () => {
    await on();
    await pixels();
    await ev('__probe.rejectUpload=true;v.setCamera({yaw:v.cam.yaw+7},false);v.renderNow();true');
    await wait('__probe.rejected&&v.el.dataset.studio==="off"');
    assert.equal(await engines(), 0);
    await wait('__probe.contexts.filter(g=>g!==v.gl).every(g=>g.isContextLost())');
    const before = await ev('__probe.uploads');
    await ev('v.setCamera({yaw:v.cam.yaw+5},false);v.renderNow();true');
    await pixels();
    await tick();
    assert.equal(await phase(), 'off');
    assert.equal(await engines(), 0);
    assert.equal(await ev('__probe.uploads'), before);
    return { fallback: await ev('v.studio.error'), engines: await engines(), deletes: await ev('__probe.deletes') };
  });
  report.network = await ev('performance.getEntriesByType("resource").filter(r=>/^(https?|wss?):/.test(r.name)).map(r=>r.name)');
  assert.deepEqual(report.network, []);
  report.errors = s.errors();
} finally {
  await s.close();
  report.pass = report.cases.length === 8 && report.cases.every(r => r.pass);
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
}
if (!report.pass) process.exitCode = 1;
