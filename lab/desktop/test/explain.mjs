// Exercise the Explain button on an actual room. All sessions are isolated.
// No microphone, network, API key or saved profile is required for this test.
import {launch,proof} from './driver.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
delete process.env.BEAMLINE_OPENAI_API_KEY;
const off=process.argv.includes('--off'),small=process.argv.includes('--small');
const width=small?920:1440,height=small?660:900;
const s=await launch({off,width,height,mute:true});
const {wait,ev,click,pause,shot,key}=s;
const id='explain-'+width+(off?'-off':''),items=[];
mkdirSync(join(proof,id),{recursive:true});
const picture=async name=>{await pause(450);await shot(id+'/'+name+'.png')};
const room=()=>ev('JSON.stringify([BL.machlab.roomState().room,BL.machlab.roomState().ap])');
const cue=".ds-explain-text [aria-current=true]";
async function listen(topic,count,duration){
  assert.equal(await ev("document.querySelectorAll('.ds-explain-text span').length"),count);
  await click('#ds-explain-read');
  const start=Date.now();
  const timings=[];
  for(let i=1;i<=count;i++){
    await wait("document.querySelector('"+cue+":nth-child("+i+")')",8500);
    timings.push((Date.now()-start)/1000);
    assert.equal(await ev("BL.$('ds-explain-read').getAttribute('aria-pressed')"),'true');
    if(i===1)await picture(topic+'-playing');
    if(small){await click('#ds-explain-read');break;}
  }
  await wait("!document.querySelector('"+cue+"')&&BL.$('ds-explain-read').textContent==='Listen'",6000);
  const seconds=(Date.now()-start)/1000;
  if(!small)assert(seconds>=duration-.5&&seconds<=duration+4,'natural playback duration');
  assert.equal(await ev("document.querySelector('.ds-explain-feedback').textContent"),"");
  console.log('local narration',topic,{timings,seconds});items.push({topic,timings,seconds});
}
const checks=async topic=>{
  await wait("document.querySelector('#ds-explain[open] .ds-explain-layout')?.dataset.topic==='"+topic+"'");
  await pause(400);
  const info=await ev("(()=>{const el=BL.$('ds-explain'),side=el.querySelector('.ds-explain-side'),body=el.querySelector('.ui-modal-body'),r=el.getBoundingClientRect(),top=document.querySelector('.top').getBoundingClientRect(),b=BL.$('ds-explain-next').getBoundingClientRect(),stage=el.querySelector('.ds-explain-visual');return {heading:BL.$('ds-explain-heading').innerText,top:r.top,bottom:r.bottom,toolbarBottom:top.bottom,overflow:body.scrollWidth-body.clientWidth,side:side.scrollWidth-side.clientWidth,bodyScroll:body.scrollHeight-body.clientHeight,next:b.bottom,stage:stage.getBoundingClientRect().width,height:stage.getBoundingClientRect().height,engines:window.BLStudioEngine?.Engine?.Instances?.length}})()");
  console.log(topic,JSON.stringify(info));items.push({topic,...info});
  assert(info.top>=52&&info.bottom<=height+1&&info.stage>=380);
  assert(info.overflow<=2&&info.side<=2);
  assert(info.next<=info.bottom+2,'bottom action clipped');
};
try{
  await ev("BL.studio.visit('room');true");
  await wait("document.getElementById('machines-room-explain')?.getClientRects().length&&BL.machlab.roomState()");
  if(!off)await wait("BL.$('machines-3d')?.dataset.renderer==='studio'");
  await pause(800);
  const before=await room();
  console.log('local voices',await ev('speechSynthesis.getVoices().filter(v=>v.localService&&v.lang.startsWith("en")).length'));
  await picture('room');
  await click('#machines-room-explain');
  await picture('beam');await checks('beam');
  await listen('beam',3,11.04);
  for(const angle of [35,90,245]){
    const view=await ev("(()=>{const el=BL.$('ds-preview-angle');el.value="+angle+";el.dispatchEvent(new Event('input',{bubbles:true}));return BL.$('ds-preview-degrees').value})()");
    assert.equal(view,angle.toFixed(1)+'°');
    assert.equal(await room(),before,'preview must not change the actual setup');
    if(angle===35)await picture('rotated');
  }
  await click('#ds-explain-next');await picture('leaves');await checks('leaves');
  await listen('leaves',3,9.84);
  assert.equal(await ev("document.querySelector('.ds-explain-hint').innerText.includes('Drag')"),!off);
  if(!off){
    await wait("BL.$('ds-explain').querySelector('.ds-leaves canvas:not([hidden])')");
  }else{
    await wait("document.querySelector('.ds-leaves-fallback:not([hidden]) svg')");
  }
  await click('.ds-leaves-controls button');await pause(580);await picture('motion');
  await click('#ds-explain-next');await picture('field');await checks('field');
  await listen('field',5,13.44);
  const measure=async margin=>ev('('+function(margin){
    const slider=BL.$('ds-field-margin');slider.value=margin;slider.dispatchEvent(new Event('input',{bubbles:true}));
    const r=BL.machlab.roomState().room,api=BL.machlab.room,ap=api.aperture({...r,margin,shape:'target'}),w=api.RM.leafW;
    const [x0,x1,y0,y1]=ap.jaws;
    let sum=0;
    for(let i=0;i<ap.leaves.length;i+=2){
      const y=w*(i/2-api.RM.leafN/2);
      sum+=Math.max(0,Math.min(x1,ap.leaves[i+1])-Math.max(x0,ap.leaves[i]))*Math.max(0,Math.min(y1,y+w)-Math.max(y0,y));
    }
    const f=BL.$('ds-explain').querySelector('.ds-field');
    return {margin,leaf:Number(f.dataset.leafArea),expected:sum,jaw:Number(f.dataset.jawArea),rect:(x1-x0)*(y1-y0)};
  }.toString()+')('+margin+')');
  const series=await Promise.all([0,.5,1.1,2].map(measure));
  console.log('areas',series);items.push({series});
  for(const [i,row] of series.entries()){
    assert(Math.abs(row.leaf-row.expected)<1e-6&&row.jaw===row.rect&&row.leaf<=row.jaw);
    if(i)assert(row.leaf>series[i-1].leaf);
  }
  await click('#ds-step-beam');await checks('beam');
  await click('#ds-explain-read');await wait("document.querySelector('"+cue+"')");
  await click('.ds-explain-live > summary');await wait("document.querySelector('.ds-tutor-status')?.textContent.includes('not configured')");
  assert.equal(await ev("document.querySelector('.ds-tutor-actions').getClientRects().length"),0);
  assert.equal(await ev("BL.$('ds-explain-read').textContent"),"Listen");
  await picture('voice');
  await click('.ds-explain-live > summary');await wait("!document.querySelector('.ds-tutor')");
  await key('Escape','Escape',27);
  await wait("!document.querySelector('#ds-explain[open]')&&document.querySelector('#machines-stage #machines-room-view, .wb-stage #machines-room-view')");
  await pause(380);
  assert.equal(await room(),before,'inspection must preserve every field');
  assert.equal(await ev('document.activeElement?.id'),'machines-room-explain');
  assert.equal(await ev("document.querySelectorAll('#machines-room-view').length"),1);
  // Repeat with a fitted aperture, nonzero angles and all auxiliary views on.
  await ev('BL.machlab.roomSet({g:22,c:31,t:17,shape:"target",margin:1.1,labels:true,lasers:true,field:false,bev:true});true');
  const setup=await room();
  const sceneState=()=>ev(`JSON.stringify(BL.gl.views.find(v=>v.el.id==='machines-3d')?.nodes.map(n=>Array.from(n.M)))`);
  if(!off)await wait("document.querySelector('.mach-inset-out [data-kind=leaves]')");
  const matrices=off?null:await sceneState();
  await click('#machines-room-explain');
  await ev('(()=>{const a=BL.$("ds-preview-angle");a.value=110;a.dispatchEvent(new Event("input",{bubbles:true}));return true})()');
  if(!off)assert.notEqual(await sceneState(),matrices,'the preview must actually rotate the displayed equipment');
  assert.equal(await room(),setup);
  await click('#ds-step-leaves');
  await wait("document.querySelector('.ds-leaves-badge')?.textContent.includes('Current room aperture')");
  await click('#ds-step-field');
  assert.equal(await ev("BL.$('ds-field-margin').value"),'1.1');
  const angled=await measure(1.7);
  assert(Math.abs(angled.leaf-angled.expected)<1e-6&&angled.jaw===angled.rect);
  items.push({angled});
  await click('#ds-explain-next');await wait("!document.querySelector('#ds-explain[open]')");
  assert.equal(await room(),setup);
  if(!off){
    assert.equal(await sceneState(),matrices,'actual model matrices must be restored after preview');
    await wait("document.querySelector('.mach-inset-out [data-kind=leaves]')");
  }
  await click('#machines-room-explain');await click('#ds-step-leaves');
  await pause(370);await ev("BL.go('labs');true");
  await wait("document.documentElement.dataset.route==='labs'&&!document.querySelector('dialog.ds-explain[open]')&&!BLStudioEngine.Engine.Instances.length");
  assert.deepEqual(s.errors,[]);assert.deepEqual(s.requests,[]);
  console.log('PASS Explain controls, current room, changing fields, focus, offline, disposal');
}catch(e){
  console.log('ERROR',String(e),s.errors,s.messages.slice(-3));
  await picture('failed').catch(()=>{});throw e;
}finally{
  writeFileSync(join(proof,id,'report.json'),JSON.stringify({width,height,off,items,errors:s.errors,requests:s.requests},null,2)+'\n');
  await s.close();
}
