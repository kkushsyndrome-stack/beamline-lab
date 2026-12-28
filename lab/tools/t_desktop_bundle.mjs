// Cross-platform test for the offline desktop resources. No Electron download.
import { mkdirSync,readFileSync,mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import assert from 'node:assert/strict';
import { lab } from './files.mjs';
const parent=join(lab,'local','desktop','assembly-tests');
mkdirSync(parent,{recursive:true});
const work=mkdtempSync(join(parent,'check-'));
process.env.BL_STUDIO_WORK=work;
const { assemble,sha,version }=await import('../desktop/assemble.mjs');
const target=assemble();
const source=path=>readFileSync(join(target,path),'utf8');
const pkg=JSON.parse(source('package.json'));
const {assets,policy}=JSON.parse(source('bundle.json'));
assert.equal(pkg.main,'main.cjs');
assert.equal(pkg.version,version);
for(const file of ['main.cjs','preload.cjs','exports.cjs','voice.cjs','studio-ws.cjs']){
  new Script(source(file),{filename:file});
  assert(!Object.hasOwn(assets,file),'Host-only module exposed to a page');
}
for(const [name,expected] of Object.entries(assets)){
  assert(!/(?:^|\/)(?:\.\.?|node_modules|local|test|\.git)(?:\/|$)/.test(name));
  assert.equal(sha(readFileSync(join(target,'public',name))),expected,'asset hash '+name);
}
const html=source('public/index.html');
assert.equal((html.match(/<title>/g)||[]).length,1);
assert(html.includes('data-desktop="studio"'));
assert(!html.includes('id="bl-studio-data"'));
const order=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]);
for(const file of [...order,...[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(x=>x[1])])
  assert(Object.hasOwn(assets,file),'unbundled dependency '+file);
assert(order.includes('runtime/babylon.js')&&order.indexOf('program.js')<order.indexOf('ui/10-window.js'));
assert(order.indexOf('ui/10-window.js')<order.indexOf('start.js'));
const body=html.match(/<script id="src-engine">([\s\S]*?)<\/script>/)?.[1];
assert(body&&policy.includes("'sha256-"+sha(body,'base64')+"'"));
assert(!policy.includes("'unsafe-eval'"));
assert(policy.includes("object-src 'none'")&&policy.includes("form-action 'none'"));
assert(policy.includes("media-src 'self' blob:")&&policy.includes("connect-src 'self' blob: data:"));
assert(!policy.includes('https:')&&!policy.includes('wss:'));
for(const file of ['room-detail.json','cart.json','cart.webp','terrazzo.jpg','terrazzo-normal.jpg','terrazzo-arm.jpg','oak.jpg','studio-light.webp','horizon.webp']){
  assert(assets['assets/'+file],'missing room resource '+file);
}
for(const [id,signature] of Object.entries({
  beam:'c46278ae134ddf59b34d2b254a69bb16371cc33d6af44cb9c21da9300f6aff78',
  leaves:'f5b06c2cac544a401cb85e36fef7a1e2548b69074438fc38dbeae36b67dde940',
  field:'ab0392bd70977bd778a8f6b96e0f9db58fb1228d31b3a2e1235ca5f64fdce777'
})){
  assert.equal(assets['assets/explain-'+id+'.mp3'],signature,'recording must match the sentence timings for '+id);
}
for(const module of ['54-room-materials','55-room-detail','57-leaves','59-tutor','60-explain']){
  const i=order.indexOf('ui/'+module+'.js');
  assert(i>order.indexOf('ui/10-window.js')&&i<order.indexOf('start.js'),module+' must be ready before startup');
}
assert.equal(assets['runtime/babylon.js'],readFileSync(join(lab,'vendor','studio','babylon.sha256'),'utf8').trim());
for(const name of ['room','scanner','tracks','dose','spins','volume','detector','geometry']){
  const file='assets/'+name+'.webp';
  assert(assets[file]);
  const bytes=readFileSync(join(target,'public',file));
  assert(bytes.length>6000&&bytes.subarray(8,12).toString()==='WEBP','Missing image data '+name);
}
const browser=readFileSync(join(work,'web','Beamline-Lab-desktop.html'),'utf8');
assert(browser.includes('id="bl-studio-data"')&&!browser.includes('src="ui/10-window.js"'));
assert(!browser.includes('BEAMLINE_OPENAI_API_KEY')&&!browser.includes('wss://api.openai.com/'));
console.log('PASS offline desktop assembly, '+Object.keys(assets).length+' resources, eight previews and separate browser export');
