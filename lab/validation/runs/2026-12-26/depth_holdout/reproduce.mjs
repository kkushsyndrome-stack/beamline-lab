// Rebuild the frozen scorer without executing it or trusting ignored generated modules.
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname,win32} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
export const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../../../../..'),local=resolve(root,'lab/local/finish/depth');
export const sha=x=>createHash('sha256').update(x).digest('hex');
export function assertFrozen(bytes,expected,label){assert.equal(sha(bytes),expected,label+' frozen hash mismatch');}
export function replaceOnce(source,a,b){
 assert.equal(source.split(a).length,2,'expected exactly one marker: '+a);
 return source.replace(a,()=>b);
}

// These are provenance inputs. Never read or execute code from the archived checkout path.
const revision='79aa88645dea93b144200d98e2fecd373bf76970';
const record='bf9039fb43cc9926c6530e8ecadfd9b0973de173';
function fromGit(rev,file){
 try{return execFileSync('git',['show',rev+':'+file],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});}
 catch(cause){throw new Error('Cannot read the archived input '+rev+':'+file+'. A checkout with its history is required.',{cause});}
}
function ruleFile(file){
 const data=readFileSync(resolve(here,file),'utf8').replace(/\r\n/g,'\n');
 const original=fromGit(record,'lab/validation/runs/2026-12-26/depth_holdout/'+file);
 assertFrozen(data,sha(original),file);
 return JSON.parse(data);
}
export const frozenRule=ruleFile('frozen.json'), normalRule=ruleFile('normalized/frozen.json');
const text=fromGit(record,'lab/validation/runs/2026-12-26/depth_holdout/REPRODUCE.md');
const location=/recorded .([A-Z]:\/[A-Za-z0-9_./-]+). location/.exec(text);
assert(location,'missing historical checkout label in the pinned record');
const label=location[1];
const archivedPath=(dir,n)=>JSON.stringify(win32.join(label,dir,n));
const archivedImport=n=>"from 'file:///"+label+"/lab/tools/"+n+"'";
const runtimeImport=n=>'from '+JSON.stringify(pathToFileURL(resolve(root,'lab/tools',n)).href);
const cachedDir='lab/local/finish/depth';
const inputs={
 'engine.js':['lab/src/engine.js','engine.js',true],
 'spectra.js':['lab/src/spectra.js','spectra.js',false],
 'strip_square.source.txt':['lab/tools/strip_square.mjs','strip_square',true]
};
export function frozenInput(name){
 assert(Object.hasOwn(inputs,name),'unknown frozen input');
 const [file,key,crlf]=inputs[name];
 const git=fromGit(revision,file);
 const bytes=Buffer.from(crlf?git.replace(/\r?\n/g,'\r\n'):git);
 assertFrozen(bytes,frozenRule.inputs[key],name);
 return bytes;
}
export function materializeInputs(){
 const files=Object.keys(inputs).map(name=>[resolve(local,name),frozenInput(name),name]);
 mkdirSync(local,{recursive:true});
 for(const [file,bytes,name] of files){
  if(!existsSync(file))writeFileSync(file,bytes,{flag:'wx'});
  assertFrozen(readFileSync(file),sha(bytes),'local '+name);
 }
}

// Both archived scorers incorporate the original checkout into their hashes. Rebind
// only the two imports and two verified file names after checking the original text.
export function relocate(source,{wide=false}={}){
 const pairs=['files.mjs','dom.mjs'].map(n=>[archivedImport(n),runtimeImport(n)]);
 for(const n of ['engine.js','spectra.js']){
  pairs.push([archivedPath(wide?'lab/src':cachedDir,n),JSON.stringify(resolve(local,n))]);
 }
 let runtime=source;
 for(const [oldPath,newPath] of pairs)runtime=replaceOnce(runtime,oldPath,newPath);
 let restored=runtime;
 for(const [oldPath,newPath] of pairs.slice().reverse())restored=replaceOnce(restored,newPath,oldPath);
 assert(restored===source,'path rebinding changed the scorer');
 return runtime;
}
function checkGenerated(name,archived){
 const file=resolve(local,name);
 if(!existsSync(file))return;
 const cached=readFileSync(file),portable=relocate(archived);
 // Original copies use single-quoted imports. Check the complete bytes in both formats.
 assert(sha(cached)===sha(archived)||sha(cached)===sha(portable),'local generated scorer differs from frozen reconstruction: '+name);
}
export async function transport(source,beam,run,{wide=false}={}){
 const code=relocate(source,{wide});
 materializeInputs();
 process.argv=[process.argv[0],process.argv[1],beam,String(run.histories),String(run.seed)];
 // The generated program has only absolute file: and node: imports. Run the checked
 // string directly so a stale generated module in the ignored folder cannot be loaded.
 await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
export function normalizedSource(beam,{checkLocal=true}={}){
 assert(['co60','mrl7'].includes(beam),'beam must be co60 or mrl7');
 const rule=frozenRule,normal=normalRule;
 for(const n of Object.keys(inputs)){
  const bytes=frozenInput(n),file=resolve(local,n);
  if(checkLocal&&existsSync(file))assertFrozen(readFileSync(file),sha(bytes),'local '+n);
 }
 const stock=frozenInput('strip_square.source.txt').toString('utf8');
 let source=stock;
const swap=(a,b)=>{source=replaceOnce(source,a,b);};
for(const n of ['files.mjs','dom.mjs'])swap("from './"+n+"'",archivedImport(n));
for(const n of ['engine.js','spectra.js'])swap("join(src, '"+n+"')",archivedPath(cachedDir,n));
const rowLine=source.split('\n').find(l=>l.startsWith('const NR = 83,'));swap(rowLine,'const NR = 220, rowOf = x => x >= 0 && x < 22 ? Math.floor(x * 10) : -1;');
const atLine=source.split('\n').find(l=>l.startsWith('const at = (c, d, w) =>'));swap(atLine,'const at = (c,d,w) => {let s=0;for(let r=Math.round((d-1)*10);r<Math.round((d+1)*10);r++)s+=cell(c,r,w);return s/2;};');
assert.equal(source.split('const show = (q, n, plus)').length,2,'scorer truncation marker');
source=source.slice(0,source.indexOf('const show = (q, n, plus)'));
source+=`\nconst RULE=${JSON.stringify(rule)};\nconst logAt=(p,x)=>{if(x<p[0][0]||x>p.at(-1)[0])throw Error('domain');let i=0;while(i<p.length-2&&x>p[i+1][0])i++;let [a,b]=[p[i],p[i+1]],f=Math.log(x/a[0])/Math.log(b[0]/a[0]);return Math.exp(Math.log(a[1])+f*Math.log(b[1]/a[1]));};\nconst map=RULE.mapping[name==='co60'?'a_co60':'a_mrl7'];\nconst side=(d,w)=>{let a=d<=10?5:10,b=d<=10?10:20;let sa=logAt(map[a].map(p=>[p.widthCm,p.sideCm]),w),sb=logAt(map[b].map(p=>[p.widthCm,p.sideCm]),w);return Math.exp(Math.log(sa)+(d-a)/(b-a)*Math.log(sb/sa));};\nconst rows=[];for(const d of RULE.depths)for(const w of RULE.widths){let s=side(d,w),q=est(v=>100*(at(v.squareD,d,s)/at(v.stripD,d,w)-1)),limit=d===10?0.5:2.5;rows.push({depthCm:d,widthCm:w,sideCm:s,errorPercent:q[0],sePercent:q[1],limitPercent:limit,outside:Math.abs(q[0])>limit});}\nconst symmetry=name==='co60'?RULE.widths.map(w=>{let q=est(v=>100*(at(v.stripY,10,w)/at(v.stripZ,10,w)-1));return {widthCm:w,errorPercent:q[0],sePercent:q[1],outside:Math.abs(q[0])>3*q[1]};}):null;\nconsole.log(JSON.stringify({beam:name,seed,histories:per*NB,engineSha256:createHash('sha256').update(original).digest('hex'),cpuSeconds:(cpu.user+cpu.system)/1e6,rows,symmetry}));\n`;

 const base=source;
 if(checkLocal)checkGenerated(beam+'.mjs',base);
 source=replaceOnce(source,'const side=(d,w)=>','const baseSide=(d,w)=>');
 source=replaceOnce(source,'const rows=[];',`const ANCHORS=${JSON.stringify(normal.anchors[beam])};const side=(d,w)=>ANCHORS[w]*baseSide(d,w)/baseSide(10,w);for(const w of RULE.widths)if(Math.abs(side(10,w)-ANCHORS[w])>1e-12)throw Error('10cm anchor mismatch');const rows=[];`);
 if(checkLocal)checkGenerated(beam+'.normalized.mjs',source);
 if(beam==='co60')assertFrozen(source,ruleFile('symmetry5m/frozen.json').scorerSha256,'normalized scorer');
 return {source,base,stock,rule:normal};
}
export function wideSource(){
 let source=replaceOnce(normalizedSource('co60').source,'NX = 160, NY = 400, YC = 50','NX = 160, NY = 800, YC = 100');
 for(const name of ['engine.js','spectra.js'])source=replaceOnce(source,archivedPath(cachedDir,name),archivedPath('lab/src',name));
 const spec=ruleFile('wide/frozen.json');
 assertFrozen(source,spec.sourceSha256,'wide scorer');
 return {source,spec};
}
export function verifyRule(name){return ruleFile(name);}
