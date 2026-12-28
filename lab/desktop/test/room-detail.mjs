// Rebuild first with BL_STUDIO_WORK=lab/local/desktop/room-craft, then:
// BL_STUDIO_APP=<that folder>/app node lab/desktop/test/room-detail.mjs [--software]
import { launch, proof } from './driver.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const software = process.argv.includes('--software');
const folder = join(proof, 'room-craft-' + (software ? 'software' : 'normal'));
mkdirSync(folder, { recursive: true });
const data = JSON.parse(readFileSync(new URL('../assets/room-detail.json', import.meta.url)));
let vertices=0, triangles=0, normalError=0, badWinding=0;
for (const b of data.batches) {
  assert.equal(b.pos.length,b.nrm.length);
  assert.equal(b.idx.length%3,0);
  vertices+=b.pos.length/3; triangles+=b.idx.length/3;
  for (let i=0;i<b.nrm.length;i+=3) normalError=Math.max(normalError,Math.abs(Math.hypot(...b.nrm.slice(i,i+3))-1));
  for (let i=0;i<b.idx.length;i+=3) {
    const [a,c,d]=b.idx.slice(i,i+3).map(x=>x*3);
    const u=b.pos.slice(c,c+3).map((x,j)=>x-b.pos[a+j]);
    const v=b.pos.slice(d,d+3).map((x,j)=>x-b.pos[a+j]);
    const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const dot=cross.reduce((sum,x,j)=>sum+x*(b.nrm[a+j]+b.nrm[c+j]+b.nrm[d+j]),0);
    if(dot < -1e-5) badWinding++;
  }
}
assert(normalError<.001);
assert.equal(badWinding,0);
const s=await launch({width:1440,height:900,software});
const results={software,asset:{bytes:readFileSync(new URL('../assets/room-detail.json',import.meta.url)).length,objects:data.objects,batches:data.batches.length,vertices,triangles,normalError,badWinding},poses:[]};
try {
  await s.wait('BL.desktop.roomDetail.data && BL.desktop.roomDetail.revision===1');
  assert.equal(await s.ev('BL.desktop.roomDetail.error'),null);
  await s.click('#ds-preview-room');
  await s.click('#ds-open');
  await s.wait("BL.route().name==='machines' && BL.gl.views.some(v=>v.el.dataset.renderer==='studio')");
  await s.wait("BLStudioEngine.Engine.Instances.some(e=>e.scenes.some(s=>s.meshes.filter(m=>m.name.startsWith('Craft/')).length==="+data.batches.length+"))");
  await s.pause(700);
  const materials=await s.ev(`(()=>{
    const scene=BLStudioEngine.Engine.Instances.flatMap(e=>e.scenes).find(s=>s.getMeshByName('Equipment cart'));
    const cart=scene.getMeshByName('Equipment cart'),floor=scene.getMeshByName('floor'),steel=cart.material;
    const bb=cart.getBoundingInfo().boundingBox;
    return {maps:BL.desktop.roomMaterials.loaded(),pickable:cart.isPickable,cartVertices:cart.getTotalVertices(),
      min:bb.minimumWorld.asArray(),max:bb.maximumWorld.asArray(),
      coated:[floor.material.bumpTexture,floor.material.metallicTexture,steel.albedoTexture].every(t=>t?.isReady())};
  })()`);
  assert.deepEqual(materials.maps,['arm','cart','floor','landscape','light','normal','oak']);
  assert.equal(materials.cartVertices,5434);
  assert.equal(materials.pickable,false);
  assert.equal(materials.coated,true);
  assert(Math.abs(materials.min[1]+130)<.001&&Math.abs(materials.max[1]+40)<.001);
  assert(materials.min[0]>125&&materials.min[2]>-340&&materials.max[2]<-222);
  results.materials=materials;
  const snapshot=()=>s.ev("JSON.stringify({ap:BL.machlab.roomState().ap,hit:BL.machlab.roomState().hit,room:BL.machlab.roomState().room})");
  const before=await snapshot();
  await s.ev("BLStudioEngine.Engine.Instances.flatMap(e=>e.scenes).forEach(s=>s.meshes.filter(m=>m.name.startsWith('Craft/')).forEach(m=>m.isVisible=false))");
  assert.equal(await snapshot(),before,'cosmetic visibility must not alter scientific state');
  await s.ev("BLStudioEngine.Engine.Instances.flatMap(e=>e.scenes).forEach(s=>s.meshes.filter(m=>m.name.startsWith('Craft/')).forEach(m=>m.isVisible=true));BL.gl.views.forEach(v=>v.redraw())");
  await s.ev('BL.machlab.roomSet({g:0,c:0,t:0})');
  for (const [name,g,c,t,yaw,pitch,dist] of [
    ['hero',0,0,0,null,null],['front',0,0,0,0,8],
    ['gantry-35',35,28,0,-35,15],['couch-25',0,45,25,-35,18],['detail',0,0,0,38,12,470],['rear-quarter',0,0,0,150,15]
  ]) {
    await s.ev(`BL.machlab.roomSet({g:${g},c:${c},t:${t}})`);
    if(yaw!==null) await s.ev(`(()=>{const v=BL.gl.views.find(v=>v.el.dataset.renderer==='studio'); if(!v)throw Error('Missing room view'); v.cam.yaw=${yaw};v.cam.pitch=${pitch};v.cam.dist=${dist||723};v.redraw();})()`);
    await s.pause(650);
    const row=await s.ev(`(()=>{const scene=BLStudioEngine.Engine.Instances.flatMap(e=>e.scenes).find(s=>s.meshes.some(m=>m.name.startsWith('Craft/')));const m=BL.gl.m4,k=BL.machlab.room,frames={room:m.id(),gantry:k.gantryM(${g}),coll:m.mul(k.gantryM(${g}),m.RY(${c}*Math.PI/180)),couch:k.couchM(${t})};let error=0;for(const q of scene.meshes.filter(m=>m.name.startsWith('Craft/'))){const expected=frames[q.name.split('/')[1]],actual=q.getWorldMatrix().m;for(let i=0;i<16;i++)error=Math.max(error,Math.abs(expected[i]-actual[i]));} return {name:${JSON.stringify(name)},g:${g},c:${c},t:${t},rigidFrameError:error,visibleCraft:scene.meshes.filter(m=>m.name.startsWith('Craft/')&&m.isVisible).length,clearanceCm:k.clearance(${g},${t}),aperture:k.aperture(BL.machlab.roomState().room),state:BL.machlab.roomState().room};})()`);
    const canonical=await s.ev(`(()=>{const scene=BLStudioEngine.Engine.Instances.flatMap(e=>e.scenes).find(s=>s.meshes.some(m=>m.name.startsWith('Craft/')));const v=BL.gl.views.find(v=>v.el.dataset.renderer==='studio'),nodes=v.nodes.filter(n=>n.mat.studio);const names=['floor','wallB','wallL','stand','drum','arm','head','band','coll','win','cross','turn','ring','base','column','top','rails'];let localError=0,worldMatrixError=0,count=0;for(let i=0;i<names.length;i++){const q=scene.getMeshByName(names[i]),node=nodes[i],p=q.getVerticesData('position'),world=q.computeWorldMatrix(true).asArray();if(p.length!==node.data.pos.length)throw Error('Changed teaching surface '+names[i]);for(let j=0;j<p.length;j++)localError=Math.max(localError,Math.abs(p[j]-node.data.pos[j]));for(let j=0;j<16;j++)worldMatrixError=Math.max(worldMatrixError,Math.abs(world[j]-node.M[j]));count+=p.length/3;}return {count,localError,worldMatrixError};})()`);
    assert.equal(canonical.localError,0);
    assert(canonical.worldMatrixError<1e-5,JSON.stringify(canonical));
    row.canonical=canonical;
    assert(row.rigidFrameError<1e-5,JSON.stringify(row));
    assert(row.visibleCraft>0,JSON.stringify(row));
    assert.deepEqual(row.aperture.jaws,[-5,5,-5,5]);
    if(g===0 && t===0) assert(Math.abs(row.clearanceCm-32.5)<.04);
    results.poses.push(row);
    await s.shot(join(folder,name+'.png'));
  }
  await s.ev("BL.gl.views.find(v=>v.el.dataset.renderer==='studio').setCamera({target:[183,-85,-270],dist:216,yaw:27,pitch:11},false);true");
  await s.pause(650);await s.shot(join(folder,'equipment.png'));
  results.throughput=await s.ev(`(()=>{const scene=BLStudioEngine.Engine.Instances.flatMap(e=>e.scenes).find(s=>s.meshes.some(m=>m.name.startsWith('Craft/')));const start=performance.now();for(let i=0;i<20;i++)scene.render();const elapsed=performance.now()-start;return {frames:20,elapsedMs:elapsed,cpuSubmitMsPerFrame:elapsed/20,meshCount:scene.meshes.length};})()`);
  assert.deepEqual(s.errors,[]);
  assert.deepEqual(s.requests,[]);
  results.errors=s.errors;
  console.log(JSON.stringify(results,null,2));
} finally {
  writeFileSync(join(folder,'result.json'),JSON.stringify(results,null,2)+'\n');
  await s.close();
}
