// Offline, integrated treatment-room regression. Build separately, then:
// node tools/t_studio_room.mjs [--page path/to/preview.html] [--software] [--cpu-rate 6]
// BL_STUDIO_PAGE also selects an existing web or desktop HTML build. No page is built here.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = process.argv.indexOf('--page');
const page = resolve(arg >= 0 ? process.argv[arg + 1] : process.env.BL_STUDIO_PAGE || join(here, '..', 'beamline-lab.html'));
const cpuArg = process.argv.indexOf('--cpu-rate');
const cpuRate = cpuArg >= 0 ? Number(process.argv[cpuArg + 1]) : 1;
if (!Number.isFinite(cpuRate) || cpuRate < 1) throw Error('--cpu-rate must be a number >= 1');
let n = 0, failed = 0;
const check = (condition, label, evidence) => {
  n++;
  if (!condition) failed++;
  console.log((condition ? 'ok    ' : 'FAIL  ') + label + (evidence === undefined ? '' : '  ' + JSON.stringify(evidence)));
};
const B = await import('./browser.mjs');
if (!B.findBrowser()) { console.log('skip  studio room: no Edge or Chrome found (set BL_BROWSER)'); process.exit(0); }
if (!existsSync(page)) { console.log('skip  studio room: no built page at ' + page); process.exit(0); }

// No golden image or GPU-specific pixel values. Detect blank/uniform images and a
// substantial live change within the same canvas bounds and browser session.
const imageStats = p => {
  let sum = 0, sum2 = 0, opaque = 0;
  const bins = new Set(), count = p.width * p.height;
  for (let i = 0; i < p.data.length; i += 4) {
    const r = p.data[i], g = p.data[i + 1], b = p.data[i + 2], y = (r + g + b) / 3;
    sum += y; sum2 += y * y; opaque += p.data[i + 3] > 250;
    bins.add((r >> 4) * 256 + (g >> 4) * 16 + (b >> 4));
  }
  return { width: p.width, height: p.height, variance: sum2 / count - (sum / count) ** 2, colours: bins.size, opaque: opaque / count };
};
const imageDiff = (a, b) => {
  if (a.width !== b.width || a.height !== b.height) return { sameSize: false };
  let changed = 0, sum = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map(k => Math.abs(a.data[i + k] - b.data[i + k])));
    changed += d >= 10; sum += d;
  }
  return { sameSize: true, fraction: changed / (a.width * a.height), meanMaxChannel: sum / (a.width * a.height) };
};
const nonblank = (p, label) => {
  const s = imageStats(p);
  check(s.width >= 200 && s.height >= 150 && s.variance > 40 && s.colours >= 20 && s.opaque > 0.95, label, s);
};

// Six forced draws only: compare the display renderer with the public teaching
// scene, independent of colours, antialiasing, lighting or a reference image.
async function numericalRoomCheck(S) {
  const result = await S.eval(`(() => {
    const v = __roomTest.v, G = BL.gl, m = G.m4, B = window.BLStudioEngine;
    const scene = B.Engine.LastCreatedScene, camera = scene.activeCamera;
    const names = ['floor','wallB','wallL','stand','drum','arm','head','band','coll','win','cross','turn','ring','base','column','top','rails'];
    const nodes = v.nodes.filter(n => n.mat.studio);
    if (nodes.length !== names.length) throw Error('Expected 17 canonical Studio surfaces, got ' + nodes.length);
    const pairs = names.map((name, i) => { const mesh = scene.getMeshByName(name); if (!mesh) throw Error('Missing canonical Studio mesh: ' + name); return { name, mesh, node: nodes[i] }; });
    const saved = { ...v.cam, target: v.cam.target.slice() }, rows = [];
    const poses = [
      { name:'front', yaw:0, pitch:15, dist:660 },
      { name:'oblique', yaw:38, pitch:27, dist:780 },
      { name:'back cutaway', yaw:180, pitch:15, dist:850 },
      { name:'left cutaway', yaw:-90, pitch:15, dist:850 },
      { name:'below floor cutaway', yaw:38, pitch:-12, dist:1100 },
      { name:'near vertical', yaw:38, pitch:89, dist:660 }
    ];
    const maxdiff = (a,b) => Math.max(...Array.from(a, (x,i) => Math.abs(x-b[i])));
    try {
      for (const pose of poses) {
        v.setCamera({ yaw:pose.yaw, pitch:pose.pitch, dist:pose.dist, target:saved.target.slice() }, false); v.renderNow();
        const c = v.matrices(), bv = camera.getViewMatrix(true).asArray(), bp = camera.getProjectionMatrix(true).asArray();
        const bvp = m.mul(bp,bv);
        let vertexError = 0, localError = 0, pixelError = 0, receiverError = 0, vertices = 0, projected = 0;
        const visibility = {};
        for (const {name,mesh,node} of pairs) {
          const p = mesh.getVerticesData('position'), world = mesh.computeWorldMatrix(true).asArray();
          if (!p || p.length !== node.data.pos.length) throw Error(name + ': vertex count differs');
          localError = Math.max(localError, maxdiff(p,node.data.pos));
          for (let k=0;k<p.length;k+=3) {
            const a = m.apply(node.M, Array.from(node.data.pos.slice(k,k+3))), b = m.apply(world, Array.from(p.slice(k,k+3)));
            vertexError = Math.max(vertexError, maxdiff(a,b)); vertices++;
            if (name === 'floor') receiverError = Math.max(receiverError, Math.abs(b[1]+130));
            if (name === 'wallB') receiverError = Math.max(receiverError, Math.abs(b[2]+340));
            if (name === 'wallL') receiverError = Math.max(receiverError, Math.abs(b[0]+440));
            // Selected vertices on every surface check the world -> clip ->
            // pixel map; skip points behind either camera or outside its image.
            if (k % 96 === 0) {
              const ca = m.clip(c.vp,a), cb = m.clip(bvp,b);
              if (ca[3] > 0 && cb[3] > 0 && Math.abs(ca[0]/ca[3]) < 1 && Math.abs(ca[1]/ca[3]) < 1) {
                projected++;
                pixelError = Math.max(pixelError, Math.abs(ca[0]/ca[3]-cb[0]/cb[3])*v.canvas.width/2, Math.abs(ca[1]/ca[3]-cb[1]/cb[3])*v.canvas.height/2);
              }
            }
          }
          if (['floor','wallB','wallL'].includes(name)) visibility[name] = { actual:mesh.isVisible, expected: name === 'floor' ? c.eye[1] > -130 : name === 'wallB' ? c.eye[2] > -340 : c.eye[0] > -440, laserReceiver:node.mat.lasers === true };
        }
        rows.push({ pose:pose.name, eye:c.eye, viewError:maxdiff(c.view,bv), projectionError:maxdiff(c.proj,bp), eyeError:maxdiff(c.eye,camera.position.asArray()), localError, vertexError, pixelError, receiverError, vertices, projected, visibility });
      }
    } finally { v.setCamera(saved,false); v.renderNow(); }
    return { rows, restored:maxdiff(v.cam.target,saved.target) === 0 && ['yaw','pitch','dist','fov'].every(k => v.cam[k] === saved[k]) };
  })()`);
  for (const r of result.rows) {
    check(r.viewError <= 0.002 && r.projectionError <= 0.00002 && r.eyeError <= 0.0001 && r.pixelError <= 0.05 && r.projected >= 4,
      'canonical and Studio camera agree: ' + r.pose, { view:r.viewError, projection:r.projectionError, eye:r.eyeError, pixels:r.pixelError, projected:r.projected });
    check(r.localError <= 0.00001 && r.vertexError <= 0.002 && r.receiverError <= 0.0001 && Object.values(r.visibility).every(x => x.actual === x.expected && x.laserReceiver),
      'canonical surfaces, laser receivers and cutaways agree: ' + r.pose, { vertices:r.vertices, local:r.localError, worldCm:r.vertexError, receiverCm:r.receiverError, visibility:r.visibility });
  }
  check(result.restored, 'numerical pose checks restore the original camera');
}

let S;
try {
  S = await B.launch({ width: 1280, height: 1000, dpr: 1, raf: 'auto',
    graphics: process.argv.includes('--software') ? 'software' : undefined });
  await S.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  await S.send('Network.enable');
  await S.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await S.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const setMotion = value => S.send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-reduced-motion', value }, { name: 'prefers-color-scheme', value: 'dark' }
  ] });
  await setMotion('no-preference');
  await S.open(page, 'machines-room');
  check(S.url.startsWith('file:'), 'normal room route opens an offline HTML file', S.url);
  // setTheme replaces all emulated media features with the colour scheme.
  // Set both again so the host's accessibility setting cannot select the test path.
  await S.setTheme('dark');
  await setMotion('no-preference');
  check(await S.eval('!BL.ui.motionPaused() && matchMedia("(prefers-color-scheme: dark)").matches'),
    'the room starts with the requested motion and colour preferences');
  await S.waitView();
  await S.waitFor('BL.machlab.roomState() && BL.gl.views[0].nodes.length > 10');
  check(await S.eval('typeof BL.studio?.load === "function"'), 'Studio exposes its asynchronous load API');
  check(await S.eval('document.getElementById("machines-room-studio")?.tagName === "BUTTON"'), 'Studio toggle is a real button');
  // Missing feature in a supplied stale build is a failure, never an environmental skip.
  if (!(await S.eval('!!document.getElementById("machines-room-studio")'))) throw new Error('The selected build has no Studio toggle; rebuild the integrated sources.');
  // Use a trusted, harmless key to arm the real learner, then satisfy its goal.
  // This gives switch-preservation checks a meaningful completed record.
  await S.eval('BL.missions.start("machines-lateral", { go: false })');
  await S.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  await S.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
  await S.eval('BL.machlab.roomSet({ g: 90, c: 0, t: 0 })');
  await S.waitFor('BL.missions.state("machines-lateral").done');
  check(await S.eval('BL.missions.state("machines-lateral").stars === 3'), 'room learner still awards three stars for a true lateral beam');
  await S.eval('BL.missions.stop()');
  await S.eval(`window.__roomTest = {
    v: BL.gl.views[0], nodes: BL.gl.views[0].nodes.slice(), saved: [],
    visible: e => !!e && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0,
    menu(id, item) { const b = document.getElementById(id); b.click(); const m = document.getElementById(b.getAttribute('aria-controls')); const x = m?.querySelector('[data-preset="' + item + '"]'); if (!x) throw Error('Missing menu item ' + id + '/' + item); x.click(); },
    state() { const v = this.v; return { room: BL.machlab.roomState().room, aperture: BL.machlab.roomState().ap, hit: BL.machlab.roomState().hit, presets: BL.machlab.presets(), camera: v.cam, objects: v.objectsInfo(), learners: ['machines-lateral', 'machines-field', 'machines-arc'].map(id => BL.missions.state(id)) }; }
  };
  BL.save = async (file, blob) => { const bytes = new Uint8Array(await blob.arrayBuffer()); let raw = ''; for (let k = 0; k < bytes.length; k += 8192) raw += String.fromCharCode.apply(null, bytes.subarray(k, k + 8192)); __roomTest.saved.push({ file, type: blob.type, data: btoa(raw) }); return true; };
  BL.machlab.roomSet({ g: 37, c: 19, t: 0, fx: 12, fy: 8, shape: 'jaws', lasers: true, field: true, bev: true, labels: true });
  __roomTest.v.setCamera({ yaw: 38, pitch: 15, dist: 660 }, false);
  __roomTest.nodes = __roomTest.v.nodes.slice();`);

  const frame = async () => {
    await S.eval('new Promise(resolve => requestAnimationFrame(() => { __roomTest.v.renderNow(); requestAnimationFrame(resolve); }))');
  };
  const settled = async () => {
    await frame();
    await S.waitFor('__roomTest.v.moving === false', 30000);
    await frame();
  };
  const visibleRoom = async () => {
    // Draw scheduling deliberately rests offscreen views. Controls and export
    // notices can move the canvas outside the viewport, especially on resize.
    await S.eval(`new Promise((resolve, reject) => {
      const el = __roomTest.v.el;
      const timer = setTimeout(() => { observer.disconnect(); reject(Error('Room did not become visible')); }, 30000);
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(e => e.isIntersecting && e.intersectionRect.width && e.intersectionRect.height)) return;
        observer.disconnect(); clearTimeout(timer);
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      observer.observe(el); el.scrollIntoView({ block: 'center', behavior: 'instant' });
    })`);
  };
  const capture = async () => {
    await S.eval('document.getElementById("machines-3d").scrollIntoView({ block: "center" })');
    // Mission notices and the busy toolbar can change the stage budget after
    // their event handler returns. Await finite UI transitions and observe an
    // unchanged canvas rectangle for several frames before measuring pixels.
    await S.eval(`Promise.all(document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})))`);
    await S.eval(`new Promise((resolve, reject) => { let last = '', stable = 0; const deadline = performance.now() + 30000; const step = () => { const r = __roomTest.v.canvas.getBoundingClientRect(), key = [r.x, r.y, r.width, r.height].join(','); stable = key === last ? stable + 1 : 0; last = key; if (stable >= 8) resolve(); else if (performance.now() > deadline) reject(Error('Room canvas layout never stabilized: ' + key)); else requestAnimationFrame(step); }; requestAnimationFrame(step); })`);
    await frame();
    const clip = await S.eval('(() => { const r = __roomTest.v.canvas.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()');
    return S.pixels(await S.screenshot(null, { clip }));
  };
  const toggle = async renderer => {
    await visibleRoom();
    // Observe the ordinary display path, not renderNow(): readiness requires
    // a real canonical canvas draw after the requested renderer is uploaded.
    await S.eval(`(() => {
      const t = __roomTest;
      t.switchFrames = 0;
      t.observeSwitch = () => { if (t.v.el.dataset.renderer === ${JSON.stringify(renderer)} &&
        document.getElementById('machines-room-studio').getAttribute('aria-busy') === 'false') t.switchFrames++; };
      t.v.afterDraw.push(t.observeSwitch);
    })()`);
    // More tools holds proxies for folded controls. Open it if needed, then use
    // its accessible Studio item rather than clicking an invisible original.
    const action = await S.eval(`(() => {
      const b = document.getElementById('machines-room-studio');
      if (__roomTest.visible(b) && !b.hasAttribute('data-folded')) { b.click(); return 'button'; }
      const more = Array.from(document.querySelectorAll('button[aria-haspopup="menu"]')).find(x => __roomTest.visible(x) && /more tools/i.test(x.getAttribute('aria-label') || x.textContent));
      if (!more) throw Error('Studio toggle is hidden and no More tools button is visible');
      more.click();
      const menu = document.getElementById(more.getAttribute('aria-controls'));
      const item = Array.from(menu?.querySelectorAll('button') || []).find(x => /studio/i.test(x.textContent + ' ' + x.getAttribute('aria-label')));
      if (!item) throw Error('More tools does not expose Studio'); item.click(); return 'more';
    })()`);
    await S.waitFor('document.getElementById("machines-3d").dataset.renderer === ' + JSON.stringify(renderer), 90000);
    await S.waitFor('document.getElementById("machines-room-studio").getAttribute("aria-pressed") === ' + JSON.stringify(String(renderer === 'studio')));
    await S.waitFor('__roomTest.switchFrames > 0', 30000);
    await S.eval('__roomTest.v.afterDraw.splice(__roomTest.v.afterDraw.indexOf(__roomTest.observeSwitch), 1)');
    await settled();
    return action;
  };

  // Start explicitly in Classic, regardless of the product's remembered default.
  await S.waitFor('["off","on"].includes(document.getElementById("machines-3d").dataset.studio)', 90000);
  if (await S.eval('document.getElementById("machines-3d").dataset.studio === "on"')) await toggle('classic');
  await S.waitFor('document.getElementById("machines-3d").dataset.studio === "off" && document.getElementById("machines-3d").dataset.renderer === "classic"');
  const before = await S.eval('JSON.stringify(__roomTest.state())');
  const classic = await capture(); nonblank(classic, 'Classic room live image is nonblank');
  await toggle('studio');
  check(await S.eval('(() => { const p = BL.studio.load(); return !!p && typeof p.then === "function"; })()'), 'Studio load API returns a promise after activation');
  check(await S.eval('BL.gl.views[0] === __roomTest.v && __roomTest.nodes.every((n, i) => __roomTest.v.nodes[i] === n)'), 'Studio keeps the canonical view and every existing scene node');
  check((await S.eval('JSON.stringify(__roomTest.state())')) === before, 'switch to Studio preserves geometry, aperture, camera, objects, setup and learner records');
  const studio = await capture(); nonblank(studio, 'Studio room live image is nonblank');
  const difference = imageDiff(classic, studio);
  check(difference.sameSize && difference.fraction > 0.02 && difference.meanMaxChannel > 1, 'Studio draws an obviously different live image in the same room bounds', difference);
  await numericalRoomCheck(S);
  check(await S.eval('!!document.querySelector(".mach-inset-out [data-kind=jaws]")'), 'Studio retains the beam aperture overlay in the inset');
  const aperture = await S.eval(`(() => {
    const v = __roomTest.v, outline = () => v.insetFrame().querySelector('[data-kind=jaws]');
    const before = outline(), camera = BL.machlab.roomState().inset.camera();
    BL.machlab.roomSet({g: 44}); v.renderNow();
    const kept = before === outline(), moved = camera.eye[0] !== BL.machlab.roomState().inset.camera().eye[0];
    BL.machlab.roomSet({c: 57}); v.renderNow();
    const rotated = before.getAttribute('points') !== outline().getAttribute('points');
    BL.machlab.roomSet({g: 37, c: 19}); v.renderNow();
    return { kept, moved, rotated, restored: before.getAttribute('points') === outline().getAttribute('points') };
  })()`);
  check(Object.values(aperture).every(Boolean), 'fixed jaws keep their overlay during gantry motion and turn with the collimator', aperture);

  await S.eval('document.querySelector("details.gl-objs").open = true');
  await S.waitFor('!!document.querySelector(".gl-obj[data-id=phantom]")');
  await S.eval('document.querySelector(".gl-obj[data-id=phantom]").click()');
  await settled();
  check(await S.eval('__roomTest.v.selected() === "phantom" && document.querySelector(".gl-obj[data-id=phantom]").getAttribute("aria-pressed") === "true"'), 'object list selects the phantom through the existing scene controller');
  const yaw = await S.eval('__roomTest.v.cam.yaw');
  await S.eval('__roomTest.v.canvas.focus()');
  await S.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await S.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await S.waitFor('Math.abs(__roomTest.v.cam.yaw - ' + yaw + ') > 0.5');
  await settled();
  check(Math.abs((await S.eval('__roomTest.v.cam.yaw')) - yaw) > 0.5, 'native keyboard input still turns the canonical camera');
  await S.eval('__roomTest.v.select(null); BL.machlab.roomSet({ g: 90 }); __roomTest.menu("machines-3d-views", "bev")');
  await settled();
  const bev = await S.eval('({ ...__roomTest.v.cam, preset: __roomTest.v.activePreset(), headHidden: __roomTest.v.nodes.filter(n => n.mat.pick?.id === "head").every(n => !n.visible) })');
  check(bev.preset === 'bev' && Math.abs(bev.yaw - 90) < 1 && Math.abs(bev.pitch) < 1 && Math.abs(bev.dist - 70) < 0.5 && bev.headHidden, 'full beam eye preset retains its source camera and hidden head casing', bev);
  await S.eval('document.getElementById("machines-room-inset").click()');
  await S.waitFor('!BL.machlab.roomState().room.bev');
  check(await S.eval('document.getElementById("machines-room-inset").getAttribute("aria-pressed") === "false"'), 'Inset toolbar toggle still updates the room and pressed state');
  await S.eval('document.getElementById("machines-room-inset").click(); __roomTest.menu("machines-3d-views", "home"); BL.machlab.roomSet({ lasers: false, field: false })');
  await settled();
  check(await S.eval('__roomTest.v.objectsInfo().filter(o => ["lasers", "field"].includes(o.id)).every(o => o.state === "off")'), 'laser and light-field visibility follow canonical room state');
  await S.eval('BL.machlab.roomSet({ lasers: true, field: true, g: 100, t: 90, a0: 100, a1: 140, dir: 1 })');
  await S.waitFor('/collid/i.test(document.getElementById("machines-room-arc-verdict")?.textContent || "")');
  check(await S.eval('!!BL.machlab.roomState().hit && /collid/i.test(document.getElementById("machines-room-arc-verdict").textContent)'), 'unsafe noncoplanar arc retains its collision and visible verdict');
  await visibleRoom();
  // A short arc can finish between two DevTools requests. Capture the start
  // in the click task and the beam state on frames the scene actually draws.
  const start = await S.eval(`(() => {
    const t = __roomTest;
    BL.machlab.roomSet({ t: 0, g: 0, a0: 0, a1: 24, speed: 10 });
    t.beamFrames = [];
    t.observeArc = () => {
      const { playing, room } = BL.machlab.roomState();
      if (playing && room.g > 0 && room.g < 24 && t.v.el.dataset.renderer === 'studio' &&
          /beam on/.test(t.v.objectsInfo().find(o => o.id === 'beam').state)) t.beamFrames.push(room.g);
    };
    t.v.afterDraw.push(t.observeArc);
    const button = document.getElementById('machines-room-play');
    button.click();
    const { playing, status } = BL.machlab.roomState();
    return { playing, status, paused: BL.ui.motionPaused(), disabled: button.disabled,
      busy: BL.ui.workbenchNow().busy && BL.ui.workbenchNow().wb.stageEl.getAttribute('aria-busy') === 'true' };
  })()`);
  check(start.playing && start.busy && !start.paused && !start.disabled, 'Play starts the safe arc with motion enabled and visible busy state', start);
  await S.waitFor('!BL.machlab.roomState().playing', 60000);
  const beamFrames = await S.eval(`(() => {
    const t = __roomTest;
    t.v.afterDraw.splice(t.v.afterDraw.indexOf(t.observeArc), 1);
    return t.beamFrames;
  })()`);
  check(new Set(beamFrames).size >= 2, 'Studio draws the beam on at multiple intermediate gantry angles', beamFrames);
  const arc = await S.eval('({ g: BL.machlab.roomState().room.g, hit: BL.machlab.roomState().hit, status: BL.machlab.roomState().status })');
  check(Math.abs(arc.g - 24) < 0.01 && !arc.hit, 'safe arc reaches the requested stop angle', arc);
  check(await S.eval('!BL.ui.workbenchNow().busy && !BL.ui.workbenchNow().wb.stageEl.hasAttribute("aria-busy")'), 'completed arc returns the workbench to ready');
  await setMotion('reduce');
  const reduced = await S.eval(`(() => {
    BL.machlab.roomSet({ g: 0 });
    document.getElementById('machines-room-play').click();
    const { playing, room, hit } = BL.machlab.roomState();
    return { paused: BL.ui.motionPaused(), playing, g: room.g, hit };
  })()`);
  check(reduced.paused && !reduced.playing && Math.abs(reduced.g - arc.g) < 0.01 && !reduced.hit,
    'reduced motion goes straight to the same safe stop angle', reduced);
  await setMotion('no-preference');

  // The toolbar may finish restoring its idle height while toBlob is pending.
  // Compare with the resolution at the synchronous capture, not a later resize.
  await S.eval('__roomTest.menu("machines-3d-save", "png"); __roomTest.exportSize = { width: __roomTest.v.canvas.width, height: __roomTest.v.canvas.height }');
  await S.waitFor('__roomTest.saved.length === 1', 20000);
  const saved = await S.eval('__roomTest.saved[0]');
  const bytes = Buffer.from(saved.data, 'base64');
  check(saved.file === 'treatment-room.png' && saved.type === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'Save menu produces a real PNG', { file: saved.file, type: saved.type, bytes: bytes.length });
  const exported = B.decodePng(bytes), canvasSize = await S.eval('__roomTest.exportSize');
  check(exported.width === canvasSize.width && exported.height === canvasSize.height, 'exported PNG retains the canonical canvas resolution', { exported: [exported.width, exported.height], canvas: canvasSize });
  nonblank(exported, 'Studio exported PNG has visible room content');
  const afterInteraction = await S.eval('JSON.stringify(__roomTest.state())');
  await toggle('classic');
  check((await S.eval('JSON.stringify(__roomTest.state())')) === afterInteraction, 'switch back to Classic preserves the edited room and learner state');
  nonblank(await capture(), 'Classic remains nonblank after returning from Studio');

  await S.send('Emulation.setDeviceMetricsOverride', { width: 540, height: 900, deviceScaleFactor: 1, mobile: false });
  await S.waitFor('innerWidth === 540 && __roomTest.v.w < 540');
  await frame();
  const action = await toggle('studio');
  check(true, 'Studio remains reachable after a narrow resize', { width: 540, action });
  nonblank(await capture(), 'Studio redraws nonblank content after narrow resize');
  await S.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  await S.waitFor('innerWidth === 1280 && __roomTest.v.w > 540');
  await settled();
  check(await S.eval('BL.gl.views[0] === __roomTest.v && !__roomTest.v.dead'), 'resizing keeps the canonical view alive');
  // Deliberately replace and then remove a teaching part in the disposable
  // view. No camera motion or unrelated settings should be needed to resync.
  const mutation = await S.eval(`(() => {
    const v = __roomTest.v, scene = window.BLStudioEngine.Engine.LastCreatedScene;
    const head = v.nodes.filter(n => n.mat.studio)[6], mesh = () => scene.getMeshByName('head');
    const trim = scene.meshes.filter(q => q.name.startsWith('gantry/head/'));
    const muted = () => !mesh().isVisible && !head.mat.studio && trim.length > 0 && trim.every(q => !q.isVisible);
    const changed = (before, after) => {
      head.set(before); v.renderNow(); const disabled = muted();
      head.set(after); v.renderNow();
      return disabled && mesh().isVisible && trim.every(q => q.isVisible);
    };
    const alpha = changed({alpha:.4}, {alpha:1}), data = changed({data:true}, {data:false});
    const inset = changed({layer:'inset'}, {layer:'main'});
    const old = mesh(), box = BL.gl.geo.box(61,48,57);
    head.setData(box); v.renderNow();
    const replaced = old !== mesh() && old.isDisposed() && mesh().getTotalVertices() === box.pos.length / 3;
    const next = mesh(); box.pos[0] += .25; head.setData(box); v.renderNow();
    const reused = next !== mesh() && next.isDisposed() && mesh().getVerticesData('position')[0] === box.pos[0];
    head.remove(); v.renderNow();
    return {alpha, data, inset, replaced, reused, removed:muted(), active:v.el.dataset.renderer==='studio'};
  })()`);
  check(Object.values(mutation).every(Boolean), 'opaque equipment and its trim follow visibility, geometry edits and removal', mutation);
  await S.eval('location.hash = "about"');
  await S.waitFor('__roomTest.v.dead && !document.getElementById("machines-3d")');
  check(await S.eval('!BL.gl.views.includes(__roomTest.v) && !__roomTest.v.canvas.isConnected && __roomTest.v.anims.size === 0'), 'route teardown removes the old view, canvas and animation callbacks');
  await S.eval('location.hash = "machines-room"');
  await S.waitFor('BL.gl.views.length === 1 && !BL.gl.views[0].dead && !!document.getElementById("machines-room-studio")', 30000);
  check(await S.eval('BL.gl.views[0] !== __roomTest.v'), 'returning to the room creates one fresh canonical view');
  check(S.errors().length === 0, 'normal offline room interactions emit no browser errors', S.errors());

  // A fresh browser with WebGL disabled exercises the genuine capability fallback.
  await S.close();
  S = await B.launch({ width: 1280, height: 1000, dpr: 1, graphics: 'off' });
  await S.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  await S.send('Network.enable');
  await S.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await S.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await S.open(page, 'machines-room');
  await S.waitFor('!!document.getElementById("machines-room-2d") && !!document.getElementById("machines-room-note")');
  check(await S.eval('!BL.machlab.roomState().gl && BL.gl.views.length === 0'), 'no-WebGL route keeps the 2D room and explanatory note');
  await S.eval('BL.machlab.roomSet({ g: 90, c: 12, fx: 9, fy: 7 })');
  check(await S.eval('BL.machlab.roomState().room.g === 90 && BL.machlab.roomState().ap.jaws[1] - BL.machlab.roomState().ap.jaws[0] === 9'), '2D fallback still changes gantry and field geometry');
  check(S.errors().length === 0, '2D fallback emits no browser errors', S.errors());
} catch (e) {
  check(false, 'integrated Studio room regression completes', e.stack || e.message);
} finally {
  if (S) await S.close();
}
console.log('studio room checks: ' + (n - failed) + ' of ' + n + ' passed');
process.exitCode = failed ? 1 : 0;
