// Repeat the same holdout seeds with the stock sparse depth scorer. No new fitting.
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),local=resolve(here,'../../../../local/finish/depth'),beam=process.argv[2];
assert(['co60','mrl7'].includes(beam));
let code=readFileSync(resolve(local,beam+'.mjs'),'utf8'),stock=readFileSync(resolve(local,'strip_square.source.txt'),'utf8');
for(const marker of ['const NR =','const at = (c,']) {
 const old=code.split('\n').find(l=>l.startsWith(marker)),replacement=stock.split('\n').find(l=>l.startsWith(marker));assert(old&&replacement);code=code.replace(old,replacement);
}
code=code.replace('for(const d of RULE.depths)','for(const d of [5,10,20])');
const path=resolve(local,beam+'.parity.mjs');writeFileSync(path,code);process.argv=[process.argv[0],process.argv[1],beam,'1000000',beam==='co60'?'6261301':'6261302'];
await import(pathToFileURL(path).href);
