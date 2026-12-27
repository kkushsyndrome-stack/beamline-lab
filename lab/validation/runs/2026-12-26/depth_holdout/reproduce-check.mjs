// No transport, writes, or changes to frozen evidence.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {assertFrozen,normalizedSource,replaceOnce,sha,here,frozenInput,relocate,wideSource,local} from './reproduce.mjs';
const frozen=JSON.parse(readFileSync(resolve(here,'frozen.json')));
for(const beam of ['co60','mrl7']){
 const cached=normalizedSource(beam),tracked=normalizedSource(beam,{checkLocal:false});
 assert.equal(cached.source,tracked.source);
 console.log('PASS tracked-only reconstruction '+beam+' '+sha(tracked.source));
}
for(const name of ['engine.js','spectra.js']){
 const bytes=frozenInput(name);
 assertFrozen(bytes,frozen.inputs[name],name);
 assert.throws(()=>assertFrozen(Buffer.concat([bytes,Buffer.from('altered')]),frozen.inputs[name],name),/frozen hash mismatch/);
 console.log('PASS rejected altered '+name);
}
const wide=wideSource();
assertFrozen(wide.source,wide.spec.sourceSha256,'wide scorer');
assert.throws(()=>assertFrozen(wide.source+'altered',wide.spec.sourceSha256,'wide'),/frozen hash mismatch/);
for(const [program,isWide] of [[wide.source,true],[normalizedSource('co60').source,false],[normalizedSource('mrl7').source,false]]){
 const rebound=relocate(program,{wide:isWide});
 for(const name of ['engine.js','spectra.js'])assert(rebound.includes(JSON.stringify(resolve(local,name))));
}
console.log('PASS wide scorer and reversible path bindings');
const scorer=normalizedSource('co60').source,expected=JSON.parse(readFileSync(resolve(here,'symmetry5m/frozen.json'))).scorerSha256;
assert.throws(()=>assertFrozen(scorer+'altered',expected,'scorer'),/frozen hash mismatch/);
console.log('PASS rejected altered normalized scorer');
for(const source of ['none','xx'])assert.throws(()=>replaceOnce(source,'x','y'),/expected exactly one marker/);
assert.equal(replaceOnce('x','x','y'),'y');
console.log('PASS missing, duplicate and single replacement checks; no transport');
const cases=[
 ['run.mjs','co60','co60.json'],['run.mjs','mrl7','mrl7.json'],
 ['parity.mjs','co60','co60_parity.json'],['parity.mjs','mrl7','mrl7_parity.json'],
 ['normalized.mjs','co60','normalized/co60.json'],['normalized.mjs','mrl7','normalized/mrl7.json'],
 ['symmetry5m.mjs',null,'symmetry5m/co60.json'],
 ['wide/run.mjs','prior_seed','wide/prior_seed.json'],['wide/run.mjs','independent','wide/independent.json']
];
for(const [script,arg,result] of cases){
 const args=[resolve(here,script),...(arg?[arg]:[]),'--dry-run'];
 const dry=JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'}));
 const prior=JSON.parse(readFileSync(resolve(here,result),'utf8'));
 assert.equal(dry.transport,false,result);
 for(const key of ['beam','seed','histories'])assert.equal(dry[key],prior[key],result+' '+key);
 assert.match(dry.scorerSha256,/^[0-9a-f]{64}$/);
}
console.log('PASS '+cases.length+' dry runs matched the archived beams, seeds and history counts');
