// Convert the approved static trolley to compact, local scene resources.
// node art/cart.mjs path/to/cart.glb path/to/output
// Only one self-contained, rigid GLB is accepted. No third-party URIs are read.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const src=readFileSync(process.argv[2]),out=resolve(process.argv[3]);
assert.equal(createHash('sha256').update(src).digest('hex'),'38d3ce28eda609f99d636fbffc545ce55ae7dbab3928877a4706c661e5ab41c7');
assert.equal(src.toString('ascii',0,4),'glTF');assert.equal(src.readUInt32LE(4),2);
assert.equal(src.readUInt32LE(8),src.length);
const first=src.readUInt32LE(12)+20;
const doc=JSON.parse(src.toString('utf8',20,first)),bin=src.subarray(first+8);
assert.equal(src.readUInt32LE(first),bin.length);
assert.equal(doc.nodes.length,1);assert.equal(doc.nodes[0].mesh,0);
assert.equal(doc.meshes[0].primitives[0].mode,4);
const part=doc.meshes[0].primitives[0];
const bytes=i=>{
  const {buffer,byteOffset=0,byteLength,byteStride}=doc.bufferViews[i];
  assert.equal(buffer,0);assert(!byteStride);assert(byteOffset+byteLength<=bin.length);
  return bin.subarray(byteOffset,byteOffset+byteLength);
};
function values(i,type,components){
  const a=doc.accessors[i];assert.equal(a.type,type);assert(!a.byteOffset);
  assert.equal(a.componentType,type==='SCALAR'?5125:5126);
  const b=bytes(a.bufferView);assert.equal(b.length,a.count*components*4);
  return Array.from({length:a.count*components},(_,i)=>type==='SCALAR'?b.readUInt32LE(i*4):b.readFloatLE(i*4));
}
const tag=part.attributes;
const pos=values(tag.POSITION,'VEC3',3).map(v=>Math.round(v*100000)/1000);
const nrm=values(tag.NORMAL,'VEC3',3).map(v=>Math.round(v*100000)/100000);
const uv=values(tag.TEXCOORD_0,'VEC2',2).map(v=>Math.round(v*1000000)/1000000);
const idx=values(part.indices,'SCALAR',1);
assert.equal(pos.length,nrm.length);assert.equal(pos.length*2,uv.length*3);
assert(idx.every(i=>i<pos.length/3));assert.equal(idx.length%3,0);
assert.equal(doc.images[0].mimeType,'image/png');
const tex=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-vf','scale=1024:1024:flags=lanczos','-frames:v','1','-c:v','libwebp','-q:v','89','-compression_level','5','-f','webp','pipe:1'],{input:bytes(doc.images[0].bufferView),windowsHide:true,maxBuffer:8000000});
assert.equal(tex.toString('ascii',8,12),'WEBP');
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'cart.json'),JSON.stringify({pos,nrm,uv,idx})+'\n',{flag:'wx'});
writeFileSync(join(out,'cart.webp'),tex,{flag:'wx'});
console.log(pos.length/3,'vertices',idx.length/3,'triangles',tex.length,'texture bytes');
