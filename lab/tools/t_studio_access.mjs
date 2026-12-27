// Search and direct links must open the actual views, without a second navigation.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, findBrowser } from './browser.mjs';
import { lab } from './files.mjs';

const arg = process.argv.indexOf('--page');
const file = resolve(arg === -1 ? resolve(lab, 'Beamline-Lab-desktop.html') : process.argv[arg + 1]);
if (!findBrowser()) { console.log('skip  Studio access needs Edge or Chrome (set BL_BROWSER)'); process.exit(0); }
assert(existsSync(file), 'Build the page before running the Studio access test');
const s = await launch({ width: 1280, height: 940, dpr: 1, graphics: process.argv.includes('--software') ? 'software' : undefined });
const ev = source => s.eval(source), wait = (source, ms = 45000) => s.waitFor(source, ms);
const checkErrors = () => assert.deepEqual(s.errors(), []);
const shortcuts = {
  room: ['machines-room', 'machines-3d'],
  scanner: ['ct-thorax', 'ct-room-view'],
  tracks: ['particles-tracks', 'pt-tr-view'],
  detector: ['tank', 'tank-studio']
};
async function openSearch(id) {
  await ev("BL.ui.palette.open('Studio'); true");
  await wait("document.querySelectorAll('.cmdk-opt[data-route^=action-studio-]').length===4");
  const target = '.cmdk-opt[data-route=action-studio-' + id + ']';
  await ev('document.querySelector(' + JSON.stringify(target) + ').click();true');
  await wait('!BL.ui.palette.isOpen()');
}
async function checkView(id) {
  const [route, name] = shortcuts[id];
  await wait("location.hash==='#" + route + "'");
  if (id === 'detector') {
    await wait("document.getElementById('tank-studio')?.open && BL.tankStudio.snapshot()?.ready");
  } else {
    await wait("document.getElementById('" + name + "')?.dataset.renderer==='studio'");
    assert(await ev("document.getElementById('" + name + "').getBoundingClientRect().width > 100"), id + ' is visible');
  }
  assert.equal(await ev("window.BLStudioEngine.Engine.Instances.length"), 1, id + ' has one supplementary engine');
  checkErrors();
}
try {
  await s.send('Network.enable');
  await s.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await s.open(file, 'about');
  await ev("BL.store.set('tourDone',true); BL.setRole('romp',true); true");
  assert.equal(await ev("typeof window.BLStudioEngine"), 'undefined', 'ordinary pages leave the library compressed');
  for (const id of Object.keys(shortcuts)) {
    await openSearch(id);
    await checkView(id);
    console.log('ok    Search opens ' + id + ' offline');
    if (id === 'room') {
      await ev("BL.machlab.roomSet({g:47,c:11});window.__sameRoom=BL.gl.views[0];document.getElementById('machines-room-studio').click();true");
      await wait("__sameRoom.el.dataset.studio==='off'");
      await openSearch(id);
      await checkView(id);
      assert(await ev('BL.gl.views[0]===__sameRoom && BL.machlab.roomState().room.g===47 && BL.machlab.roomState().room.c===11'));
      console.log('ok    the current room and edited angles survive the shortcut');
    }
    if (id === 'detector') {
      await ev('BL.tankStudio.close();true');
      await wait("!document.getElementById('tank-studio') && BLStudioEngine.Engine.Instances.length===0");
    }
  }
  // The scanner and detector need a pane switch or a dialog after loading.
  // Direct links make those choices once and respect subsequent navigation.
  for (const id of ['scanner', 'detector']) {
    await s.open(file + '?studio', shortcuts[id][0]);
    await checkView(id);
    if (id === 'detector') await ev('BL.tankStudio.close();true');
    await ev("BL.go('about');true");
    await wait("!BL.gl.views.length && BLStudioEngine.Engine.Instances.length===0");
    await s.wait(260);
    checkErrors();
    console.log('ok    direct link to ' + id + ' and clean exit');
  }
  // Exercise the hardware lighting path even on a virtual runner. Only its
  // preference decision is forced. The browser still compiles the shaders.
  await s.open(file, 'about');
  await ev("BL.studio.software=()=>false; BL.go('ct-thorax'); true");
  await wait('BL.ct.state()?.room3d && !BL.ct.state().job && BL.ct.state().img', 120000);
  assert(await ev("!window.BLStudioEngine && BL.ct.state().room3d.v.el.dataset.studio==='off'"), 'hidden scanner allocates no engine');
  await ev("BL.ct.showRoom(); true");
  await checkView('scanner');
  assert(await ev('BLStudioEngine.Engine.LastCreatedScene.lights.some(l=>!!l.getShadowGenerator?.())'), 'directional shadow map is active');
  await ev("BL.go('about');true");
  await wait("!BL.gl.views.length && BLStudioEngine.Engine.Instances.length===0");
  console.log('ok    hidden CT room waits, visible room activates automatically with a shadow map');
  checkErrors();
  await s.open(file + '?glbasic', 'machines-room');
  await wait('BL.gl.views[0]?.studio && BL.gl.views[0].stats().frames>0');
  await s.wait(260);
  assert(await ev("BL.gl.basic && !window.BLStudioEngine && BL.gl.views[0].el.dataset.studio==='off'"));
  console.log('ok    the basic graphics option starts in Classic');
  assert.deepEqual(await ev("performance.getEntriesByType('resource').filter(e=>/^https?:/i.test(e.name)).map(e=>e.name)"), []);
  checkErrors();
  console.log('Studio search and direct links passed');
} finally { await s.close(); }
