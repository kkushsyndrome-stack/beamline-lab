// Exercise the simplified launchers through the installed application.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync,writeFileSync } from 'node:fs';
import { launch,proof } from './driver.mjs';
const folder=join(proof,'navigation');
mkdirSync(folder,{recursive:true});
const s=await launch({width:1366,height:768});
const {click,key,send,ev,wait,shot,pause}=s;
const views=[];
const route=async name=>wait('location.hash==='+JSON.stringify('#'+name)+'&&BL.route().name==='+JSON.stringify(name.split('-')[0]),7500);
async function capture(name) {
  await pause(250);
  const view=await ev("({route:location.hash,role:BL.role(),all:BL.showAll(),width:innerWidth,doc:document.documentElement.scrollWidth,active:document.activeElement.id,errors:BL.errors.map(e=>e.message),heading:document.querySelector('#view h1')?.textContent})");
  views.push(view);
  assert.deepEqual(view.errors,[]);assert(view.doc<=view.width+1,name+' page overflows');
  await shot(join(folder,name+'.png'));
  console.log('PASS',name,JSON.stringify(view));
}
async function selectRole(id,extra=false) {
  await click('#ds-menu');await click('#ds-role');await route('role');
  await wait("!!BL.$('ds-path-apply')");
  await click('#ds-path-'+id);
  if(extra)await click('#ds-path-extra');
  assert.equal(await ev("document.querySelector('.ds-pathways input:checked').id"),'ds-path-'+id);
  await capture('choose-'+id+(extra?'-extra':''));
  await click('#ds-path-apply');await route('study');
  await wait("!!document.querySelector('.ds-page a[href=\"#study-syllabus\"]')");
  assert.equal(await ev('BL.role()'),id==='all'?null:id);
  assert.equal(await ev('BL.showAll()'),extra||id==='all');
  await capture('study-'+id+(extra?'-extra':''));
}
try {
  await wait("document.querySelectorAll('.ds-tile').length===8");
  await click('#ds-preview-room');await key('ArrowRight','ArrowRight',39);
  assert.equal(await ev("BL.$('ds-feature').dataset.scene"),'scanner');
  await key('End','End',35);
  assert.equal(await ev("BL.$('ds-feature').dataset.scene"),'geometry');
  await click('#ds-nav-labs');await route('labs');
  await click('#ds-find-lab');
  await send('Input.insertText',{text:'Thorax'});
  await wait("!!document.querySelector('#ds-matches a[href=\"#ct-thorax\"]')",4000);
  await capture('find-setup');
  await click('#ds-matches a[href="#ct-thorax"]');
  await route('ct-thorax');
  await wait("!!document.querySelector('.desktop-workbench')");
  await click('#ds-back');await route('labs');
  await click('#ds-forward');await route('ct-thorax');
  await click('#ds-nav-labs');await route('labs');
  await click('#ds-find-lab');await send('Input.insertText',{text:'CT simulator'});
  await wait("!!BL.$('ds-pin-ct')",4000);
  await click('#ds-pin-ct');
  assert.equal(await ev("BL.$('ds-pin-ct').getAttribute('aria-pressed')"),'true');
  await click('#ds-nav-home');await route('home');
  assert.equal(await ev("BL.$('ds-feature').dataset.scene"),'geometry');
  await click('#ds-nav-labs');await route('labs');
  await wait("document.querySelector('#ds-matches h2')?.textContent==='Pinned'",3500);
  await capture('pinned');
  await click('#ds-pin-ct');
  assert.equal(await ev("document.activeElement.id"),'ds-find-lab');
  await click('#ds-search');
  await wait("!!document.activeElement?.matches('input')&&document.activeElement.id!=='ds-find-lab'",3500);
  await send('Input.insertText',{text:'Studio'});
  await pause(360);
  await capture('command-search');
  await key('Escape','Escape',27);
  for(const id of ['dimp','hp','romp','all']){
    await selectRole(id);
    await click('.ds-page a[href="#study-syllabus"]');
    await route('study-syllabus');
    await click('.ds-syllabus details summary');
    assert((await ev("document.querySelectorAll('.ds-syllabus details[open] a[href^=\"#module-\"]').length"))>0);
    await capture('syllabus-'+id);
    await click('#ds-nav-home');
    await route('home');
    assert(await ev("Array.from(document.querySelectorAll('.ds-tile')).every(b=>BL.sections(null).some(s=>s.id===BL.desktop.scenes.find(x=>'ds-preview-'+x.id===b.id)?.section))"));
    await capture('home-'+id);
  }
  await selectRole('dimp',true);
  await click('#ds-nav-labs');
  await route('labs');
  await click('.ds-page a[href="#labs-all"]');
  await route('labs-all');
  assert.equal(await ev("document.querySelectorAll('#ds-matches .ds-pin').length"),42);
  await click('#ds-menu');await click('#ds-guide');
  await route('guide');await capture('guide');
  await s.size(920,660);
  await selectRole('all');
  await click('#ds-nav-practice');await route('practice');await capture('practice-compact');
  assert.deepEqual(s.errors,[]);assert.deepEqual(s.requests,[]);
  console.log('PASS',views.length,'navigation checks');
} catch(e) {
  await shot(join(folder,'error.png')).catch(()=>{});
  console.error(await ev("({url:location.href,focus:document.activeElement.id,errors:BL.errors.map(x=>x.message),text:document.body.innerText.slice(0,310)})").catch(()=>null),s.errors);
  throw e;
} finally {
  writeFileSync(join(folder,'checks.json'),JSON.stringify({views,errors:s.errors,external:s.requests},null,2));
  await s.close();
}
