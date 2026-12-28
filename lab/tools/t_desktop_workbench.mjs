// Desktop-only workbench regression and real-browser layout checks.
// node lab/tools/t_desktop_workbench.mjs [--page <isolated built desktop html>] [--cpu-rate 6]
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { lab } from './files.mjs';
import { launch, findBrowser } from './browser.mjs';
const output = join(lab, 'local', 'desktop', 'workbench');
mkdirSync(output, { recursive: true });
const arg = process.argv.indexOf('--page');
const source = arg >= 0 ? resolve(process.argv[arg + 1]) : join(lab, 'Beamline-Lab-desktop.html');
const cpuArg = process.argv.indexOf('--cpu-rate');
const cpuRate = cpuArg >= 0 ? Number(process.argv[cpuArg + 1]) : 1;
assert.ok(Number.isFinite(cpuRate) && cpuRate >= 1, '--cpu-rate must be a number >= 1');
let checks = 0;
const check = (condition, name) => { checks++; assert.ok(condition, name); };
if (!process.argv.includes('--no-browser') && findBrowser() && existsSync(source)) {
  const fixture = join(output, 'workbench-test.html');
  writeFileSync(fixture, readFileSync(source, 'utf8').replace(/<html\b/, '<html data-desktop="studio"'));
  const S = await launch({ width: 1440, height: 900, graphics: 'software' });
  await S.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  const report = [];
  try {
    for (const route of ['machines-room', 'ct-thorax', 'particles-tracks', 'tps-opposed', 'tank', 'bench', ...(process.argv.includes('--skip-mr') ? [] : ['mrphys-spins'])]) {
      await S.open(fixture, route); await S.setTheme('dark');
      await S.waitFor('!!BL.ui.workbenchNow()?.wb.root.classList.contains("desktop-workbench")');
      await S.eval('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      check(await S.eval('!!BL.ui.workbenchNow()?.wb.root.classList.contains("desktop-workbench")'), route + ': desktop presentation attached');
      const r = JSON.parse(await S.eval(`JSON.stringify((() => { const W = BL.ui.workbenchNow().wb, r = W.stageEl.getBoundingClientRect(); return { route: location.hash, width: r.width, height: r.height, rail: W.railEl.getClientRects().length, overflow: document.documentElement.scrollWidth - innerWidth, safety: W.stageEl.textContent.includes('Not for clinical use'), analysis: !!W.root.querySelector('.desktop-analysis'), errors: window.BL_LOAD_ERRORS || [] }; })())`));
      check(r.width > 900 && r.height > 300, route + ': large visualization');
      check(r.rail === 0 && r.overflow <= 2, route + ': unobstructed stage with no horizontal page overflow');
      check(r.safety && r.analysis && !r.errors.length, route + ': safety and analysis retained, no load errors');
      check((await S.errors()).length === 0, route + ': no browser errors');
      const controls = await S.eval('(() => { const W = BL.ui.workbenchNow().wb; return { offered: !W.root.querySelector(".desktop-controls-button").hidden, populated: !W.railEl.hidden && W.railEl.style.display !== "none" && W.rail.children.length > 0 }; })()');
      check(controls.offered && controls.populated, route + ': Controls is present for this populated dock');
      await S.eval('document.querySelector(".desktop-controls-button").click()');
      await S.waitFor('BL.ui.workbenchNow().wb.railEl.getClientRects().length > 0');
      check(await S.eval('document.querySelector(".desktop-controls-button").getAttribute("aria-expanded") === "true"'), route + ': Controls opens original dock');
      if (route === 'tank') await S.screenshot(join(output, 'tank-controls.png'));
      await S.eval('document.querySelector(".desktop-controls-close").click()');
      check(await S.eval('document.activeElement.classList.contains("desktop-controls-button")'), route + ': closing controls returns focus');
      await S.screenshot(join(output, route + '.png'));
      report.push(r);
    }
    await S.open(fixture, 'tank'); await S.wait(700);
    await S.eval('document.getElementById("tank-expand").click()'); await S.wait(200);
    check(await S.eval('document.documentElement.dataset.focus === "stage"'), 'immersive mode opens through original tool');
    await S.eval('document.getElementById("tank-studio-analysis-open").click()'); await S.wait(200);
    check(await S.eval('!document.documentElement.dataset.focus && document.querySelector(".desktop-analysis").open && document.activeElement === document.querySelector(".desktop-analysis summary")'), 'immersive Analysis exits full window and reveals and focuses tables');
    await S.screenshot(join(output, 'tank-analysis.png'));
    await S.eval('document.querySelector(".desktop-analysis").open = false; scrollTo(0, 0)');
    await S.eval('Array.from(BL.ui.workbenchNow().wb.toolbar.querySelectorAll("button[aria-haspopup=menu]")).find(b => /^more/i.test(b.getAttribute("aria-label") || b.textContent)).click()'); await S.wait(100);
    check(await S.eval('Array.from(document.querySelectorAll("[role=menuitem]")).some(e => e.getClientRects().length && /Model & limits/.test(e.textContent))'), 'Tools menu visibly exposes preserved Model information');
    await S.eval('BL.ui.layers.top().close("escape")');
    // setTheme replaces emulated media features. Explicitly select animation
    // after it, independent of the Windows runner's accessibility preference.
    await S.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'dark' }
    ] });
    const busy = await S.eval(`new Promise(resolve => {
      const I = BL.ui.workbenchNow(), W = I.wb;
      W.stageEl.scrollIntoView({ block: 'center', behavior: 'instant' });
      W.primary().click();
      const started = I.busy && W.stageEl.getAttribute('aria-busy') === 'true';
      requestAnimationFrame(() => requestAnimationFrame(() => resolve({ started,
        painted: I.busy && W.stageEl.getAttribute('aria-busy') === 'true', paused: BL.ui.motionPaused() })));
    })`);
    console.log('workbench live run: ' + JSON.stringify({ cpuRate, ...busy }));
    check(busy.started && busy.painted && !busy.paused, 'live run exposes busy state across a painted frame');
    await S.eval('BL.ui.workbenchNow().wb.primary().click()');
    await S.waitFor('!BL.ui.workbenchNow().busy && !BL.ui.workbenchNow().wb.stageEl.hasAttribute("aria-busy")');
    check(await S.eval('!BL.ui.workbenchNow().busy'), 'Stop returns the live run to ready');
    for (const width of [1100, 800]) {
      await S.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await S.eval('document.documentElement.dataset.text = "150"'); await S.wait(300);
      check(await S.eval('document.documentElement.scrollWidth <= innerWidth + 2'), width + ': 150 percent text has no page overflow');
      check(await S.eval('BL.ui.workbenchNow().wb.primary().querySelector(".btn-label").getBoundingClientRect().width > 20'), width + ': primary action keeps visible words');
      await S.eval('document.querySelector(".desktop-controls-button").click()'); await S.wait(200);
      check(await S.eval('BL.ui.workbenchNow().wb.railEl.getBoundingClientRect().width <= innerWidth'), width + ': open controls fit');
      await S.eval('document.querySelector(".desktop-controls-close").click()');
      await S.screenshot(join(output, 'tank-' + width + '-150.png'));
    }
    await S.eval('BL.ui.controlsSheet.open(document.querySelector(".desktop-controls-button"))'); await S.wait(200);
    check(await S.eval('BL.ui.controlsSheet.isOpen() && BL.ui.workbenchNow().wb.railEl.getClientRects().length > 0'), 'narrow legacy Controls sheet remains visible');
    await S.eval('BL.ui.controlsSheet.close()');
    await S.setTheme('light'); await S.screenshot(join(output, 'tank-light.png'));
    check((await S.errors()).length === 0, 'browser reports no errors on final route');
    writeFileSync(join(output, 'workbench-report.json'), JSON.stringify(report, null, 2));
  } finally { await S.close(); }
} else console.log('note: real-browser checks skipped; provide an isolated build and Edge or Chrome');
// Source callers still get the original workbench contract when desktop is off.
const { boot } = await import('./dom.mjs');
const app = boot({ mods: 'all', content: 'all', quiet: true });
app.visit('tank'); app.pump(3);
check(!app.$('.desktop-workbench'), 'browser edition remains unchanged');
document.documentElement.dataset.desktop = 'studio';
app.visit('bench'); app.pump(4);
check(!!app.$('.desktop-workbench'), 'desktop entry point applies through ordinary navigation');
check(!!app.$('.desktop-analysis summary') && !!app.$('.desktop-model summary'), 'progressive regions have native keyboard disclosures');
for (const route of ['linac', 'machines', 'accel', 'geom', 'chamber', 'detectors', 'particles', 'mrl', 'beams', 'dosimetry', 'mu', 'small', 'kv', 'qa', 'tps', 'mlc', 'motion', 'radbio', 'xray', 'iq', 'ct', 'nm', 'mrphys', 'imaging', 'brachy', 'hpfield', 'hpdose', 'shielding', 'uncert']) {
  app.visit(route); app.pump(3);
  check(!!app.$('.desktop-workbench'), route + ': shared desktop workbench mounted');
}
console.log('ok: ' + checks + ' desktop workbench checks');
process.exit(0);
