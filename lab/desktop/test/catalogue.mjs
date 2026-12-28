// Exercise every visible section from the installed Studio Labs directory.
// The test never runs simulations and uses a fresh temporary app profile.
import { launch,local } from './driver.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const out = resolve(local,'catalogue');
mkdirSync(out, { recursive: true });
const sizes = [
  { width: +(process.env.WIDTH || 1366), height: +(process.env.HEIGHT || 768) },
  { width: 960, height: 680 }
];
const report = { started: new Date().toISOString(), sizes, sections: [], controls: [], failures: [], external: [] };
let sectionCount = 0;
const shot = async (s, name) => {
  const result = await s.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(join(out, name + '.png'), Buffer.from(result.data, 'base64'));
};
const routeReady = id => `document.documentElement.dataset.route===${JSON.stringify(id)} && !document.documentElement.classList.contains('vt-page')`;

const s = await launch({ width: sizes[0].width, height: sizes[0].height });
try {
  await s.wait("document.querySelectorAll('.ds-tile').length===8");
  await s.click('#ds-nav-labs');
  await s.wait("BL.route().name==='labs'");
  await s.click("a[href='#labs-all']");
  await s.wait("BL.route().name==='labs'&&BL.route().arg==='all'");
  const links = await s.ev("Array.from(document.querySelectorAll('#ds-matches .ds-row a')).map(a=>({href:a.getAttribute('href'),title:a.innerText.trim()}))");
  sectionCount = links.length;
  assert.equal(links.length, 42, 'Expected all 42 Labs sections in the visible directory');
  assert.equal(new Set(links.map(x => x.href)).size, links.length, 'Duplicate section routes in visible directory');
  await shot(s, 'catalogue-home-' + sizes[0].width + 'x' + sizes[0].height);

  for (let si = 0; si < sizes.length; si++) {
    const size = sizes[si];
    if (si) await s.size(size.width, size.height);
    for (const link of links) {
      const id = link.href.slice(1);
      const beforeErrors = s.errors.length;
      const selector = `#ds-matches .ds-row a[href=${JSON.stringify(link.href)}]`;
      await s.click(selector);
      await s.wait(routeReady(id), 35000);
      await s.pause(180);
      const data = await s.ev(`(()=>{const h=document.querySelector('main h1, h1');const body=document.querySelector('main')||document.body;const rail=document.querySelector('.wb-rail');const c=document.querySelector('.desktop-controls-button');return {route:document.documentElement.dataset.route,title:document.title,heading:h?.innerText?.trim()||'',headingVisible:!!h&&!!h.getClientRects().length&&getComputedStyle(h).visibility!=='hidden',text:body.innerText.trim().slice(0,1200),textLength:body.innerText.trim().length,unavailable:/section failed|could not be loaded/i.test(body.innerText),scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,controls:c?{id:c.id,label:c.getAttribute('aria-label')||c.innerText.trim(),visible:!!c.getClientRects().length}:null,railHidden:rail?.hidden??null,errors:(BL.errors||[]).map(x=>x.message||String(x)).slice(-5),renderer:BL.gl?.views?.map(v=>({id:v.el?.id,renderer:v.el?.dataset?.renderer,width:v.canvas?.clientWidth}))||[]}})()`);
      const row = { size, id, sourceTitle: link.title, ...data, newDriverErrors: s.errors.slice(beforeErrors) };
      report.sections.push(row);
      assert.equal(data.route, id, JSON.stringify(row));
      assert(data.title?.trim(), `Missing document title at #${id}`);
      assert(data.headingVisible && data.heading, `Missing visible section heading at #${id}`);
      assert(data.textLength > 35 && !data.unavailable, `No essential section content at #${id}`);
      assert(data.scrollWidth <= data.clientWidth + 2, `Horizontal overflow at #${id} ${size.width}px: ${data.scrollWidth}/${data.clientWidth}`);
      assert.deepEqual(data.errors, [], `Application errors at #${id}`);
      assert.deepEqual(row.newDriverErrors, [], `JavaScript or renderer errors at #${id}`);

      if (si === 0 && data.controls?.visible) {
        assert(data.controls.label, `Controls button has no accessible name at #${id}`);
        await s.click('#' + data.controls.id);
        await s.wait(`document.getElementById(${JSON.stringify(data.controls.id)})?.getAttribute('aria-expanded')==='true'`);
        const opened = await s.ev(`(()=>{const b=document.getElementById(${JSON.stringify(data.controls.id)});const r=document.getElementById(b.getAttribute('aria-controls'));return {expanded:b.getAttribute('aria-expanded'),railHidden:r?.hidden,display:r?getComputedStyle(r).display:null,rect:r?.getBoundingClientRect().toJSON()}})()`);
        assert.equal(opened.expanded, 'true', `Controls did not open at #${id}`);
        assert.equal(opened.railHidden, false, `Controls rail remained hidden at #${id}`);
        assert(opened.display !== 'none' && opened.rect?.width > 0, `Controls rail is not visible at #${id}`);
        report.controls.push({ size, id, label: data.controls.label, opened });
        if (report.controls.length === 1) await shot(s, 'catalogue-controls-' + id + '-' + size.width + 'x' + size.height);
        await s.click('#' + data.controls.id);
        await s.wait(`document.getElementById(${JSON.stringify(data.controls.id)})?.getAttribute('aria-expanded')==='false'`);
      }

      if (si === 0 && (row.newDriverErrors.length || data.errors.length || data.unavailable || data.scrollWidth > data.clientWidth + 2)) {
        await shot(s, 'catalogue-failure-' + id);
      }
      await s.click('#ds-nav-labs');
      await s.wait("BL.route().name==='labs'");
      await s.click("a[href='#labs-all']");
      await s.wait("BL.route().name==='labs'&&BL.route().arg==='all'");
    }
  }
  report.external = [...s.requests];
  assert.equal(report.controls.length, 31, `Expected 31 real Controls clicks, got ${report.controls.length}`);
  assert.deepEqual(report.external, [], 'Unexpected network request');
  assert.deepEqual(s.errors, [], 'JavaScript or renderer errors were observed');
  report.passed = true;
} catch (e) {
  report.passed = false;
  report.failures.push({ message: String(e?.stack || e), route: await s.ev("location.hash").catch(() => null), driverErrors: s.errors, external: s.requests });
  await shot(s, 'catalogue-failure-current').catch(() => {});
  throw e;
} finally {
  report.finished = new Date().toISOString();
  report.driverErrors = [...s.errors];
  report.warnings = [...s.messages];
  report.external = [...s.requests];
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  await s.close();
}
console.log(`PASS ${sectionCount} sections at ${sizes.map(x => `${x.width}x${x.height}`).join(' and ')}, ${report.controls.length} Controls clicks, no external requests or JS/renderer errors`);
