// Enter all scenes by the visible desktop controls and leave them through
// ordinary navigation. Test the real launcher and the packaged executable.
import { launch,proof } from './driver.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const off=process.argv.includes('--off');
const width=+(process.env.WIDTH||1440),height=+(process.env.HEIGHT||900);
const run=join(proof,(off?'fallback':'scenes')+'-'+width);
mkdirSync(run,{recursive:true});
const s=await launch({width,height,off}),{click,ev,wait,shot,pause,key}=s;
const history=[];
const ready=()=>wait("!document.documentElement.classList.contains('vt-page')");
const name=f=>join(run,f+'.png');
async function home() {
  await ready();
  if(await ev("!!BL.$('tank-studio-close')")) {
    await click('#tank-studio-close');
    await pause(200);
  }
  await click('#ds-nav-home');
  await wait("BL.route().name==='home'&&!!BL.$('ds-feature')");
  await ready();
  await wait("BLStudioEngine.Engine.Instances.length===0 && BL.gl.views.length===0",6000);
}
try {
  await wait("document.querySelectorAll('.ds-tile').length===8&&Array.from(document.querySelectorAll('.ds-home img')).every(i=>i.complete&&i.naturalWidth>100)");
  assert.deepEqual(await ev("[typeof process,typeof require,typeof window.studioFiles?.save,BL.loadErrors.length]"),['undefined','undefined','function',0]);
  await shot(name('home'));
  const scenes=await ev('BL.desktop.scenes');
  for (const scene of scenes) {
    const {id,section}=scene;
    console.log('Opening',id);
    await click('#ds-preview-'+id);
    await wait("BL.$('ds-feature').dataset.scene==='"+id+"'&&document.querySelector('.ds-picture').complete");
    await pause(200);
    await shot(name('preview-'+id));
    await click('#ds-open');
    await wait("BL.route().name==='"+section+"' && document.documentElement.dataset.route==='"+section+"'");
    await ready();
    if(!off) {
      if(id==='detector')await wait('BL.tankStudio?.snapshot()?.ready',18000);
      else await wait("(()=>{const d=BL.studio.scenes.find(x=>x.id==='"+id+"');const a=BL.$(d.stage);const c=a?.querySelector('canvas');return !!c && c.clientWidth>0 && (a.dataset?.renderer==='studio'||!!a.querySelector('[data-renderer=studio]'));})()",25000);
    }
    await pause(off?850:1250);
    const row=await ev("(()=>{const d=BL.studio.scenes.find(x=>x.id==='"+id+"'),a=BL.$(d.stage), c=d.id==='detector'?BL.$('tank-studio-canvas'):a?.querySelector('canvas'),r=c?.getBoundingClientRect();return {id:d.id,path:location.hash,title:document.title,cssWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,top:scrollY,visible3d:BL.gl.views.filter(v=>v.canvas.clientWidth).map(v=>[v.el.id,v.el.dataset.renderer]),rect:r?[r.x,r.y,r.width,r.height]:null,visiblePanes:[...document.querySelectorAll('.wb-pane:not([hidden])')].filter(x=>x.clientWidth).map(x=>x.id),errors:BL.errors.map(x=>x.message).slice(-3),unavailable:document.body.innerText.includes('This section failed')};})()");
    assert.equal(row.unavailable,false);
    assert.deepEqual(row.errors,[]);
    assert(row.scrollWidth<=row.cssWidth+2,JSON.stringify(row));
    if(!off) {
      assert(row.rect&&row.rect[2]>100&&row.rect[3]>90,JSON.stringify(row));
      assert(row.rect[1] < height-100&&row.rect[1]+row.rect[3]>100,JSON.stringify(row));
    } else {
      assert.deepEqual(row.visible3d,[],id+' must not open a GPU view');
      assert.equal(await ev('BLStudioEngine.Engine.Instances.length'),0,id+' must not retain a graphics context');
      if(id==='geometry')assert.equal(await ev("BL.$('geom-stagebox').dataset.renderer"),'classic');
      if(id==='detector')assert(await ev("!!document.querySelector('dialog.tank-studio[open] svg') && !BL.tankStudio.snapshot().ready"));
      if(id==='scanner'||id==='volume')assert(await ev("!!BL.$('ct-image')?.getClientRects().length"));
    }
    history.push(row);
    await shot(name(id));
    if (id==='scanner' && !off && await ev("!!BL.$('ct-room-labels')")) {
      const labels="BL.ct.state().room3d.v.labels.filter(l=>l.vis).length";
      assert.equal(await ev(labels),0);
      await click('#ct-room-views');
      await click('#ct-room-labels-choice');
      assert((await ev(labels))>1);
      await click('#ct-room-views');
      await click('#ct-room-labels-choice');
      assert.equal(await ev(labels),0);
    }
    if(id==='room'&&!off) {
      await key('f','KeyF',70);
      if (await ev("document.documentElement.dataset.focus==='stage'")) {
        await pause(550);
        await shot(name('focus'));
        await key('Escape','Escape',27);
        await wait("document.documentElement.dataset.focus!=='stage'");
      }
    }
    await home();
  }
  assert.deepEqual(s.errors,[]);
  assert.deepEqual(s.requests,[]);
  console.log('PASS',history.length,'scenes',off?'without graphics':'in Studio','released cleanly at',width,'x',height);
} catch(e) {
  await shot(name('error')).catch(()=>{});
  console.error('PAGE',await ev("({hash:location.hash,errors:BL.errors.slice(-2),layers:document.querySelectorAll('dialog[open]').length,views:BL.gl.views.map(x=>[x.el.id,x.el.dataset.renderer,x.canvas.clientWidth]),title:document.title})").catch(()=>null));
  throw e;
} finally {
  writeFileSync(join(run,'result.json'),JSON.stringify({width,height,off,history,errors:s.errors,info:s.messages,external:s.requests},null,2));
  await s.close();
}
