// A page that is left goes (in a real browser): nothing of it stays in memory.
//   Each route is opened and left again several times, with About between; after every visit the garbage is collected and the browser's own
//   counts are read (elements in memory and event listeners). The first visits fill what the program keeps on purpose (a run's last
//   result, drawn icons, fonts), so what counts is the growth from the second visit to the last: at most 60 elements and 10 listeners
//   a visit. What keeps a page is most often a listener on the document, the window or a list of the program that its page never
//   took off (ui.onLeave), or an observer that still observes (ui.onSize). To find the holder of a page that stays, take a heap
//   snapshot in the browser's own tools and look at what retains its #view.
//   node tools/t_v4_memory.mjs [--page <file or URL>] [--routes a,b,c | --all] [--visits 4]   (about 2 min; --all takes every simulator)
// Expected output: one line per failed check and a note with the largest growth, then "ok: all N checks" (exit 0) or "FAILED: k of N checks" (exit 1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './files.mjs';

let n = 0, bad = 0;
const ok = (c, msg, extra) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (extra !== undefined ? '   ' + extra : '')); } };
const argv = process.argv.slice(2), arg = k => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : ''; };
const page = arg('--page') || join(lab, 'beamline-lab.html'), visits = Math.max(3, +arg('--visits') || 4);
const NODES = 60, LISTENERS = 10;
let B = null;
try { const b = await import('./browser.mjs'); if (b.findBrowser()) B = b; } catch (e) { /* no browser module */ }
if (!B || (!/^https?:/i.test(page) && !existsSync(page))) { console.log('note: no Edge or Chrome (or no built page), so the memory of left pages was not checked'); process.exit(0); }

const s = await B.launch({ width: 1440, height: 900, dpr: 1 }), sleep = ms => new Promise(r => setTimeout(r, ms));
const counts = async () => { for (let i = 0; i < 2; i++) { await s.send('HeapProfiler.collectGarbage'); await sleep(120); } const d = await s.send('Memory.getDOMCounters'); return { nodes: d.nodes, listeners: d.jsEventListeners }; };
const go = async r => { await s.eval('BL.go(' + JSON.stringify(r) + ')'); await sleep(900); };
try {
  await s.send('HeapProfiler.enable'); await s.open(page, 'about');
  await s.eval("(() => { BL.store.reset(); BL.store.set('roleSkip', true); BL.store.set('tourDone', true); BL.store.set('tour', { done: true }); BL.store.set('navAll', true); BL.setRole('romp', true); BL.store.flush(); return true; })()");
  await s.open(page, 'about'); await sleep(800);
  let routes = arg('--routes') ? arg('--routes').split(',') : ['tank', 'linac', 'bench-pdd', 'tps', 'ct', 'mrphys-spins', 'machines-room', 'small', 'qa', 'xray', 'nm', 'questions', 'home'];
  if (argv.indexOf('--all') >= 0) routes = JSON.parse(await s.eval("JSON.stringify(Object.keys(BL.views).filter(k => BL.PRESETS && BL.PRESETS[k]))"));
  let most = { nodes: -1, r: '' };
  for (const r of routes) {
    await go(r); await go('about'); await go(r); await go('about');
    const a = await counts();
    for (let i = 2; i < visits + 1; i++) { await go(r); await go('about'); }
    const b = await counts(), k = visits - 1, dn = Math.round((b.nodes - a.nodes) / k), dl = Math.round((b.listeners - a.listeners) / k);
    if (dn > most.nodes) most = { nodes: dn, r: r };
    ok(dn <= NODES && dl <= LISTENERS, r + ': a visit leaves nothing behind (at most ' + NODES + ' elements and ' + LISTENERS + ' listeners)', dn + ' elements and ' + dl + ' listeners stay after each visit');
  }
  console.log('note: the most that stays after a visit is ' + most.nodes + ' elements (' + most.r + ')');
  const e = s.errors().filter(t => !/favicon\.ico/.test(String(t))); ok(!e.length, 'no page error', e.slice(0, 2).join(' | '));
} catch (e) { ok(false, 'the visits ran', String(e).slice(0, 300)); } finally { await s.close(); }
console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' checks' : 'ok: all ' + n + ' checks');
process.exit(bad ? 1 : 0);
