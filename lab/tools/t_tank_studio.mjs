// Numerical geometry checks, plus opt-in real-browser acceptance through the tank page.
// node tools/t_tank_studio.mjs [--browser --page local/.../Beamline-Lab-desktop.html] [--2d]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { lab } from './files.mjs';
import { boot } from './dom.mjs';
const NativeEvent = globalThis.Event;
const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js', 'mods/tank_studio.js'] });
assert.deepEqual(app.errors, []);
const T = app.BL.tank,
  V = app.BL.tankStudio;
let cases = 0;
for (const id of T.DET_LIST)
  for (const orient of ['perp', 'perpx', 'end']) {
    const cfg = { ...T.DEF, det: id, orient },
      saved = JSON.stringify(cfg),
      e = T.effective(cfg),
      k = T.kernel(id, e.orient),
      before = JSON.stringify(k),
      m = V.model(cfg);
    assert.equal(m.points.length, k.n);
    assert.equal(m.orient, e.orient);
    assert.equal(m.radius, e.det.r);
    assert.equal(m.length, e.det.L);
    const axis = m.axis;
    for (let i = 0; i < k.n; i++) {
      assert.deepEqual(m.points[i], [k.dx[i], k.dy[i], k.dz[i]]);
      const p = m.points[i];
      assert(Math.abs(p[axis]) <= e.det.L / 2 + 1e-12);
      assert(p.reduce((sum, v, j) => sum + (j === axis ? 0 : v * v), 0) <= e.det.r ** 2 + 1e-12);
    }
    m.points[0][0] = 99;
    assert.equal(JSON.stringify(k), before, 'viewer data must not mutate the numerical kernel');
    assert.equal(JSON.stringify(cfg), saved, 'viewer must not mutate the tank configuration');
    cases++;
  }
assert.equal(V.model({ det: 'farmer' }).points.length, 216);
assert.equal(V.model({ det: 'pp', orient: 'perp' }).orient, 'end');
assert.equal(V.model({ det: 'farmer', beam: 'e6' }).delta, 0.15);
console.log(
  'PASS exact coordinates, containment (1e-12 cm), effective orientations and immutable inputs for ' +
    cases +
    ' detector/orientation combinations'
);

if (process.argv.includes('--browser') || process.argv.includes('--no-webgl')) {
  globalThis.Event = NativeEvent;
  const { launch } = await import('./browser.mjs');
  const idx = process.argv.indexOf('--page'),
    page = idx >= 0 ? resolve(process.argv[idx + 1]) : join(lab, 'Beamline-Lab-desktop.html'),
    out = join(lab, 'local', 'studio', 'detector');
  mkdirSync(out, { recursive: true });
  const noGL = process.argv.includes('--no-webgl'),
    twoD = process.argv.includes('--2d') || noGL,
    s = await launch({ width: 1440, height: 1000, graphics: noGL ? 'off' : process.argv.includes('--software') ? 'software' : undefined });
  try {
    await s.send('Network.enable');
    await s.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await s.open(page, 'tank-pdd6');
    await s.waitFor('!!document.getElementById("tank-sensitive-volume")');
    if (twoD && !noGL) await s.eval('BL.studio.load = () => Promise.reject(new Error("Deliberate unavailable renderer")); true');
    const engines = () => s.eval('window.BLStudioEngine?.Engine.Instances.length || 0');
    const beforeEngines = await engines();
    // The route visit can still be waiting for the normal deferred save.
    // Include pending writes on both sides of the comparison.
    const snapshot = () => s.eval(`(() => {
      BL.store.flush();
      if (!BL.store.ok()) throw Error('Could not persist the learner state');
      const { cfg, log, last } = BL.tank.state;
      return JSON.stringify({ cfg, log, last, store: Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)]) });
    })()`);
    const before = await snapshot();
    assert(await s.eval('BL.store.get("visits", []).some(v => v.r === "tank-pdd6")'), 'saved the initial water tank visit');
    await s.eval(
      'document.getElementById("tank-g-detector").open=true; document.getElementById("tank-sensitive-volume").focus(); document.getElementById("tank-sensitive-volume").click()'
    );
    await s.waitFor('!!document.querySelector("#tank-studio[open]")');
    await s.waitFor(
      twoD ? '/3D unavailable/.test(document.querySelector(".tank-studio-status").textContent)' : 'BL.tankStudio.snapshot().ready',
      30000
    );
    const counts = await s.eval(
      'Array.from(document.querySelectorAll(".tank-studio-projections .tank-studio-projection")).map(f=>f.querySelectorAll("circle[data-node-index]").length)'
    );
    assert.deepEqual(counts, [216, 216, 216]);
    const bounds = await s.eval(
      'Array.from(document.querySelectorAll(".tank-studio-node")).every(n=>+n.getAttribute("cx")>=20 && +n.getAttribute("cx")<=280 && +n.getAttribute("cy")>=14 && +n.getAttribute("cy")<=169)'
    );
    assert(bounds, 'all projected nodes lie inside the displayed drawing');
    if (twoD) assert.equal(await engines(), beforeEngines, '2D fallback creates no partial engine');
    if (!twoD) {
      const old = await s.eval('BL.tankStudio.snapshot().yaw');
      await s.eval('document.getElementById("tank-studio-canvas").focus()');
      await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      assert((await s.eval('BL.tankStudio.snapshot().yaw')) > old);
      assert.equal(await s.eval('document.querySelectorAll(".tank-studio-controls [aria-pressed=true]").length'), 0);
      const box = await s.eval(
        '(()=>{const r=document.getElementById("tank-studio-canvas").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()'
      );
      const oldDrag = await s.eval('BL.tankStudio.snapshot().yaw');
      await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + 70, y: box.y + 20, button: 'left', buttons: 1 });
      await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x + 70, y: box.y + 20, button: 'left', clickCount: 1 });
      assert.notEqual(await s.eval('BL.tankStudio.snapshot().yaw'), oldDrag, 'real pointer drag rotates the geometry');
      await s.eval('document.getElementById("tank-studio-reset").click()');
      assert.equal(await s.eval('BL.tankStudio.snapshot().yaw'), -0.65);
      assert.equal(await s.eval('document.querySelector(".tank-studio-controls [aria-pressed=true]").textContent'), 'Oblique');
    }
    await s.screenshot(join(out, (twoD ? 'fallback' : 'webgl') + '-1440.png'));
    for (const width of [760, 390, 320]) {
      await s.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await s.wait(120);
      assert(
        await s.eval('(()=>{const d=document.getElementById("tank-studio");return d.scrollWidth<=d.clientWidth+1})()'),
        'no modal horizontal overflow at ' + width
      );
      await s.screenshot(join(out, (twoD ? 'fallback' : 'webgl') + '-' + width + '.png'));
    }
    await s.eval("document.documentElement.dataset.text='150'; document.documentElement.dataset.space='roomy'");
    for (const width of [320, 391, 760]) {
      await s.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await s.wait(120);
      assert(
        await s.eval(`(() => {
          const root = document.getElementById('tank-studio'), help = getComputedStyle(root.querySelector('.tank-studio-help'));
          const layout = root.querySelector('.tank-studio-layout'), waiting = root.querySelector('.tank-studio-waiting');
          if (root.scrollWidth > root.clientWidth + 1 || layout.scrollWidth > layout.clientWidth + 1) return false;
          if (help.fontSize !== '18px' || Math.abs(parseFloat(help.lineHeight) - 32.4) > 0.1) return false;
          if (waiting.hidden) return true;
          const svg = waiting.querySelector('svg').getBoundingClientRect();
          return root.querySelector('.tank-studio-badge').getBoundingClientRect().bottom <= svg.top &&
            root.querySelector('.tank-studio-status').getBoundingClientRect().top >= svg.bottom;
        })()`),
        'roomy text at 150% fits without covering the projection at ' + width
      );
    }
    await s.eval('delete document.documentElement.dataset.text; delete document.documentElement.dataset.space');
    await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await s.waitFor('!document.getElementById("tank-studio")');
    assert.equal(await s.eval('document.activeElement.id'), 'tank-sensitive-volume');
    const after = await snapshot();
    assert.equal(after, before, 'opening and using geometry must preserve calculation inputs, results and learner storage');
    assert.equal(await engines(), beforeEngines, 'closing releases any detector engine');
    if (noGL) {
      for (let i = 0; i < 3; i++) {
        await s.eval('BL.tankStudio.open();true');
        await s.waitFor('/3D unavailable/.test(document.querySelector(".tank-studio-status").textContent)');
        assert.equal(await engines(), beforeEngines, 'no partial engine on repeated fallback');
        await s.eval('BL.tankStudio.close()');
        assert.equal(await engines(), beforeEngines);
      }
      assert.equal(await s.eval('typeof window.BLStudioEngine'), 'undefined', 'disabled WebGL never unpacks Babylon');
    }
    if (!twoD) {
      const initialEngines = await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)');
      for (const id of T.DET_LIST)
        for (const orient of ['perp', 'perpx', 'end']) {
          await s.eval('BL.tankStudio.open({det:' + JSON.stringify(id) + ',orient:' + JSON.stringify(orient) + '})');
          await s.waitFor('BL.tankStudio.snapshot().ready', 15000);
          const snap = await s.eval('BL.tankStudio.snapshot()');
          assert.deepEqual(snap.renderedPoints, snap.model.points, 'rendered world positions reproduce the live kernel: ' + id + '/' + orient);
          snap.envelopeDimensions.forEach((value, axis) =>
            assert(
              Math.abs(value - (axis === snap.model.axis ? snap.model.length : snap.model.radius * 2)) < 1e-6,
              'rendered envelope dimensions within 1e-6 cm: ' + id + '/' + orient + '/' + axis
            )
          );
          await s.eval('BL.tankStudio.close()');
          assert.equal(
            await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'),
            initialEngines,
            'renderer disposed after ' + id + '/' + orient
          );
        }
      console.log(
        'PASS all 24 detector/orientation combinations in real WebGL: exact rendered node positions, envelope dimensions within 1e-6 cm and engine disposal after each modal'
      );
      await s.eval('document.getElementById("tank-orient-perpx").click(); document.getElementById("tank-sensitive-volume").click()');
      await s.waitFor('BL.tankStudio.snapshot().ready');
      assert.equal(await s.eval('BL.tankStudio.snapshot().model.orient'), 'perpx', 'viewer follows actual tank orientation controls');
      const extension = await s.eval(
        '(()=>{const c=document.getElementById("tank-studio-canvas"),g=c.getContext("webgl2")||c.getContext("webgl"),e=g.getExtension("WEBGL_lose_context");if(e){e.loseContext();return true}return false})()'
      );
      assert(extension, 'browser exposes context-loss test control');
      await s.waitFor('/3D unavailable/.test(document.querySelector(".tank-studio-status").textContent)');
      assert.equal(await s.eval('BL.tankStudio.snapshot().ready'), false);
      assert.equal(
        await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'),
        initialEngines,
        'device loss immediately releases the engine'
      );
      await s.eval('document.getElementById("tank-studio-nodes").click()');
      assert(
        await s.eval('getComputedStyle(document.querySelector(".tank-studio-waiting .tank-studio-node")).display==="none"'),
        'SVG switches remain usable after device loss'
      );
      await s.eval('BL.tankStudio.close()');
      assert.equal(await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'), initialEngines);
      console.log('PASS actual tank orientation change, real pointer drag and WebGL context-loss fallback');
      await s.eval(
        'BL.studio.load().then(B=>{window.savedReady=B.Scene.prototype.whenReadyAsync; B.Scene.prototype.whenReadyAsync=()=>new Promise(()=>{}); BL.tankStudio.open()})'
      );
      await s.waitFor('/3D unavailable/.test(document.querySelector(".tank-studio-status").textContent)', 12000);
      assert.equal(await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'), initialEngines, 'readiness timeout releases engine');
      await s.eval('BL.tankStudio.close(); BL.studio.load().then(B=>{B.Scene.prototype.whenReadyAsync=window.savedReady})');
      await s.eval(
        'window.savedLoad=BL.studio.load; BL.studio.load=()=>new Promise(r=>{window.releaseLoad=r}); BL.tankStudio.open(); BL.tankStudio.close(); BL.studio.load=window.savedLoad; BL.tankStudio.open(); window.savedLoad().then(window.releaseLoad)'
      );
      await s.waitFor('BL.tankStudio.snapshot().ready');
      assert.equal(await s.eval('document.querySelectorAll("#tank-studio").length'), 1);
      await s.eval('BL.tankStudio.close()');
      assert.equal(await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'), initialEngines);
      console.log('PASS bounded readiness timeout and closing/reopening during delayed renderer load');
      await s.eval(
        'BL.studio.load().then(B=>{B.Scene.prototype.whenReadyAsync=()=>new Promise(r=>{window.releaseScene=r}); BL.tankStudio.open()})'
      );
      await s.waitFor('!!window.releaseScene');
      await s.eval(
        '(()=>{const c=document.getElementById("tank-studio-canvas"),g=c.getContext("webgl2")||c.getContext("webgl");g.getExtension("WEBGL_lose_context").loseContext()})()'
      );
      await s.waitFor('/3D unavailable/.test(document.querySelector(".tank-studio-status").textContent)');
      await s.eval('window.releaseScene()');
      await s.wait(100);
      assert.equal(await s.eval('BL.tankStudio.snapshot().ready'), false, 'late readiness cannot revive a lost scene');
      assert.equal(await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'), initialEngines);
      await s.eval(
        'BL.tankStudio.close(); BL.studio.load().then(B=>{B.Scene.prototype.whenReadyAsync=()=>Promise.reject(new Error("Deliberate readiness failure"));BL.tankStudio.open()})'
      );
      await s.waitFor('/3D unavailable/.test(document.querySelector(".tank-studio-status").textContent)');
      assert.equal(await s.eval('BL.studio.load().then(B=>B.Engine.Instances.length)'), initialEngines);
      await s.eval('BL.tankStudio.close();BL.studio.load().then(B=>{B.Scene.prototype.whenReadyAsync=window.savedReady})');
      console.log('PASS readiness rejection and context loss during pending readiness without resurrection');
    }
    await s.eval('document.getElementById("tank-sensitive-volume").click(); location.hash="home"');
    await s.waitFor('!document.getElementById("tank-studio")');
    assert.equal(await s.eval('BL.tankStudio.snapshot()'), null);
    assert.deepEqual(s.errors(), []);
    console.log(
      'PASS real browser: ' +
        (twoD ? 'unavailable-renderer fallback' : 'offline WebGL') +
        ', 216 nodes in each projection, 1440/760/390/320 widths, Escape, focus return, route cleanup and unchanged tank/learner data'
    );
  } finally {
    await s.close();
  }
}
