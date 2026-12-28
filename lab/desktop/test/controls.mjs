// Real installed workbench interactions. launch() creates an isolated profile.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, local } from './driver.mjs';

const out = resolve(local, 'controls');
mkdirSync(out, { recursive: true });
const report = { started: new Date().toISOString(), executable: process.env.BL_STUDIO_EXE || null, checks: [], failures: [] };
const s = await launch({ width: 1366, height: 768 });
const { click, key, wait, ev, pause, size, shot } = s;
const record = async (name, value) => { report.checks.push({ name, value }); };
const image = name => shot(join('..', 'controls', name + '.png'));
const visible = selector => `(()=>{const e=document.querySelector(${JSON.stringify(selector)});return !!e&&!e.hidden&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'})()`;
const route = name => `document.documentElement.dataset.route===${JSON.stringify(name)}&&!document.documentElement.classList.contains('vt-page')`;
// On hardware, the newly visible CT pane starts Studio on intersection. Its
// initial "off" is transient. On a software renderer Classic is the default.
async function waitForFirstView(id) {
  await wait(`(()=>{const v=BL.gl.views.find(x=>x.el.id===${JSON.stringify(id)});
    return v&&v.canvas.clientWidth&&v.el.dataset.studio===(BL.studio.software(v.gl)||BL.gl.basic?'off':'on');
  })()`,45000);
}
async function firstRow(sizeName) {
  const first = await ev("(()=>{const rail=document.querySelector('#ct .wb-rail');const head=rail?.querySelector('.wb-rail-head');return {railVisible:!!rail&&getComputedStyle(rail).display!=='none'&&!rail.hidden,head:head?.innerText.trim(),viewport:{width:innerWidth,height:innerHeight}}})()");
  const row = await ev("(()=>{const e=document.querySelector('#ct .wb-toolbar'),r=e?.getBoundingClientRect(),h=document.querySelector('#ct .wb-rail-head')?.getBoundingClientRect();return {toolbar:e?.innerText.trim().slice(0,140),toolbarRect:r&&{top:r.top,bottom:r.bottom,height:r.height},railHeadRect:h&&{top:h.top,bottom:h.bottom,height:h.height}}})()");
  assert(first.railVisible && row.toolbarRect?.height > 0 && row.toolbarRect.top >= 0 && row.toolbarRect.bottom <= first.viewport.height,
    `CT first toolbar row is not visible at ${sizeName}: ${JSON.stringify({ ...first, ...row })}`);
  assert(row.railHeadRect?.height > 0 && row.railHeadRect.top >= 0 && row.railHeadRect.bottom <= first.viewport.height,
    `Controls heading is not visible at ${sizeName}: ${JSON.stringify({ ...first, ...row })}`);
  await record('first workbench row at ' + sizeName, { ...first, ...row });
  await image('controls-' + sizeName);
}
try {
  await wait("document.querySelectorAll('.ds-tile').length===8");
  await click('#ds-nav-labs');
  await wait("BL.route().name==='labs'");
  await click("a[href='#labs-all']");
  await wait("BL.route().name==='labs'&&BL.route().arg==='all'");
  await click("#ds-matches .ds-row a[href='#ct']");
  await wait(route('ct'));
  await wait("document.querySelector('#ct-studio-topic')?.options.length>=2");
  await wait(visible('#ct-image'));

  // Enter opens Controls and moves focus into its first real rail field. Escape
  // from there must close the rail and restore focus to the Controls button.
  const controls = '#ct-studio-controls';
  await click(controls);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='true'");
  await click(controls);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='false'&&document.activeElement?.id==='ct-studio-controls'");
  await key('Enter', 'Enter', 13);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='true'&&document.activeElement?.id!=='ct-studio-controls'");
  const focus = await ev("document.activeElement?.id");
  assert(focus && await ev("document.querySelector('#ct').classList.contains('desktop-controls-open')"), 'Keyboard activation did not open Controls and enter the rail');
  await key('Escape', 'Escape', 27);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='false'&&document.activeElement?.id==='ct-studio-controls'");
  await record('Controls keyboard activation and Escape recovery', { openedByEnter: true, focusAfterEscape: await ev('document.activeElement.id') });

  // The native topic picker changes the actual CT topic through keyboard input.
  await click('#ct-studio-topic');
  await key('ArrowDown', 'ArrowDown', 40);
  await key('Enter', 'Enter', 13);
  await wait("document.querySelector('#ct-tab-quality')?.getAttribute('aria-selected')==='true'");
  await record('CT topic selection', await ev("({selected:document.querySelector('#ct-studio-topic').value,tab:document.querySelector('#ct-tab-quality')?.getAttribute('aria-selected')})"));
  await click('#ct-studio-topic');
  await key('ArrowUp', 'ArrowUp', 38);
  await key('Enter', 'Enter', 13);
  await wait("document.querySelector('#ct-tab-setup')?.getAttribute('aria-selected')==='true'");
  await wait(visible('#ct-image'));

  // Results opens analysis, then its separate disclosure exposes the model.
  assert.equal(await ev(visible('#ct-studio-results')), true, 'Results button must be visible on CT');
  await click('#ct-studio-results');
  await wait("document.querySelector('#ct-studio-analysis')?.open===true");
  // The narrow toolbar folds this action into its real Tools menu.
  await click('#ct-more');
  await wait("document.querySelector('#ct-studio-model-open-folded')");
  await click('#ct-studio-model-open-folded');
  await wait("document.querySelector('#ct-studio-model')?.open===true");
  await record('Results and Model disclosures', await ev("({results:!!document.querySelector('#ct-studio-results')&&!document.querySelector('#ct-studio-results').hidden,analysis:document.querySelector('#ct-studio-analysis').open,model:document.querySelector('#ct-studio-model').open})"));

  // Select one pane through the visible layout control and verify Tools occurs once.
  await click('#ct-more');
  await wait("document.querySelector('#ct-pane-layout-single-folded')");
  await click('#ct-pane-layout-single-folded');
  await wait("document.querySelector('#ct-pane-layout-single-folded')===null");
  const single = await ev("(()=>({visible:[...document.querySelectorAll('#ct .wb-pane')].filter(e=>!e.hidden&&e.getClientRects().length).map(e=>e.id),tools:[...document.querySelectorAll('#ct button')].filter(e=>(e.innerText||'').trim()==='Tools').map(e=>e.id)}))()");
  assert.equal(single.visible.length, 1, 'Single pane layout must show exactly one picture pane');
  assert.equal(single.tools.length, 1, 'Single pane layout must show one Tools button');
  await record('Single pane Tools button', single);

  // Room -> volume -> room, with the actual Studio buttons and persisted state.
  await click('#ct-pane-switch-4');
  await waitForFirstView('ct-room-view');
  await click('#ct-room-views');
  await wait("document.querySelector('#ct-room-views-menu')");
  assert.equal(await ev("document.querySelector('#ct-room-views-menu [data-preset=front]')?.innerText.trim()"), 'Front', 'View menu must expose a real viewpoint button');
  await click('#ct-room-views-menu [data-preset=front]');
  await wait("!document.querySelector('#ct-room-views-menu')");
  await click('#ct-room-views');
  await wait("document.querySelector('#ct-room-zoom-in-choice')");
  await click('#ct-room-zoom-in-choice');
  await wait("!document.querySelector('#ct-room-views-menu')");
  await click('#ct-room-views');
  await wait("document.querySelector('#ct-room-labels-choice')");
  await click('#ct-room-labels-choice');
  await wait("document.querySelector('#ct-room-labels')?.getAttribute('aria-pressed')==='true'");
  await click('#ct-room-views');
  await wait("document.querySelector('#ct-room-views-menu #ct-room-labels-choice')?.getAttribute('aria-checked')==='true'");
  await click('#ct-room-labels-choice');
  await wait("document.querySelector('#ct-room-labels')?.getAttribute('aria-pressed')==='false'");
  await click('#ct-room-views');
  await wait("document.querySelector('#ct-room-studio-choice')");
  const roomBefore = await ev("document.querySelector('#ct-room-view').dataset.studio");
  const roomMenuState = await ev("document.querySelector('#ct-room-studio-choice').getAttribute('aria-checked')");
  assert.equal(roomMenuState, roomBefore === 'on' ? 'true' : 'false', 'Room Studio state must be represented by the View menu');
  await click('#ct-room-studio-choice');
  const roomState = roomBefore === 'on' ? 'off' : 'on';
  await wait(`document.querySelector('#ct-room-view')?.dataset.studio===${JSON.stringify(roomState)}`);
  await click('#ct-pane-switch-3');
  await waitForFirstView('ct-3d-view');
  await click('#ct-3d-views');
  await wait("document.querySelector('#ct-volume-studio-choice')");
  const volumeBefore = await ev("document.querySelector('#ct-3d-view').dataset.studio");
  assert.equal(await ev("document.querySelector('#ct-volume-studio-choice').getAttribute('aria-checked')"), volumeBefore === 'on' ? 'true' : 'false');
  await click('#ct-volume-studio-choice');
  const volumeState = volumeBefore === 'on' ? 'off' : 'on';
  await wait(`document.querySelector('#ct-3d-view')?.dataset.studio===${JSON.stringify(volumeState)}`);
  await click('#ct-pane-switch-4');
  await wait(`!document.querySelector('#ct-pane-room')?.hidden&&document.querySelector('#ct-room-view')?.dataset.studio===${JSON.stringify(roomState)}`);
  await click('#ct-pane-switch-3');
  await wait(`!document.querySelector('#ct-pane-volume')?.hidden&&document.querySelector('#ct-3d-view')?.dataset.studio===${JSON.stringify(volumeState)}`);
  await record('CT room, volume, room Studio state', await ev("({room:document.querySelector('#ct-room-view')?.dataset.studio,volume:document.querySelector('#ct-3d-view')?.dataset.studio,labels:document.querySelector('#ct-room-labels-choice')?.getAttribute('aria-checked')})"));

  // Full-window focus is entered and left by the physical F/Escape keys.
  await click('#ct-pane-switch-4');
  await wait("!document.querySelector('#ct-pane-room')?.hidden");
  await click('#ct-room-view');
  await key('f', 'KeyF', 70);
  await wait("document.documentElement.dataset.focus==='stage'");
  const focused = await ev("(()=>{const r=document.querySelector('#ct-room-view').getBoundingClientRect();return {focus:document.documentElement.dataset.focus,top:r.top,bottom:r.bottom,height:innerHeight}})()");
  assert(focused.top >= 0 && focused.bottom <= focused.height, 'Focused room view is outside the top and bottom of the work area');
  await key('Escape', 'Escape', 27);
  await wait("document.documentElement.dataset.focus!=='stage'");
  await record('F and Escape focus recovery', focused);

  // Check the first visible Controls row at both requested window sizes.
  await size(1366, 768);
  await click(controls);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='true'");
  await firstRow('1366x768');
  await click(controls);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='false'");
  await size(920, 660);
  await click(controls);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='true'");
  await firstRow('920x660');
  await click(controls);
  await wait("document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded')==='false'");

  assert.deepEqual(s.errors, [], 'Renderer errors');
  assert.deepEqual(s.requests, [], 'External network requests');
  report.passed = true;
} catch (e) {
  report.passed = false;
  const state = await ev("(()=>({route:location.hash,title:document.title,width:innerWidth,height:innerHeight,active:document.activeElement?.outerHTML?.slice(0,240),openMenus:[...document.querySelectorAll('[role=menu]')].map(x=>x.id),controls:document.querySelector('#ct-studio-controls')?.getAttribute('aria-expanded'),panes:[...document.querySelectorAll('#ct .wb-pane')].map(x=>[x.id,x.hidden]),studio:[...document.querySelectorAll('#ct [data-studio]')].map(x=>[x.id,x.dataset.studio]),errors:BL.errors?.slice(-5).map(x=>x.message||String(x))}))()").catch(() => null);
  report.failures.push({ error: String(e?.stack || e), state, driverErrors: [...s.errors], external: [...s.requests], logs: s.logs() });
  await image('failure').catch(() => {});
  throw e;
} finally {
  report.finished = new Date().toISOString();
  report.driverErrors = [...s.errors];
  report.warnings = [...s.messages];
  report.external = [...s.requests];
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  await s.close();
}
console.log('PASS installed Controls, CT topics, Results, View menu, Studio switching, focus recovery, and first-row visibility at 1366x768 and 920x660');
