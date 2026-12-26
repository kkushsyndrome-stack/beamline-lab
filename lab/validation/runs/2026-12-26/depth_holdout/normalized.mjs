import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../../../../..'),out=resolve(here,'normalized'),local=resolve(root,'lab/local/finish/depth');mkdirSync(out,{recursive:true});
const frozen=JSON.parse(readFileSync(resolve(here,'frozen.json')));
if(process.argv[2]==='freeze'){
 assert(!existsSync(resolve(out,'frozen.json')));
 const {boot}=await import(pathToFileURL(resolve(root,'lab/tools/dom.mjs')).href);
 const {BL}=boot({mods:['mods/a_beams.js','mods/a_machines.js','mods/tps_calc.js'],content:['content/00_refs.js'],quiet:true});
 const anchors={},hashes={};for(const file of ['mods/a_beams.js','mods/tps_calc.js']){const bytes=readFileSync(resolve(root,'lab/src',file));hashes[file]=createHash('sha256').update(bytes).digest('hex');writeFileSync(resolve(local,file.split('/').at(-1)+'.anchor.snapshot'),bytes);}
 for(const [beam,id] of [['co60','co60'],['mrl7','x7mrl']]){const m=BL.beams.get(id),G=m.sad/m.ssd0;anchors[beam]=Object.fromEntries(frozen.widths.map(w=>[w,BL.tpscalc.eqSquare(w*G,id,m.ssd0)/G]));}
 writeFileSync(resolve(out,'frozen.json'),JSON.stringify({frozenAt:new Date().toISOString(),formula:'eqSquare(w*G,id,ssd0)/G * f(w,d)/f(w,10); G=sad/ssd0',gates:frozen.gates,widths:frozen.widths,depths:frozen.depths,histories:1000000,seeds:{co60:6261311,mrl7:6261312},anchors,hashes},null,2)+'\n');console.log('normalized rule frozen');process.exit(0);
}
const rule=JSON.parse(readFileSync(resolve(out,'frozen.json'))),beam=process.argv[2];assert(['co60','mrl7'].includes(beam));
let code=readFileSync(resolve(local,beam+'.mjs'),'utf8');
code=code.replace('const side=(d,w)=>','const baseSide=(d,w)=>');
code=code.replace('const rows=[];',`const ANCHORS=${JSON.stringify(rule.anchors[beam])};const side=(d,w)=>ANCHORS[w]*baseSide(d,w)/baseSide(10,w);for(const w of RULE.widths)if(Math.abs(side(10,w)-ANCHORS[w])>1e-12)throw Error('10cm anchor mismatch');const rows=[];`);
process.argv=[process.argv[0],process.argv[1],beam,String(rule.histories),String(rule.seeds[beam])];
const file=resolve(local,beam+'.normalized.mjs');writeFileSync(file,code);await import(pathToFileURL(file).href);
