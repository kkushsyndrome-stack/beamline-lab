// Repeat the same holdout seeds with the stock sparse depth scorer. No new fitting.
import {frozenRule,normalizedSource,replaceOnce,sha,transport} from './reproduce.mjs';
import assert from 'node:assert/strict';
const beam=process.argv[2],{base,stock}=normalizedSource(beam);
let code=base;
for(const marker of ['const NR =','const at = (c,']) {
 const old=code.split('\n').find(l=>l.startsWith(marker)),replacement=stock.split('\n').find(l=>l.startsWith(marker));
 assert(old&&replacement);
 code=replaceOnce(code,old,replacement);
}
code=replaceOnce(code,'for(const d of RULE.depths)','for(const d of [5,10,20])');
const run={histories:frozenRule.histories,seed:frozenRule.seeds[beam]};
if(process.argv.includes('--dry-run')){
 console.log(JSON.stringify({beam,...run,scorerSha256:sha(code),transport:false}));
}else await transport(code,beam,run);
