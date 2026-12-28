// Real standalone Edge -> Windows renderer compatibility and restart test.
// Only synthetic data and driver-created isolated profiles are used. The file
// picker is supplied by CDP; generated download Blobs are read with FileReader.
// Native Save/Open dialogs and the operating-system clipboard are not exercised.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch as desktop } from './driver.mjs';
import { launch as browser } from '../../tools/browser.mjs';

const lab = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(lab, 'local/desktop/progress');
const standalone = resolve(process.env.BL_PROGRESS_HTML || join(process.env.BL_STUDIO_WORK || join(lab,'local/desktop/build'), 'web/Beamline-Lab-desktop.html'));
mkdirSync(out, { recursive: true });
assert(existsSync(standalone), 'Assemble the desktop app first. Missing ' + standalone);
const evidence = { started: new Date().toISOString(), standalone, executable: process.env.BL_STUDIO_EXE || null,
  app: process.env.BL_STUDIO_APP || null, checkpoints: [], limitations: [
    'Native operating-system Save/Open dialogs and native IPC untested here: BL_HOST save or anchor download intercepted with FileReader; file input supplied through CDP.',
    'Clipboard write argument intercepted in the renderer; operating-system clipboard is untouched.',
    'The optional own-data fixture is the built-in synthetic breathing trace, not measured or patient data.'
  ] };
let current;
const wrap = s => ({ ...s, ev: s.ev || s.eval, wait: s.ev ? s.wait : s.waitFor,
  click: s.click ? async selector => {
    // Allow Chromium's offscreen hit-test surface to follow the scroll before
    // dispatching real pointer input (layout alone updates before this surface).
    await s.ev(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',behavior:'instant'});true`);
    await s.pause(150);
    return s.click(selector);
  } : (selector => s.eval(`document.querySelector(${JSON.stringify(selector)}).click();true`)),
  errorsNow: () => typeof s.errors === 'function' ? s.errors() : s.errors,
  pause: s.pause || s.wait });
async function go(s, route, selector) {
  await s.ev(`location.hash=${JSON.stringify('#' + route)};true`);
  await s.wait(`document.querySelector(${JSON.stringify(selector)})`);
  await s.wait("!document.querySelector('#view')?.inert");
  await s.pause(700);
}
async function input(s, selector, text) {
  await s.ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
}
const state = s => s.ev('BL.store.snapshot()');
const stable = st => Object.fromEntries(Object.entries(st).filter(([k]) => !['visits', 'recent', 'lastRoute', 'lastRun'].includes(k)));
async function checkpoint(s, name, extra = {}) {
  assert.deepEqual(s.errorsNow(), [], name + ': renderer errors');
  if (s.requests) assert.deepEqual(s.requests, [], name + ': external renderer requests');
  const result = { name, route: await s.ev('location.hash'), ...extra };
  evidence.checkpoints.push(result);
  const shot = await s.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(join(out, name + '.png'), Buffer.from(shot.data, 'base64'));
  writeFileSync(join(out, 'progress.json'), JSON.stringify(evidence, null, 2));
}
async function captureSave(s, name) {
  // Exercise the actual export click -> BL.save. The final native host or
  // anchor download is replaced before any dialog or external write occurs.
  await s.ev(`(()=>{window.__progressDownloads=[];const capture=(filename,data,transport)=>new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>{window.__progressDownloads.push({filename,text:reader.result,transport});resolve(true)};reader.readAsText(data instanceof Blob?data:new Blob([data]))});if(window.BL_HOST?.save){window.BL_HOST.save=(filename,data)=>capture(filename,data,'BL_HOST.save')}else if(!window.__progressAnchor){window.__progressAnchor=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download&&this.href.startsWith('blob:')){const filename=this.download;fetch(this.href).then(r=>r.blob()).then(blob=>capture(filename,blob,'anchor download'));return}return window.__progressAnchor.call(this)}}return true})()`);
  await s.click('#about-export-link');
  await s.wait('window.__progressDownloads.length===1');
  const download = await s.ev('__progressDownloads[0]');
  assert.match(download.filename, /\.json$/);
  const file = join(out, name + '.json');
  writeFileSync(file, download.text);
  const env = JSON.parse(download.text);
  evidence.exports ||= [];
  evidence.exports.push({ name, filename: download.filename, transport: download.transport, sha256: createHash('sha256').update(download.text).digest('hex'), bytes: Buffer.byteLength(download.text) });
  assert.equal(env.app, 'beamline-lab');
  assert.equal(env.format, 1);
  assert.equal(await s.ev(`BL.about.parseProgress(${JSON.stringify(download.text)}).ok`), true);
  return { ...download, file, env };
}
async function selectFile(s, file) {
  const { root } = await s.send('DOM.getDocument');
  const { nodeId } = await s.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#about-import-file' });
  await s.send('DOM.setFileInputFiles', { nodeId, files: [file] });
}
async function importFile(s, download, confirm = true) {
  await selectFile(s, download.file);
  await s.click('#about-import-file-go');
  await s.wait("document.querySelector('#about-import-confirm')");
  if (confirm) {
    await s.click('#about-import-confirm');
    await s.wait("document.querySelector('#about-progress-status')?.textContent.startsWith('Progress imported:')");
  }
}
async function answer(s) {
  await go(s, 'questions', '#go-ten');
  await s.click('#go-ten');
  await s.wait("document.querySelector('.opt')&&document.querySelector('#quiz-check')");
  await s.click('.opt');
  await s.click('#quiz-check');
  await s.wait("document.querySelector('#quiz-explain:not([hidden])')");
  const quiz = (await state(s)).quiz;
  assert(Object.values(quiz.seen).some(q => q.n > 0), 'An actual checked answer must be recorded');
  return quiz;
}
async function reopen(s, folder) {
  await s.close();
  current = wrap(await desktop({ profile: folder, width: 1440, height: 960 }));
  return current;
}
try {
  current = wrap(await browser({ width: 1440, height: 960 }));
  const edge = current;
  evidence.browser = edge.version;
  await edge.open(standalone);
  await edge.wait('window.BL?.started');
  const quiz = await answer(edge);
  await edge.click('#top-display');
  await edge.wait("document.querySelector('#disp-theme-light')");
  for (const id of ['disp-theme-light', 'disp-text-125', 'disp-contrast-more', 'side-motion-reduce']) await edge.click('#' + id);
  await edge.click('#disp-close');
  await go(edge, 'motion-own', '#mo-own-sample');
  await edge.click('#mo-own-sample');
  await edge.click('#mo-own-keep');
  const source = await state(edge);
  assert(source.owndata?.motion, 'Keep on this device stores the synthetic trace');
  const trace = JSON.parse(source.owndata.motion);
  assert.equal(trace.rows.length, 1200);
  assert.equal(trace.meta.sample, true);
  assert.equal(source.theme, 'light');
  assert.equal(source.text, '125');
  assert.equal(source.contrast, 'more');
  assert.equal(source.motion, 'reduce');
  await go(edge, 'about-progress', '#about-export-link');
  await input(edge, '#about-name', 'Desktop compatibility fixture');
  const defaultFile = await captureSave(edge, 'standalone-default');
  assert(!defaultFile.env.state.owndata, 'Default export excludes optional personal data');
  assert.equal(defaultFile.env.ownData, false);
  assert.deepEqual(defaultFile.env.state.quiz, quiz);
  assert.deepEqual((await state(edge)).owndata, source.owndata, 'Export filtering does not change the live copy');
  await edge.click('#about-export-own');
  const ownFile = await captureSave(edge, 'standalone-with-setup');
  assert.equal(ownFile.env.ownData, true);
  assert.deepEqual(ownFile.env.state.owndata, source.owndata);
  await checkpoint(edge, '01-standalone-export', { answeredIds: Object.keys(quiz.seen), optionalTraceRows: trace.rows.length, settings: { theme: source.theme, text: source.text, contrast: source.contrast, motion: source.motion } });
  await edge.close();

  current = wrap(await desktop({ width: 1440, height: 960 }));
  let s = current;
  const folder = s.folder;
  evidence.profile = folder;
  evidence.runtime = await s.send('Browser.getVersion');
  await go(s, 'about-progress', '#about-import-file');
  const initial = stable(await state(s));
  await selectFile(s, ownFile.file);
  await s.click('#about-look-file');
  await s.wait("document.querySelector('#about-import-preview')");
  assert.deepEqual(stable(await state(s)), initial, 'Look at file must preserve the current profile');
  await importFile(s, ownFile, false);
  await s.click('#about-import-cancel');
  assert.deepEqual(stable(await state(s)), initial, 'Cancel must preserve the current profile');
  await s.click('#ds-import-paste summary');
  await input(s, '#about-import-text', '{broken');
  await s.click('#about-import-text-go');
  await s.wait("document.querySelector('#about-import-error')");
  assert.deepEqual(stable(await state(s)), initial, 'Rejected import must preserve the current profile');
  await importFile(s, defaultFile);
  assert.deepEqual((await state(s)).quiz, quiz);
  assert(!(await state(s)).owndata, 'Importing default export does not invent optional setup');
  await importFile(s, ownFile);
  const imported = await state(s);
  for (const key of Object.keys(ownFile.env.state)) assert.deepEqual(imported[key], ownFile.env.state[key], 'Imported ' + key);
  assert.deepEqual(await s.ev("({theme:document.documentElement.dataset.theme,text:document.documentElement.dataset.text,contrast:document.documentElement.dataset.contrast,motion:document.documentElement.dataset.motion})"), { theme: 'light', text: '125', contrast: 'more', motion: 'reduce' }, 'Imported settings apply immediately');
  await checkpoint(s, '02-imported', { defaultExcludesSetup: true, explicitSetupCarryover: true, previewCancelAndMalformedPreserveState: true });
  s = await reopen(s, folder);
  for (const key of ['quiz', 'learner', 'owndata', 'theme', 'text', 'contrast', 'motion']) assert.deepEqual((await state(s))[key], imported[key], 'Restart preserves ' + key);
  await go(s, 'about-progress', '#about-export-link');
  await s.click('#about-export-own');
  const desktopFile = await captureSave(s, 'desktop-roundtrip');
  for (const key of Object.keys(ownFile.env.state)) assert.deepEqual(desktopFile.env.state[key], ownFile.env.state[key], 'Desktop export roundtrip ' + key);
  await checkpoint(s, '03-reopened-roundtrip', { recordCount: Object.keys(desktopFile.env.state).length });

  // Simulate quota failure only inside this throwaway renderer. No real profile,
  // OS clipboard, registry, permissions or network setting is modified.
  const persisted = await s.ev("localStorage.getItem('beamline-lab-v1')");
  await s.ev("window.__progressStorageSet=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Synthetic quota failure','QuotaExceededError')};true");
  await answer(s);
  const unsaved = await state(s);
  assert.notDeepEqual(unsaved.quiz, imported.quiz, 'Real checked answer changes in-memory progress');
  assert.equal(await s.ev('BL.store.ok()'), false);
  assert.equal(await s.ev("localStorage.getItem('beamline-lab-v1')"), persisted, 'Failed save must not overwrite persisted progress');
  await go(s, 'about-progress', '#about-export-link');
  await s.click('#about-export-show');
  const shown = await s.ev("document.querySelector('#about-export-text').value");
  assert.deepEqual(JSON.parse(shown).state.quiz, unsaved.quiz, 'Show text includes unsaved answer');
  await s.ev("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__progressCopied=text}}});true");
  await s.click('#about-export-copy');
  assert.equal(await s.ev('window.__progressCopied'), shown, 'Copy preserves the complete unsaved export text');
  const recovery = await captureSave(s, 'unsaved-recovery');
  assert.equal(recovery.text, shown, 'Save preserves the complete unsaved export text');
  await checkpoint(s, '04-unsaved-recovery', { storageOk: false, shownCopiedAndSavedEqual: true });
  s = await reopen(s, folder);
  assert.deepEqual((await state(s)).quiz, imported.quiz, 'Closing a quota-failed session retains the last persisted record');
  await go(s, 'about-progress', '#ds-import-paste');
  await s.click('#ds-import-paste summary');
  await input(s, '#about-import-text', recovery.text);
  await s.click('#about-import-text-go');
  await s.wait("document.querySelector('#about-import-confirm')");
  // Allow a small write such as "{}" but reject the new record. A
  // reset-then-save import would lose the original record here.
  const beforeImport = await s.ev("localStorage.getItem('beamline-lab-v1')");
  await s.ev(`window.__writes=[];
    window.__saveStorage=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='beamline-lab-v1'){
        window.__writes.push(value.length);
        if(value.length>2)throw new DOMException('Storage full','QuotaExceededError');
      }
      return window.__saveStorage.call(this,key,value);
    };true`);
  await s.click('#about-import-confirm');
  await s.wait("document.querySelector('#about-progress-status')?.textContent.includes('could not be saved')",5000);
  assert.equal(await s.ev("localStorage.getItem('beamline-lab-v1')"), beforeImport, 'Failed replacement retains original bytes');
  assert(await s.ev("window.__writes.length>0 && window.__writes.every(n=>n>2)"), 'Never wipe the previous record before an import');
  assert.deepEqual(await s.ev("BL.store.get('quiz')"),imported.quiz,'Failed replacement retains the open record');
  await s.ev("Storage.prototype.setItem=window.__saveStorage;true");
  await checkpoint(s,'05-import-denied',{ originalKept:true });
  await s.click('#about-import-confirm');
  assert.deepEqual((await state(s)).quiz, unsaved.quiz, 'Pasted recovery restores the unsaved answer');
  s = await reopen(s, folder);
  assert.deepEqual((await state(s)).quiz, unsaved.quiz, 'Recovered progress persists after a second close/reopen');
  for (const key of ['theme', 'text', 'contrast', 'motion']) assert.equal((await state(s))[key], imported[key], 'Recovery preserves setting ' + key);
  await go(s, 'about-progress', '#about-export-link');
  await checkpoint(s, '06-recovered-reopened', { recoveredQuiz: unsaved.quiz, externalRequests: s.requests });
  assert.deepEqual(s.requests, []);
  evidence.passed = true;
  evidence.finished = new Date().toISOString();
  console.log('Progress compatibility checks passed:', evidence.checkpoints.length, 'checkpoints;', out);
} catch (error) {
  evidence.passed = false;
  evidence.failure = error.stack;
  if (current) {
    evidence.failureState = await current.ev("({width:innerWidth,height:innerHeight,scrollY,route:location.hash,look:document.querySelector('#about-look-file')?.getBoundingClientRect().toJSON(),active:document.activeElement?.outerHTML.slice(0,180),dialogs:[...document.querySelectorAll('dialog[open]')].map(e=>e.id)})").catch(()=>null);
    const shot = await current.send('Page.captureScreenshot', {format:'png'}).catch(()=>null);
    if(shot) writeFileSync(join(out,'failure.png'),Buffer.from(shot.data,'base64'));
  }
  throw error;
} finally {
  await current?.close();
  writeFileSync(join(out, 'progress.json'), JSON.stringify(evidence, null, 2));
}
