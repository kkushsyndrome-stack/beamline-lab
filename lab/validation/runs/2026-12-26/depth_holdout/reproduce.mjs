// Rebuild the frozen scorer without executing it or trusting ignored generated modules.
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
export const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../../../../..'),local=resolve(root,'lab/local/finish/depth');
export const sha=x=>createHash('sha256').update(x).digest('hex');
export function assertFrozen(bytes,expected,label){assert.equal(sha(bytes),expected,label+' frozen hash mismatch');}
export function materializeInputs(){mkdirSync(local,{recursive:true});for(const n of ['engine.js','spectra.js'])if(!existsSync(resolve(local,n)))writeFileSync(resolve(local,n),readFileSync(resolve(root,'lab/src',n)));}
export function replaceOnce(source,a,b){assert.equal(source.split(a).length,2,'expected exactly one marker: '+a);return source.replace(a,b);}
const historical='79aa88645dea93b144200d98e2fecd373bf76970:lab/tools/strip_square.mjs';
export function normalizedSource(beam,{checkLocal=true}={}){
 assert(['co60','mrl7'].includes(beam),'beam must be co60 or mrl7');
 const rule=JSON.parse(readFileSync(resolve(here,'frozen.json'))),normal=JSON.parse(readFileSync(resolve(here,'normalized/frozen.json')));
 for(const n of ['engine.js','spectra.js']){
  assertFrozen(readFileSync(resolve(root,'lab/src',n)),rule.inputs[n],'tracked '+n);
  if(checkLocal&&existsSync(resolve(local,n)))assertFrozen(readFileSync(resolve(local,n)),rule.inputs[n],'local '+n);
 }
 // Git stores LF; the original snapshot was copied from a CRLF Windows checkout.
 let source=execFileSync('git',['show',historical],{cwd:root,encoding:'utf8'}).replace(/\r?\n/g,'\r\n');
 assertFrozen(source,rule.inputs.strip_square,'historical scorer');
 if(checkLocal&&existsSync(resolve(local,'strip_square.source.txt')))assert.equal(sha(readFileSync(resolve(local,'strip_square.source.txt'))),rule.inputs.strip_square,'local scorer snapshot frozen hash mismatch');
const swap=(a,b)=>{assert.equal(source.split(a).length,2,'instrumentation marker '+a);source=source.replace(a,b);};
swap("from './files.mjs'",`from '${pathToFileURL(resolve(root,'lab/tools/files.mjs')).href}'`);
swap("from './dom.mjs'",`from '${pathToFileURL(resolve(root,'lab/tools/dom.mjs')).href}'`);
swap("join(src, 'engine.js')",JSON.stringify(resolve(local,'engine.js')));
swap("join(src, 'spectra.js')",JSON.stringify(resolve(local,'spectra.js')));
const rowLine=source.split('\n').find(l=>l.startsWith('const NR = 83,'));swap(rowLine,'const NR = 220, rowOf = x => x >= 0 && x < 22 ? Math.floor(x * 10) : -1;');
const atLine=source.split('\n').find(l=>l.startsWith('const at = (c, d, w) =>'));swap(atLine,'const at = (c,d,w) => {let s=0;for(let r=Math.round((d-1)*10);r<Math.round((d+1)*10);r++)s+=cell(c,r,w);return s/2;};');
assert.equal(source.split('const show = (q, n, plus)').length,2,'scorer truncation marker');
source=source.slice(0,source.indexOf('const show = (q, n, plus)'));
source+=`\nconst RULE=${JSON.stringify(rule)};\nconst logAt=(p,x)=>{if(x<p[0][0]||x>p.at(-1)[0])throw Error('domain');let i=0;while(i<p.length-2&&x>p[i+1][0])i++;let [a,b]=[p[i],p[i+1]],f=Math.log(x/a[0])/Math.log(b[0]/a[0]);return Math.exp(Math.log(a[1])+f*Math.log(b[1]/a[1]));};\nconst map=RULE.mapping[name==='co60'?'a_co60':'a_mrl7'];\nconst side=(d,w)=>{let a=d<=10?5:10,b=d<=10?10:20;let sa=logAt(map[a].map(p=>[p.widthCm,p.sideCm]),w),sb=logAt(map[b].map(p=>[p.widthCm,p.sideCm]),w);return Math.exp(Math.log(sa)+(d-a)/(b-a)*Math.log(sb/sa));};\nconst rows=[];for(const d of RULE.depths)for(const w of RULE.widths){let s=side(d,w),q=est(v=>100*(at(v.squareD,d,s)/at(v.stripD,d,w)-1)),limit=d===10?0.5:2.5;rows.push({depthCm:d,widthCm:w,sideCm:s,errorPercent:q[0],sePercent:q[1],limitPercent:limit,outside:Math.abs(q[0])>limit});}\nconst symmetry=name==='co60'?RULE.widths.map(w=>{let q=est(v=>100*(at(v.stripY,10,w)/at(v.stripZ,10,w)-1));return {widthCm:w,errorPercent:q[0],sePercent:q[1],outside:Math.abs(q[0])>3*q[1]};}):null;\nconsole.log(JSON.stringify({beam:name,seed,histories:per*NB,engineSha256:createHash('sha256').update(original).digest('hex'),cpuSeconds:(cpu.user+cpu.system)/1e6,rows,symmetry}));\n`;

 if(checkLocal&&existsSync(resolve(local,beam+'.mjs')))assert.equal(sha(readFileSync(resolve(local,beam+'.mjs'))),sha(source),'local generated base scorer differs from frozen reconstruction');
 source=replaceOnce(source,'const side=(d,w)=>','const baseSide=(d,w)=>');
 source=replaceOnce(source,'const rows=[];',`const ANCHORS=${JSON.stringify(normal.anchors[beam])};const side=(d,w)=>ANCHORS[w]*baseSide(d,w)/baseSide(10,w);for(const w of RULE.widths)if(Math.abs(side(10,w)-ANCHORS[w])>1e-12)throw Error('10cm anchor mismatch');const rows=[];`);
 if(checkLocal&&existsSync(resolve(local,beam+'.normalized.mjs')))assert.equal(sha(readFileSync(resolve(local,beam+'.normalized.mjs'))),sha(source),'local normalized scorer differs from frozen reconstruction');
 if(beam==='co60'&&existsSync(resolve(here,'symmetry5m/frozen.json')))assert.equal(sha(source),JSON.parse(readFileSync(resolve(here,'symmetry5m/frozen.json'))).scorerSha256,'normalized scorer frozen hash mismatch (legacy hash includes absolute paths)');
 return {source,rule:normal};
}
