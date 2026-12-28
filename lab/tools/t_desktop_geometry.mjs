// Portable analytic regression for the desktop-only geometry surface pass.
// Frozen from the original geometry renderer before the display change at
// 62ac2c1c86bcec818f74c33457834ae31dfd370c. No checkout history is needed.
// Every object has solid, exploded layers, X-ray and slice arrays at the fixed
// camera below. SHA-256 covers all raw Float32/Int16/Uint8 buffers, with zero
// numerical tolerance. Surface lighting must never change these arrays.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { boot } from './dom.mjs';
const expected='b3f38f18dc2138a4c0518be47e1602ea612f9e2689d9741a16d94dfb8eae1564';
const app=boot({mods:['mods/geom.js','mods/geom_lib.js'],quiet:true,start:false});
assert.equal(app.errors.length,0,'geometry modules load');
const hash=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
const G=app.BL.geom;
const objects=G.entries().map(e=>{
  const C=G.get(e.id),row={id:e.id};
  for(const mode of ['solid','layers','xray','slice']){
    const r=G.render(C,mode,{W:96,H:72,yaw:-29,pitch:23,clip:{axis:1,pos:0,ge:true},explode:0.6,E:0.06});
    row[mode]=r.B?Object.fromEntries(['depth','pid','cut','tau'].map(k=>[k,hash(r.B[k])])):{ids:hash(r.ids)};
  }return row;
});
const digest=createHash('sha256').update(JSON.stringify(objects)).digest('hex');
assert.equal(digest,expected,'original depth, part, cut, optical-depth and slice buffers remain exact');
const report={digest,expected,objects:objects.length,cases:objects.length*4,tolerance:0};
console.log(process.argv.includes('--json')?JSON.stringify(report):'PASS '+report.cases+' analytic geometry cases: frozen original buffers unchanged');
process.exit(0);
