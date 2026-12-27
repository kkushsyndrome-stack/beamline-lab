import {normalizedSource,transport,verifyRule} from './reproduce.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),out=resolve(here,'symmetry5m');mkdirSync(out,{recursive:true});
const {source}=normalizedSource('co60'),sha=createHash('sha256').update(source).digest('hex');
if(process.argv[2]==='freeze'){
 assert(!existsSync(resolve(out,'frozen.json')));const original=JSON.parse(readFileSync(resolve(here,'normalized/frozen.json')));
 writeFileSync(resolve(out,'frozen.json'),JSON.stringify({frozenAt:new Date().toISOString(),seed:6261321,histories:5000000,batches:20,scorerSha256:sha,widths:original.widths,depthCm:10,gate:'all17 parallel-strip y/z residuals individually within3 paired jackknife SE; no floor, no altered tolerance, report every failure',normalizedRule:'unchanged saved normalized scorer; incidental dose results not used to alter prior outcomes',prior:'normalized/co60.json seed6261311 contains3/17 symmetry failures and remains unchanged'},null,2)+'\n');console.log('5M independent symmetry gate frozen');process.exit(0);
}
const rule=verifyRule('symmetry5m/frozen.json');assert.equal(rule.scorerSha256,sha);
if(process.argv.includes('--dry-run')){console.log(JSON.stringify({beam:'co60',histories:rule.histories,seed:rule.seed,scorerSha256:sha,transport:false}));process.exit(0);}
await transport(source,'co60',rule);
