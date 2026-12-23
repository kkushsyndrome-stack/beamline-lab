// The Motion setting (Follow the system, Reduce) and the Motion and margins lab keep their values apart.   node tools/t_motion_setting.mjs
// Up to 3.0.2 both used the key 'motion': opening the lab wiped the choice, and choosing wiped the lab's numbers. In a real browser:
//   1. Reduce is chosen, the lab is opened, the page loads again: Reduce still stands, and the lab's numbers are kept as well;
//   2. a store as 3.0.2 left it is put right on loading: the numbers move to 'motionLab', and the lost choice is read back;
//   3. damaged values open the lab with its defaults.
// Needs the built preview.html (node build.mjs) and Edge or Chrome; skipped without a browser. About 20 s. Prints the failures and a count.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url)), page = join(here, '..', 'preview.html');
let n = 0, fails = 0; const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + extra + ')' : '')); } };
let B; try { B = await import('./browser.mjs'); if (!B.findBrowser || !B.findBrowser()) throw new Error('no browser'); } catch (e) { console.log('SKIP  no browser: ' + e.message); process.exit(0); }
const S = await B.launch({ width: 1280, height: 860, dpr: 1 });
const now = async () => JSON.parse(await S.eval(`JSON.stringify((() => { const l = BL.store.get('motionLab', null), e = document.getElementById('mo-pSig'), i = e && (e.matches('input') ? e : e.querySelector('input')); return { set: BL.store.get('motion', null), attr: document.documentElement.getAttribute('data-motion'), reduced: !!BL.ui.reduced(), pSig: l && typeof l === 'object' ? l.pSig : null, letters: !!(l && l[0] !== undefined), shown: i ? +i.value : null }; })())`));
const keep = async (o) => { await S.eval(`(() => { const o = ${JSON.stringify(o)}; for (const k in o) BL.store.set(k, o[k]); BL.store.flush(); return true; })()`); };
const load = async route => { await S.open(page, route); await S.wait(700); };
try {
  await load('about'); await keep({ motion: 'reduce', motionLab: { pSig: 4.5 } });
  await load('motion-population'); await S.eval('BL.store.flush(); true'); const a = await now();
  ok(a.set === 'reduce' && a.attr === 'reduce' && a.reduced, 'Reduce still stands with the lab open', JSON.stringify(a));
  await load('motion'); await S.eval('BL.store.flush(); true'); await load('about'); const b = await now();
  ok(b.set === 'reduce' && b.attr === 'reduce' && b.reduced && typeof b.pSig === 'number', 'Reduce still stands after the lab and a reload, and the lab has kept its numbers', JSON.stringify(b));
  await keep({ motionLab: { pSig: 4.5 } }); await load('motion'); const c = await now();
  ok(c.shown === 4.5 && c.pSig === 4.5, 'the lab opens with the number it had', JSON.stringify(c));
  // the store of 3.0.2: the lab's numbers under the setting's key, the letters of the choice among them
  await load('about'); await keep({ motionLab: null, motion: { 0: 'r', 1: 'e', 2: 'd', 3: 'u', 4: 'c', 5: 'e', tab: 'pop', pSig: 4.5 } }); await load('about'); const d = await now();
  ok(d.set === 'reduce' && d.attr === 'reduce' && d.pSig === 4.5 && !d.letters, 'a store of 3.0.2: the lost Reduce is read back and the numbers move', JSON.stringify(d));
  await load('motion'); const e = await now(); ok(e.shown === 4.5 && e.set === 'reduce', 'a store of 3.0.2: the lab opens with its number', JSON.stringify(e));
  await load('about'); await keep({ motionLab: null, motion: { tab: 'pop', pSig: 3.5 } }); await load('about'); const f = await now();
  ok(f.set === 'system' && f.attr === 'system' && f.pSig === 3.5, 'a store of 3.0.2 without a choice: the setting follows the system', JSON.stringify(f));
  for (const bad of ['abc', 7, [1, 2], false]) { await load('about'); await keep({ motion: 'reduce', motionLab: bad }); await load('motion'); const g = await now(); ok(g.set === 'reduce' && g.shown === 2.5, 'damaged numbers (' + JSON.stringify(bad) + '): the lab opens with its defaults', JSON.stringify(g)); }
  const err = await S.errors(); ok(!err.length, 'no script error', JSON.stringify(err).slice(0, 200));
} finally { await S.close(); }
console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0);
