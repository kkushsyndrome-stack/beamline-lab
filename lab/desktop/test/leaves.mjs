// Isolated native app: BL_STUDIO_WORK=<lab/local/desktop/leaves> node lab/desktop/assemble.mjs
// BL_STUDIO_APP=<work>/app node lab/desktop/test/leaves.mjs [--off]
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, local } from './driver.mjs';
import { decodePng } from '../../tools/browser.mjs';
const off = process.argv.includes('--off'), out = join(local, 'leaf-access', 'evidence'); mkdirSync(out, { recursive: true });
const report = { toleranceCm: 1e-6, mode: off ? 'no-webgl' : 'native-webgl', checks: [] };
function check(ok, label, evidence) { assert.ok(ok, label + ' ' + JSON.stringify(evidence)); report.checks.push({ label, evidence }); console.log('PASS', label, evidence === undefined ? '' : JSON.stringify(evidence)); }
const s = await launch({ width: 920, height: 660, off }), { ev, wait } = s;
const snapshot = () => ev('__leaves.snapshot()');
const room = () => ev('JSON.stringify({room:BL.machlab.roomState().room,ap:BL.machlab.roomState().ap,missions:["machines-lateral","machines-field","machines-arc"].map(id=>BL.missions.state(id))})');
function checkVector(snap) {
  check(snap.vectorRows.length === 40, 'vector has 40 opposing pairs');
  let maxError = 0;
  snap.vectorRows.forEach((row, i) => {
    const left = snap.leaves[2 * i] * snap.phase, right = snap.leaves[2 * i + 1] * snap.phase;
    const y0 = -snap.leafCount * snap.leafWidth / 2 + i * snap.leafWidth, j = snap.jaws;
    const expected = [Math.max(left, j[0]), -Math.min(y0 + snap.leafWidth, j[3]), Math.max(0, Math.min(right, j[1]) - Math.max(left, j[0])), Math.max(0, Math.min(y0 + snap.leafWidth, j[3]) - Math.max(y0, j[2]))];
    maxError = Math.max(maxError, Math.abs(row.left[0] + row.left[2] - left), Math.abs(row.right[0] - right), ...row.light.map((x, n) => Math.abs(x - expected[n])));
  });
  check(maxError <= report.toleranceCm, '80 vector tips and 40 jaw-clipped bright rows match teaching coordinates', { maxError, phase: snap.phase });
}
async function shot(name) {
  await s.pause(120);
  const clip = await ev('(()=>{const r=document.querySelector(".ds-leaves-stage").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()');
  // Capture the existing compositor surface. Asking for a new virtual viewport
  // may discard a deliberately paused WebGL canvas during the screenshot.
  const result = await s.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const bytes = Buffer.from(result.data, 'base64');
  writeFileSync(join(out, name + (off ? '-off' : '') + '.png'), bytes);
  if (name === 'leaves-moving') return;
  const {width, data} = decodePng(bytes);
  let lit = 0;
  for(let y=Math.round(clip.y+clip.height*.25);y<clip.y+clip.height*.75;y++)
    for(let x=Math.round(clip.x+clip.width*.25);x<clip.x+clip.width*.75;x++){
      const i=4*(y*width+x);
      if (data[i]>165 && data[i+1]>85 && data[i]-data[i+2]>48) lit++;
    }
  check(lit>40,'visible opening on the paused '+name+' surface',{lit});
}
try {
  await s.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await ev('BL.go("machines-room");void 0'); await wait('!!BL.machlab?.roomState()');
  await wait('!document.documentElement.classList.contains("vt-page")');
  await ev('BL.machlab.roomSet({shape:"jaws",g:0,c:0,t:0});void 0'); await s.pause(200);
  const before = await room();
  const engines = await ev('BLStudioEngine.Engine.Instances.length');
  await ev(`(()=>{const d=document.createElement('dialog'); d.id='leaves-proof-dialog';d.style.cssText='padding:20px;width:840px;max-width:calc(100vw - 30px);background:#101923;border:1px solid #40505b;border-radius:15px';document.body.append(d);d.showModal();window.__leaves=BL.desktop.mountLeaves(d);})()`);
  await wait('__leaves.snapshot().ready || __leaves.snapshot().fallback');
  let snap = await snapshot();
  check(snap.fallback === off && snap.ready === !off, 'native renderer or accessible fallback selected', { ready: snap.ready, fallback: snap.fallback, failureReason: snap.failureReason });
  check(snap.source === 'illustration', 'jaw-only room explicitly labels illustration');
  const fit = await ev('(()=>{const r=document.querySelector(".ds-leaves").getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bottom:r.bottom,viewportHeight:innerHeight}})()');
  check(fit.top >= 0 && fit.bottom <= fit.viewportHeight && fit.width <= 920, 'close-up and existing controls fit 920x660 desktop', fit);
  const expected = await ev('Array.from(BL.machlab.room.aperture({...BL.machlab.roomState().room,shape:"target"}).leaves)');
  assert.deepEqual(snap.leaves, expected);
  check(true, 'illustration uses real room aperture with exact copied leaf positions');
  await shot('jaws-illustration');
  if (!off) {
    const png = decodePng(Buffer.from((await ev('document.querySelector(".ds-leaves canvas").toDataURL("image/png")')).split(',')[1], 'base64'));
    const colors = new Set(); for (let i = 0; i < png.data.length; i += 4) colors.add((png.data[i] >> 4) * 256 + (png.data[i + 1] >> 4) * 16 + (png.data[i + 2] >> 4));
    check(colors.size > 8, 'initial paused view contains rendered metal and aperture', { colorBins: colors.size });
    const maxError = Math.max(...snap.meshTips.map((x, i) => Math.abs(x - expected[i])));
    check(snap.meshTips.length === 80 && maxError <= report.toleranceCm, '80 rendered mesh tips match actual aperture in projected cm', { maxError, count: snap.meshTips.length });
    await s.pause(250); const idleFrames = (await snapshot()).frames; await s.pause(250);
    check((await snapshot()).frames === idleFrames, 'paused renderer has no continuous render loop', { frames: idleFrames });
    await ev('document.dispatchEvent(new Event("visibilitychange"))');
    check((await snapshot()).frames > idleFrames, 'visible-page change repaints paused 3D');
  } else {
    check(await ev('!document.querySelector(".ds-leaves-fallback").hidden && document.querySelector(".ds-leaves-fallback").textContent.includes("Jaw extent")'), 'fallback exposes useful readable geometry description');
    checkVector(snap);
  }
    await ev('__leaves.play()'); await s.pause(1250); snap = await snapshot();
    check(snap.playing && snap.phase > 0 && snap.phase < .95 && (off || snap.frames > 3), 'animation renders intermediate moving leaf geometry', { phase: snap.phase, frames: snap.frames });
    if (off) checkVector(snap);
    else { const error = Math.max(...snap.meshTips.map((x, i) => Math.abs(x - expected[i] * snap.phase)));
      check(error <= report.toleranceCm, 'intermediate rendered mesh tips follow local scrub fraction', { maxError: error }); }
    await shot('leaves-moving'); await ev('__leaves.pause()');
    const paused = await snapshot(); await s.pause(180);
    check((await snapshot()).phase === paused.phase, 'pause stops leaf positions');
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await ev('__leaves.play()'); await s.pause(100);
    snap = await snapshot(); check(!snap.playing && snap.phase === 1, 'reduced motion retains static open field');
    await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await s.click('.ds-leaves input'); await ev('document.querySelector(".ds-leaves input").focus()'); await s.key('Home', 'Home', 36);
    check((await snapshot()).phase === 0, 'keyboard scrub closes comparison', {phase:(await snapshot()).phase,focused:await ev('document.activeElement.outerHTML.slice(0,100)')});
    await s.key('End', 'End', 35); check((await snapshot()).phase === 1, 'keyboard scrub restores aperture');
  check((await room()) === before, 'mount, animation, scrub and reduced motion preserve room aperture and learner progress');
  await ev('BL.machlab.roomSet({shape:"target",g:37,c:22,t:-12});__leaves.refresh();void 0');
  snap = await snapshot(); const actual = await ev('Array.from(BL.machlab.roomState().ap.leaves)');
  assert.deepEqual(snap.leaves, actual); check(snap.source === 'current', 'refresh uses exact current target field at oblique room angles');
  if (off) checkVector(snap);
  await shot('current-target');
  for (const width of [400, 570, 1000]) {
    await ev('document.querySelector("#leaves-proof-dialog").style.width="' + width + 'px"'); await s.pause(150);
    check(await ev('document.querySelector(".ds-leaves").scrollWidth<=document.querySelector(".ds-leaves").clientWidth'), width + 'px view fits without horizontal overflow'); await shot('width-' + width);
  }
  await ev('__leaves.dispose();__leaves.dispose()');
  check((await snapshot()).disposed && await ev('!document.querySelector(".ds-leaves")'), 'idempotent disposal removes all view DOM');
  check(await ev('BLStudioEngine.Engine.Instances.length') === engines, 'disposal returns GPU engines to initial count');
  if (!off) {
    for (let i = 0; i < 3; i++) {
      await ev('window.__leaves=BL.desktop.mountLeaves(document.querySelector("#leaves-proof-dialog"))');
      await wait('__leaves.snapshot().ready');
      if (i === 2) {
        await ev('document.querySelector(".ds-leaves canvas").dispatchEvent(new Event("webglcontextlost",{cancelable:true}))');
        check((await snapshot()).fallback && await ev('BLStudioEngine.Engine.Instances.length') === engines, 'context loss releases GPU engine and displays readable fallback');
        checkVector(await snapshot());
        await ev('document.querySelector(".ds-leaves input").value="43";document.querySelector(".ds-leaves input").dispatchEvent(new Event("input"))');
        check((await snapshot()).phase === .43, 'lost-context fallback retains scrub control'); checkVector(await snapshot());
        await s.click('.ds-leaves button'); await s.pause(200);
        check((await snapshot()).playing, 'lost-context fallback animates using existing button');
        await ev('__leaves.pause()'); await shot('lost-context');
      }
      await ev('__leaves.dispose()');
    }
    check(await ev('BLStudioEngine.Engine.Instances.length') === engines, 'three repeated mounts release every GPU engine');
  }
  check(s.requests.length === 0, 'no remote requests', s.requests);
  check(s.errors.length === 0, 'no application or renderer exceptions', s.errors);
} finally {
  writeFileSync(join(out, 'report' + (off ? '-off' : '') + '.json'), JSON.stringify(report, null, 2)); await s.close();
}
