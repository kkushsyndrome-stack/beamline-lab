// Rebuild the small host-only transport with the exact dependency versions
// in the desktop lockfile. The Windows application does not load Node modules
// from the learner's computer. The standalone page never uses this code.
import { buildSync, version } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire, builtinModules } from 'node:module';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const dir=import.meta.dirname,require=createRequire(import.meta.url);
const manifest=JSON.parse(readFileSync(join(dir,'package.json'),'utf8'));
const src=dirname(require.resolve('ws'));
const ws=JSON.parse(readFileSync(join(src,'package.json'),'utf8'));
assert.equal(ws.version,manifest.dependencies.ws);
assert.equal(version,manifest.devDependencies.esbuild);
const licence=readFileSync(join(src,'LICENSE'),'utf8').replace(/\r\n/g,'\n').trim();
assert.equal(readFileSync(join(dir,'LICENSE.ws.txt'),'utf8').replace(/\r\n/g,'\n').trim(),licence);
const build=buildSync({
  absWorkingDir:dir, entryPoints:[join(src,'lib','websocket.js')], bundle:true,
  platform:'node',format:'cjs',target:'node22',write:false,metafile:true,
  legalComments:'inline',minify:true,charset:'ascii',
  define:{'process.env.WS_NO_BUFFER_UTIL':'"1"','process.env.WS_NO_UTF_8_VALIDATE':'"1"'},
  banner:{js:'// ws '+ws.version+' client. Built by build-voice-client.mjs with esbuild '+version+'.\n/*\n'+licence+'\n*/'}
});
for(const out of Object.values(build.metafile.outputs))for(const imp of out.imports)
  assert(imp.external&&builtinModules.includes(imp.path.replace(/^node:/,'')),'Unbundled module '+imp.path);
const bytes=build.outputFiles[0].text.replace(/\r\n/g,'\n');
const sum=createHash('sha256').update(bytes).digest('hex');
const output=join(dir,'studio-ws.cjs'),digest=join(dir,'studio-ws.sha256');
if (process.argv.includes('--check')) {
  assert.equal(readFileSync(output,'utf8').replace(/\r\n/g,'\n'),bytes);
  assert.equal(readFileSync(digest,'utf8').trim(),sum);
} else {
  writeFileSync(output,bytes);
  writeFileSync(digest,sum+'\n');
}
const client=require(output);
assert.equal(typeof client,'function');
assert.equal(client.OPEN,1);
assert.equal(client.Server,undefined);
console.log('Verified ws '+ws.version+' client '+sum);
