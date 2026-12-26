// Survey display regressions through a built offline page and the real canvas renderer.
// node tools/t_hpfield_display.mjs <built-page> <screenshot-folder>
import { launch, findBrowser } from './browser.mjs';
import { lab } from './files.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
const page = resolve(process.argv[2] || join(lab, 'beamline-lab.html')), out = process.argv[3];
// The Windows browser group requires a browser before it launches this suite.
if (!findBrowser()) { console.log('skip: no Edge or Chrome for the canvas display checks'); process.exit(0); }
if (out) mkdirSync(out, { recursive: true });
let checks = 0;
const check = (value, label) => { checks++; if (!value) throw new Error(label); console.log('ok ' + label); };
for (const width of [1440, 375]) {
  const b = await launch({ width, height: width === 375 ? 812 : 900 });
  try {
    await b.open(page, 'hpfield-spectrum');
    await b.eval(`(() => {
      window.surveyTexts = []; window.surveySpecs = [];
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(t, ...args) { window.surveyTexts.push(String(t)); return fill.call(this, t, ...args); };
      const set = BL.Chart.prototype.set;
      BL.Chart.prototype.set = function(s) { window.surveySpecs.push(s); return set.call(this, s); };
    })()`);
    for (const route of ['spectrum', 'task', 'filter', 'currie', 'times', 'wipe', 'alpha-probe', 'gm-bare']) {
      await b.eval(`window.surveyTexts = []; window.surveySpecs = []; BL.go('hpfield-${route}')`);
      await b.wait(400);
      const got = await b.eval(`(() => {
        const root = document.querySelector('#hpf-wb'), p = BL.hpfield.page();
        return { text: root.innerText, raw: root.textContent, subs: [...root.querySelectorAll('sub')].map(x => x.textContent),
          canvas: window.surveyTexts, specs: window.surveySpecs, errors: BL.loadErrors,
          peaks: p.peaks ? p.peaks.map(x => ({ E: x.E, label: BL.hpfield.readingOf(x) })) : null,
          wide: document.documentElement.scrollWidth > innerWidth + 1 };
      })()`);
      check(!got.wide, `${width} ${route}: no horizontal overflow`);
      check(!got.errors.length, `${width} ${route}: no load errors`);
      check(!/\b(?:L_C|L_D|t_sample|t_background|R_g|R_b|f_r|A_wipe)\b/.test(got.raw), `${width} ${route}: no raw underscore symbols`);
      if (route === 'spectrum') {
        check(got.canvas.includes('10⁴') && !got.canvas.some(t => /^1e\+?\d+$/.test(t)), `${width} spectrum: shared superscript log ticks`);
        check(!got.peaks.some(p => /Ir-192/.test(p.label)), `${width} spectrum: Cs/Co sample never labelled Ir-192`);
        const strong = await b.eval(`(() => {
          for (const [id, value] of [['hpf-sp-t', '7200'], ['hpf-sp-dist', '2']]) {
            const input = document.getElementById(id); input.value = value; input.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return BL.hpfield.page().peaks.map(x => ({ E: x.E, label: BL.hpfield.readingOf(x) }));
        })()`);
        check(strong.some(p => Math.abs(p.E - .310) < .004 && /double-escape/.test(p.label)), `${width} high-count spectrum: 310 keV is a double escape`);
        check(!strong.some(p => /Ir-192/.test(p.label)), `${width} high-count spectrum: no absent Ir-192`);
        check(strong.some(p => p.E > .180 && p.E < .195 && /backscatter/.test(p.label)) && strong.some(p => p.E > .208 && p.E < .225 && /backscatter/.test(p.label)), `${width} high-count spectrum: both broad backscatter bumps are reported`);
      }
      if (route === 'task') check(got.specs.some(s => s.x.whole && s.series[0].pts.length === 5), `${width} task: five strategies with integer ticks`);
      if (route === 'filter') {
        const s = got.specs.at(-1), peak = Math.max(...s.series[0].pts.map(p => p[1]));
        check(s.series.length === 1 && peak > 0 && /Saturation/.test(got.text), `${width} filter: activity sets the scale and saturation is stated`);
      }
      if (route === 'currie' || route === 'wipe') check(got.subs.includes('C') && got.subs.includes('D'), `${width} ${route}: threshold symbols use real subscripts`);
      if (route === 'alpha-probe') check(got.raw.includes('Alpha probe, 100 cm²'), `${width} alpha: square centimetres in the catalogue`);
      if (out) await b.screenshot(join(out, `${width}-${route}.png`));
      if (route === 'spectrum') {
        const table = await b.eval(`(() => {
          const t = document.querySelector('#hpf-sp-table'); t.scrollIntoView({ block: 'start' });
          return { text: t.textContent, wide: document.documentElement.scrollWidth > innerWidth + 1 };
        })()`);
        check(!table.wide && /double-escape peak/.test(table.text), `${width} spectrum: long escape identification stays in the table`);
        if (out) await b.screenshot(join(out, `${width}-spectrum-table.png`));
      }
    }
    check(!(await b.errors()).length, `${width}: no browser errors`);
  } finally { await b.close(); }
}
console.log(`all ${checks} checks passed`);
