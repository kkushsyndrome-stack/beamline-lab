// No transport, writes, or changes to frozen evidence.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {assertFrozen,normalizedSource,replaceOnce,sha,root,here} from './reproduce.mjs';
const frozen=JSON.parse(readFileSync(resolve(here,'frozen.json')));
for(const beam of ['co60','mrl7']){
 const cached=normalizedSource(beam),tracked=normalizedSource(beam,{checkLocal:false});
 assert.equal(cached.source,tracked.source);
 console.log('PASS tracked-only reconstruction '+beam+' '+sha(tracked.source));
}
for(const name of ['engine.js','spectra.js']){
 const bytes=readFileSync(resolve(root,'lab/src',name));
 assertFrozen(bytes,frozen.inputs[name],name);
 assert.throws(()=>assertFrozen(Buffer.concat([bytes,Buffer.from('altered')]),frozen.inputs[name],name),/frozen hash mismatch/);
 console.log('PASS rejected altered '+name);
}
const scorer=normalizedSource('co60').source,expected=JSON.parse(readFileSync(resolve(here,'symmetry5m/frozen.json'))).scorerSha256;
assert.throws(()=>assertFrozen(scorer+'altered',expected,'scorer'),/frozen hash mismatch/);
console.log('PASS rejected altered normalized scorer');
for(const source of ['none','xx'])assert.throws(()=>replaceOnce(source,'x','y'),/expected exactly one marker/);
assert.equal(replaceOnce('x','x','y'),'y');
console.log('PASS missing, duplicate and single replacement checks; no transport');
