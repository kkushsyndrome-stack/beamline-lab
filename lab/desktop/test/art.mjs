// Render the launcher artwork from the actual Studio scenes in an isolated
// profile, without UI, downloaded images or a dependency on an image editor.
import { launch,base,proof,local } from './driver.mjs';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const arg = process.argv.slice(2);
const scenes = {
  room:'machines-3d',scanner:'ct-room-view',tracks:'pt-tr-view',
  detector:'tank-studio-canvas',dose:'tps-3d-view',volume:'ct-3d-view',spins:'mrphys-spins-3d',geometry:'geom-stagebox'
};
const dest = arg.includes('--save') ? join(base,'assets') : join(local,'art');
mkdirSync(dest,{recursive:true});
let failures = 0;
const s = await launch({width:1580,height:1020,dpr:1.25});
const {ev,wait,pause}=s;
async function save(name,data,ext) {
  const buf = Buffer.from(data,'base64');
  assert(buf.length>3500,'An empty image was returned');
  writeFileSync(join(dest,name+'.'+ext),buf);
  console.log(name,ext,buf.length);
}
async function take(name) {
  const view = scenes[name];
  console.log('Rendering',name);
  const found = await ev("BL.studio.visit('"+name+"')");
  assert(found,'Unknown launch shortcut');
  if(name==='geometry') {
    await wait("BL.geom.view?.studio?.status().ready",25000);
    await ev("(()=>{const v=BL.geom.view;v.st.cut.axis='y';v.st.cut.f=.5;v.st.yaw=-35;v.st.pitch=22;v.refresh();v.finish()})()");
    await pause(800);
    await save(name,await ev("BL.geom.view.finish();BL.$('geom-canvas').toDataURL('image/webp',.95).split(',')[1]"),'webp');
    return;
  }
  if(name==='detector') {
    await wait("BL.tankStudio?.snapshot()?.ready",22000);
    await pause(1050);
    const data=await ev("(()=>{const c=BL.$('tank-studio-canvas');const engine=BLStudioEngine.Engine.Instances.find(e=>e.getRenderingCanvas()===c);engine.scenes[0].render();return c.toDataURL('image/webp',.94).split(',')[1]})()");
    await save(name,data,'webp');
    await ev('BL.tankStudio.close();true');
    await pause(450);
    return;
  }
  await wait("BL.gl.views.some(v=>v.el.id==='"+view+"' && v.el.dataset.renderer==='studio' && v.canvas.clientHeight>0)",19000);
  await ev("window.v=BL.gl.views.find(v=>v.el.id==='"+view+"');v.el.scrollIntoView({block:'center',behavior:'instant'});true");
  // The showcase is rendered at a constant aperture, independent of the
  // workbench toolbar, pane sizes and the test machine's desktop scaling.
  await ev("v.el.style.cssText+=';position:fixed !important;top:74px !important;left:24px !important;width:1500px !important;height:900px !important;max-height:none !important;max-width:none !important;z-index:500';window.dispatchEvent(new Event('resize'));true");
  await pause(700);
  if(name==='room') await ev("BL.machlab.roomSet({g:25,c:16,t:0,fx:12,fy:8,shape:'jaws',lasers:false,field:true,labels:false,bev:false});v.setCamera({target:[0,-16,-25],yaw:36,pitch:14,dist:718},false);true");
  if(name==='scanner') await ev("BL.ct.state().room3d.turn(27);v.setCamera({yaw:32,pitch:14,dist:482},false);true");
  if(name==='tracks') {
    await ev("v.setCamera({yaw:18,pitch:26,dist:34,target:[-1,0,0]},false);true");
    await ev("BL.$('pt-tr-run').click();true");
    await wait("/Done/.test(BL.$('pt-tr-status').textContent)");
  }
  if(name==='dose') {
    await ev("BL.$('tps-calc').click();true");
    await wait("BL.tps.current()?.dose?.length");
  }
  if(name==='spins') await ev("for(let i=0;i<23;i++)BL.$('mrphys-spins-step').click();true");
  await pause(1750);
  console.log(name,JSON.stringify(await ev("[v.el.dataset.renderer,v.canvas.width,v.canvas.height]")));
  await save(name,await ev("v.renderNow();v.canvas.toDataURL('image/webp',.94).split(',')[1]"),'webp');
  if(name==='room')await save('setup-art',await ev("v.renderNow();v.canvas.toDataURL().split(',')[1]"),'png');
}
try {
  for (const name of Object.keys(scenes)) {
    if (arg.some(x=>scenes[x])&&!arg.includes(name)) continue;
    try {await take(name)}catch(e){
      console.error(String(e).slice(0,610));
      console.error(await ev("[location.hash,BL.gl.views.map(v=>[v.el.id,v.el.dataset.renderer,v.el.dataset.studio,v.canvas.clientHeight]),document.body.innerText.slice(0,160)]"));
      await s.shot('render-failed-'+name+'.png').catch(()=>{});
      failures++;
    }
  }
  assert.deepEqual(s.errors,[]);
  assert.deepEqual(s.requests,[]);
  assert.equal(failures,0);
} finally {await s.close()}
