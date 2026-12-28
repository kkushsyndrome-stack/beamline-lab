// Installed renderer checks. Use an isolated assembled app via BL_STUDIO_APP.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch,local } from './driver.mjs';
const out = resolve(local,'learning/proof');
mkdirSync(out, { recursive: true });
const s = await launch({ width: 1440, height: 960 });
const evidence = [];
async function snapshot(name) {
  const info = await s.ev(`({ route: BL.route(), width: innerWidth,
    text: document.documentElement.dataset.text || '100', theme: document.documentElement.dataset.theme,
    scrollWidth: document.documentElement.scrollWidth,
    viewTop: document.querySelector('#view').getBoundingClientRect().top,
    headings: [...document.querySelectorAll('#view h1')].map(x=>x.textContent),
    clipped: [...document.querySelectorAll('#view .item-title, #view .item-text, #view .q-stem, #view .rd-title, #view .study-jumps .btn')]
      .filter(x=>x.getClientRects().length && (x.scrollWidth>x.clientWidth+2 || (/hidden|clip/.test(getComputedStyle(x).overflowY) && x.scrollHeight>x.clientHeight+2)))
      .map(x=>({text:x.textContent.slice(0,90),w:x.clientWidth,sw:x.scrollWidth,h:x.clientHeight,sh:x.scrollHeight})) })`);
  assert(info.scrollWidth <= info.width + 2, name + ': page overflow');
  assert(info.viewTop < 120, name + ': main content starts below the application bar');
  assert.deepEqual(info.clipped, [], name + ': clipped study text');
  evidence.push({ name, ...info });
  const shot = await s.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(resolve(out, name + '.png'), Buffer.from(shot.data, 'base64'));
}
async function go(route, selector) {
  await s.ev(`BL.go(${JSON.stringify(route)}); true`);
  await s.wait(`document.querySelector(${JSON.stringify(selector)})`);
  await s.pause(300);
}
try {
  await s.ev("document.documentElement.dataset.theme='dark'; true");
  await go('questions', '.study-jumps');
  assert.equal(await s.ev("document.querySelectorAll('.study-jumps button').length"), 5);
  assert.equal(await s.ev("document.querySelector('#study-review-help').open"), false);
  await s.click('#study-review-help > summary');
  assert.equal(await s.ev("document.querySelector('#study-review-help').open"), true);
  await s.ev("document.querySelector('#study-review-help > summary').focus(); true");
  await s.key('Enter', 'Enter', 13);
  assert.equal(await s.ev("document.querySelector('#study-review-help').open"), false);
  const hash = await s.ev('location.hash');
  await s.click('.study-jumps button[aria-controls="quiz-papers"]');
  assert.equal(await s.ev('location.hash'), hash);
  assert.equal(await s.ev("document.activeElement.id"), 'quiz-papers-h');
  await s.ev('scrollTo(0,0)');
  await snapshot('questions-1440');
  await s.click('#go-ten');
  await s.wait("document.querySelector('.q-stem')");
  await snapshot('question-1440');
  await s.click('.opt');
  await s.click('#quiz-check');
  await s.wait("document.querySelector('#quiz-explain:not([hidden])')");
  assert.equal(await s.ev("!!document.querySelector('#quiz-explain').closest('details')"), false);
  await snapshot('question-feedback-1440');
  await go('module-photons', '#mod-title');
  await snapshot('lesson-1440');
  const tutorial = await s.ev('BL.TUTORIALS[0].id');
  await go('tutorial-' + tutorial, '#tut-page');
  await snapshot('tutorial-1440');
  await go('tutorials', '#tut-list');
  await snapshot('tutorials-1440');
  await go('questions', '.study-jumps');
  await s.click('#quiz-paper-2 > summary');
  await s.click('#go-paper-abr1');
  await s.wait("document.querySelector('#paper-clock')");
  await snapshot('examination-1440');
  for (const [role, paper] of [['dimp', 'quiz-paper-d1'], ['hp', 'quiz-paper-h1']]) {
    await s.ev(`BL.setRole(${JSON.stringify(role)}, false); BL.go('questions'); true`);
    await s.wait(`document.querySelector('#${paper}')`);
    assert.equal(await s.ev('BL.role()'), role);
    assert.equal(await s.ev("!!document.querySelector('#quiz-paper-1')"), false);
    evidence.push({ name: role + '-paper-filter', role, paper });
  }
  await s.ev("BL.setRole(null, true); true");
  await s.size(960, 800);
  await s.ev("document.documentElement.dataset.text='150'; document.documentElement.dataset.theme='light'; true");
  for (const [route, selector, name] of [['questions', '.study-jumps', 'questions-960-light-large'], ['module-photons', '#mod-title', 'lesson-960-light-large'], ['tutorial-' + tutorial, '#tut-page', 'tutorial-960-light-large']]) {
    await go(route, selector);
    await snapshot(name);
  }
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.requests, []);
  writeFileSync(resolve(out, 'study.json'), JSON.stringify({ evidence, errors: s.errors, externalRequests: s.requests }, null, 2));
  console.log('Study checks passed:', evidence.length, 'checkpoints;', out);
} finally { await s.close(); }
