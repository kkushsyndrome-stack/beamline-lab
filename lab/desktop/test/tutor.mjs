// Offline only: injected keys, WebSocket, microphone, audio and native dialog.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {readFileSync,writeFileSync,mkdirSync,cpSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {launch,base} from './driver.mjs';
// Discard inherited credentials without reading their values before any child
// process is started. Every host below gets either no key or a fake fixture.
delete process.env.BEAMLINE_OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY;
const require=createRequire(import.meta.url);
const {createVoice,context,config,LIMITS,ENDPOINT}=require('../voice.cjs');
const root=resolve(base,'../local/desktop/voice-test');mkdirSync(root,{recursive:true});
const checks=[];
function fixture({key='fixture-only-not-a-key',accepted=true}={}){
  let socket,clock=0;const events=[],sent=[],timers=new Map();let counter=0,confirmations=0;
  const voice=createVoice({getKey:()=>key,confirm:async()=>{confirmations++;return accepted;},emit:x=>events.push(x),now:()=>clock,
    schedule:(fn,ms)=>{const id=++counter;timers.set(id,{fn,ms});return id;},cancel:id=>timers.delete(id),
    open:k=>{assert.equal(k,'fixture-only-not-a-key');socket=new EventEmitter();socket.send=x=>{sent.push(x);return true;};socket.close=()=>socket.emit('close');return socket;}});
  return {voice,events,sent,timers,get socket(){return socket;},get confirmations(){return confirmations;},advance:n=>{clock+=n;}};
}
async function start(f){const ready=f.voice.begin();f.socket.emit('open');f.socket.emit('message',JSON.stringify({type:'session.updated'}));assert(await ready);}
const raw={gantry:42.127,collimator:20,couch:90,fieldWidthX:10,fieldWidthY:12,apertureShape:'jaws',patient:'DO NOT SEND',history:['DO NOT SEND']};
assert.deepEqual(context(raw),{gantry:42.13,collimator:20,couch:90,fieldWidthX:10,fieldWidthY:12,apertureShape:'jaws'});
assert.deepEqual(context({gantry:Infinity,couch:'10',fieldWidthX:99,apertureShape:'<script>'}),{});
assert(!JSON.stringify(config(context(raw))).includes('DO NOT SEND'));assert.equal(ENDPOINT,'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1');checks.push('strict numeric and shape context allowlist');
for(const options of [{key:''},{accepted:false}]){
  const f=fixture(options);assert.equal(await f.voice.begin(),false);assert.equal((await f.voice.enable(raw)).ok,false);assert.equal(f.socket,undefined);
}
checks.push('missing key and native cancellation open zero sockets');
{
  const f=fixture();assert((await f.voice.enable(raw)).ok);assert.equal(f.socket,undefined);await start(f);assert(f.voice.microphone());
  assert(f.voice.audio(new Uint8Array(4800)));assert(f.voice.end());assert(!f.voice.microphone());assert.deepEqual(f.sent.slice(-2).map(x=>x.type),['input_audio_buffer.commit','response.create']);
  f.socket.emit('message',JSON.stringify({type:'response.output_audio.delta',delta:Buffer.alloc(200).toString('base64')}));
  f.socket.emit('message',JSON.stringify({type:'conversation.item.input_audio_transcription.completed',transcript:'What is a field?'}));
  f.socket.emit('message',JSON.stringify({type:'response.output_audio_transcript.delta',delta:'A synthetic field.'}));
  f.socket.emit('message',JSON.stringify({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'show_topic',arguments:'{"topic":"field"}',call_id:'test-call'}]}}));
  assert(f.events.some(x=>x.type==='topic'&&x.topic==='field'));assert.equal(f.sent.at(-1).response.tool_choice,'none');
  f.socket.emit('message',JSON.stringify({type:'response.done',response:{status:'completed',output:[]}}));assert.equal(f.events.at(-1).state,'done');assert(!f.voice.microphone());assert.equal(f.timers.size,0);
  await start(f);assert.equal(f.sent.filter(x=>x.type==='session.update').length,2);f.voice.disable();assert.equal(await f.voice.begin(),false);
}
checks.push('PCM question commit, audio/transcript response, allowlisted tool, fresh next question, disposal');
for(const invalid of [new Uint8Array(1),new Uint8Array(24002),'not bytes']){
  const f=fixture();await f.voice.enable({});await start(f);assert.equal(f.voice.audio(invalid),false);assert(!f.voice.microphone());
}
{
  const f=fixture();await f.voice.enable({});await start(f);for(let i=0;i<40;i++)assert(f.voice.audio(new Uint8Array(24000)));assert.equal(f.voice.audio(new Uint8Array(2)),false);assert(!f.voice.microphone());
}
for(const bad of ['{"topic":"settings"}','{"topic":"beam","setGantry":20}']){
  const f=fixture();await f.voice.enable({});await start(f);f.voice.audio(new Uint8Array(4800));f.voice.end();f.socket.emit('message',JSON.stringify({type:'response.done',response:{output:[{type:'function_call',name:'show_topic',arguments:bad,call_id:'x'}]}}));assert(!f.events.some(x=>x.type==='topic'));
}
{
  const f=fixture();await f.voice.enable({});await start(f);const timeout=[...f.timers.values()][0];assert.equal(timeout.ms,LIMITS.recordMs);timeout.fn();assert(!f.voice.microphone());f.voice.disable();
  await f.voice.enable({});f.advance(LIMITS.consentMs+1);assert.equal(await f.voice.begin(),false);
}
checks.push('input alignment/size/total caps, recording timeout, consent expiration, unsafe tool rejection');
for(const invalid of ['not JSON',JSON.stringify({type:'response.done',response:{output:{bad:true}}}),JSON.stringify({type:'response.output_audio.delta',delta:'not base64!'})]){
  const f=fixture();await f.voice.enable({});await start(f);f.voice.audio(new Uint8Array(4800));f.voice.end();f.socket.emit('message',invalid);assert.equal(f.events.at(-1).type,'state');assert(!f.voice.microphone());assert.equal(f.timers.size,0);
}
{
  const f=fixture();await f.voice.enable({});await start(f);f.voice.audio(new Uint8Array(4800));f.voice.end();
  for(let i=0;i<48;i++)f.socket.emit('message',JSON.stringify({type:'response.output_audio.delta',delta:Buffer.alloc(60000).toString('base64')}));
  f.socket.emit('message',JSON.stringify({type:'response.output_audio.delta',delta:Buffer.alloc(2).toString('base64')}));assert.equal(f.events.at(-1).state,'response limit');
}
{
  let accept;const f=createVoice({getKey:()=> 'fixture-only-not-a-key',confirm:()=>new Promise(r=>{accept=r;}),emit:()=>{},open:()=>{throw Error('Must not connect');}});
  const pending=f.enable({});f.disable();accept(true);assert.equal((await pending).ok,false);assert.equal(await f.begin(),false);
}
checks.push('malformed provider events, response audio cap, close during consent');
for(const malformed of [null,[],true,42,'event',{}, {type:42}]){
  const f=fixture();await f.voice.enable({});await start(f);assert(f.voice.microphone());
  assert.doesNotThrow(()=>f.socket.emit('message',JSON.stringify(malformed)));
  assert(!f.voice.microphone());assert.equal(f.events.at(-1).state,'invalid response');assert.equal(f.timers.size,0);
}
checks.push('null/array/primitive/missing-type provider events fail closed during recording with immediate microphone permission cleanup');
for(const ending of ['completed','failed','timeout']){
  const f=fixture();await f.voice.enable({});await start(f);f.voice.audio(new Uint8Array(4800));f.voice.end();
  f.socket.emit('message',JSON.stringify({type:'response.done',response:{status:'completed',output:[]}}));
  assert(!f.voice.microphone());assert.equal(await f.voice.begin(),false);assert.equal(f.events.at(-1).state,'answering');
  const timer=[...f.timers.values()][0];assert.equal(timer.ms,LIMITS.transcriptWaitMs);
  if(ending==='timeout')timer.fn();else f.socket.emit('message',JSON.stringify({type:'conversation.item.input_audio_transcription.'+ending,transcript:'A late question.'}));
  assert.equal(f.events.at(-1).state,'done');assert.equal(f.timers.size,0);assert(f.events.some(e=>e.type==='transcript'&&e.speaker==='You'&&e.text.includes(ending==='completed'?'late question':'unavailable')));
}
checks.push('late input transcription retained after response.done; explicit failure and bounded delayed-transcript fallback release connection without microphone permission');
{
  const f=fixture();await f.voice.enable({});await start(f);const firstId=f.events.at(-1).turnId,old=f.socket;
  f.voice.stop(firstId);await start(f);const secondId=f.events.at(-1).turnId;assert.notEqual(firstId,secondId);
  const count=f.events.length;old.emit('message',JSON.stringify({type:'response.output_audio_transcript.delta',delta:'STALE EVENT'}));assert.equal(f.events.length,count);
  assert.equal(f.voice.audio(new Uint8Array(4800),firstId),false);assert.equal(f.voice.end(firstId),false);f.voice.stop(firstId);assert(f.voice.microphone());
  assert(f.voice.audio(new Uint8Array(4800),secondId));f.voice.stop(secondId);assert(!f.voice.microphone());assert.equal(f.events.at(-1).turnId,secondId);
}
checks.push('host turn identifiers reject stale socket messages and stale audio/end/stop requests without affecting the active microphone turn');
console.log('PASS host voice fixtures:',checks.length);
if(process.argv.includes('--unit')){writeFileSync(join(root,'host-checks.json'),JSON.stringify({checks,paidCalls:0},null,2));process.exit(0);}
// Assemble in an isolated location. No key is accessed by this build command.
const build=spawnSync(process.execPath,[join(base,'assemble.mjs')],{cwd:base,env:{...process.env,BL_STUDIO_WORK:root,BEAMLINE_OPENAI_API_KEY:'',OPENAI_API_KEY:''},encoding:'utf8',windowsHide:true});
assert.equal(build.status,0,build.stdout+'\n'+build.stderr);
const original=join(root,'app');
function appCopy(name,script){const folder=join(root,name);cpSync(original,folder,{recursive:true});const meta=JSON.parse(readFileSync(join(folder,'package.json'),'utf8'));writeFileSync(join(folder,'package.json'),JSON.stringify({...meta,main:'fixture.cjs'}));writeFileSync(join(folder,'fixture.cjs'),script);return folder;}
const missing=appCopy('missing',"delete process.env.BEAMLINE_OPENAI_API_KEY;delete process.env.OPENAI_API_KEY;require('./main.cjs');");
let s=await launch({app:missing,width:1200,height:900});
try{
  assert.equal(await s.ev('window.studioVoice.status().then(x=>x.configured)'),false);
  assert.equal((await s.ev('window.studioVoice.enable({patient:"NEVER SEND"})')).reason,'unconfigured');
  await s.ev("window.__host=document.createElement('div');__host.style.cssText='position:fixed;top:100px;left:40px;width:360px;z-index:99999;background:#123';document.body.append(__host);window.__tutor=BL.desktop.mountTutor(__host,{onTopic:()=>{}});true");
  await s.wait("document.querySelector('.ds-tutor-status').textContent.includes('not configured')");
  assert.equal(await s.ev("document.querySelector('.ds-tutor-actions button').disabled"),true);assert.deepEqual(s.requests,[]);assert.deepEqual(s.errors,[]);checks.push('real desktop missing-key compact offline fallback');
}finally{await s.close();}
const mocked=appCopy('mocked',`
process.env.BEAMLINE_OPENAI_API_KEY='fixture-only-not-a-key';delete process.env.OPENAI_API_KEY;
const {dialog}=require('electron'),{EventEmitter}=require('node:events');let answers=0;
dialog.showMessageBox=async(_win,options)=>{if(options.defaultId!==0||options.cancelId!==0||options.detail.length>760||!['API account','No files','five minutes','20 seconds','room data'].every(t=>options.detail.includes(t)))throw Error('Incomplete or oversized consent');return {response:answers++===0?0:1};};
const mod=require('./voice.cjs'),create=mod.createVoice;
mod.createVoice=options=>{let priorId;const stale=id=>{for(const event of [{type:'audio',data:Buffer.alloc(200)},{type:'transcript',speaker:'Tutor',text:'STALE EVENT'},{type:'topic',topic:'beam'},{type:'state',state:'done'}])options.emit({...event,turnId:id});};const v=create({...options,emit:event=>{options.emit(event);if(event.type==='state'&&event.state==='done'){priorId=event.turnId;setTimeout(()=>stale(event.turnId),150);}},open:key=>{
 if(key!=='fixture-only-not-a-key')throw Error('Unexpected test key');const ws=new EventEmitter();let responses=0;
 ws.close=()=>ws.emit('close');ws.send=e=>{if(e.type==='session.update')setTimeout(()=>ws.emit('message',JSON.stringify({type:'session.updated'})),10);
 if(e.type==='response.create')setTimeout(()=>{ws.emit('message',JSON.stringify({type:'response.output_audio.delta',delta:Buffer.alloc(200).toString('base64')}));ws.emit('message',JSON.stringify({type:'response.output_audio_transcript.delta',delta:'Synthetic <img src=x onerror=alert(1)> field explanation.'}));ws.emit('message',JSON.stringify({type:'response.done',response:{status:'completed',output:responses++?[]:[{type:'function_call',name:'show_topic',call_id:'mock',arguments:'{"topic":"field"}'}]}}));if(responses>1)setTimeout(()=>ws.emit('message',JSON.stringify({type:'conversation.item.input_audio_transcription.completed',transcript:'Late question transcript.'})),30);},10);return true;};
 setTimeout(()=>ws.emit('open'),5);return ws;
}});const begin=v.begin;v.begin=id=>{if(priorId){const old=priorId;setTimeout(()=>stale(old),40);}return begin(id);};return v;};require('./main.cjs');`);
s=await launch({app:mocked,width:1200,height:900});
try{
  await s.ev(`window.__host=document.createElement('div');__host.style.cssText='position:fixed;top:100px;left:40px;width:360px;z-index:99999;background:#123';document.body.append(__host);window.__topics=[];window.__tutor=BL.desktop.mountTutor(__host,{onTopic:x=>__topics.push(x)});
  window.__audio={stopped:0,closed:0,played:0,mics:0,cancelled:0};window.__players=[];
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{__audio.mics++;return {getTracks:()=>[{stop:()=>__audio.stopped++}]};}});
  window.AudioContext=class{constructor(){this.sampleRate=24000;this.currentTime=0;this.destination={};}resume(){return Promise.resolve();}close(){__audio.closed++;return Promise.resolve();}createMediaStreamSource(){return {connect(){},disconnect(){}};}createScriptProcessor(){return window.__processor={connect(){},disconnect(){}};}createBuffer(n,len,rate){return {duration:len/rate,getChannelData:()=>new Float32Array(len)};}createBufferSource(){const p={connect(){},disconnect(){},start(){__audio.played++;},stop(){__audio.cancelled++;}};__players.push(p);return p;}};true`);
  await s.wait("!document.querySelector('.ds-tutor-actions button').disabled");
  const payloadPreview=await s.ev("document.querySelector('.ds-tutor-details pre').textContent");
  assert(payloadPreview.includes('session.update')&&payloadPreview.includes('wss://api.openai.com/')&&payloadPreview.includes('input_audio_buffer.append'));
  assert(!payloadPreview.includes('fixture-only-not-a-key'));
  assert.equal(await s.ev("document.querySelector('.ds-tutor-details').open"),false);
  checks.push('exact host payload and destination available before consent without an API key in the preview');
  await s.click('.ds-tutor-actions button');await s.wait("document.querySelector('.ds-tutor-status').textContent.includes('Kept offline')");assert.equal(await s.ev('__audio.mics'),0);
  await s.click('.ds-tutor-actions button');await s.wait("!document.querySelector('.ds-tutor-actions button:nth-child(2)').disabled");
  const pos=await s.ev("(()=>{const r=document.querySelector('.ds-tutor-actions button:nth-child(2)').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await s.send('Input.dispatchMouseEvent',{...pos,type:'mousePressed',button:'left',buttons:1,clickCount:1});await s.wait('!!window.__processor?.onaudioprocess');
  await s.ev("__processor.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(4096)}});true");
  await s.send('Input.dispatchMouseEvent',{...pos,type:'mouseReleased',button:'left',buttons:0,clickCount:1});await s.wait("document.querySelector('.ds-tutor-status').textContent.includes('Tutor is speaking')");
  assert.equal(await s.ev("document.querySelector('.ds-tutor-actions button:nth-child(2)').disabled"),true);
  assert.equal(await s.ev("document.querySelector('.ds-tutor-actions button:nth-child(3)').disabled"),false);
  assert(await s.ev("document.querySelector('.ds-tutor-transcript').textContent.includes('Late question transcript')"));
  assert.deepEqual(await s.ev("Array.from(document.querySelectorAll('.ds-tutor-transcript strong'),e=>e.textContent.trim())"),['You:','Tutor:']);
  await s.ev('__players[0].onended();true');assert.equal(await s.ev("document.querySelector('.ds-tutor-actions button:nth-child(2)').disabled"),true);
  await s.ev('__players[1].onended();true');await s.wait("document.querySelector('.ds-tutor-status').textContent.includes('Ready for another')");
  assert.deepEqual(await s.ev('__topics'),['field']);assert.equal(await s.ev('__audio.stopped'),1);assert.equal(await s.ev('__audio.played'),2);assert.equal(await s.ev("document.querySelector('.ds-tutor-transcript img')===null"),true);
  assert(await s.ev("document.querySelector('.ds-tutor-transcript').textContent.includes('<img')"));
  assert(await s.ev("document.querySelector('.ds-tutor').getBoundingClientRect().width<=360"));
  const secondPos=await s.ev("(()=>{const r=document.querySelector('.ds-tutor-actions button:nth-child(2)').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await s.send('Input.dispatchMouseEvent',{...secondPos,type:'mousePressed',button:'left',buttons:1,clickCount:1});await s.pause(100);
  await s.wait('__audio.mics===2&&!!window.__processor?.onaudioprocess');
  await s.ev("__processor.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(4096)}});true");
  await s.send('Input.dispatchMouseEvent',{...secondPos,type:'mouseReleased',button:'left',buttons:0,clickCount:1});
  await s.wait("document.querySelector('.ds-tutor-status').textContent.includes('Tutor is speaking')");
  await s.click('.ds-tutor-actions button:nth-child(3)');await s.pause(250);assert.equal(await s.ev('__audio.cancelled'),2);assert.equal(await s.ev('__audio.played'),4);assert.equal(await s.ev("document.querySelector('.ds-tutor-actions button:nth-child(2)').disabled"),false);
  assert.equal(await s.ev("document.querySelector('.ds-tutor-transcript').textContent.includes('STALE EVENT')"),false);assert.deepEqual(await s.ev('__topics'),['field','field']);
  const thirdPos=await s.ev("(()=>{const r=document.querySelector('.ds-tutor-actions button:nth-child(2)').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await s.ev("AudioContext.prototype.resume=function(){delete AudioContext.prototype.resume;AudioContext.prototype.resume=async()=>{};return new Promise(resolve=>{window.__releaseResume=resolve})};true");
  await s.send('Input.dispatchMouseEvent',{...thirdPos,type:'mousePressed',button:'left',buttons:1,clickCount:1});await s.wait('__audio.mics===3&&!!window.__releaseResume');
  assert(!await s.ev("document.querySelector('.ds-tutor-status').textContent.includes('Listening while held')"));
  await s.send('Input.dispatchMouseEvent',{...thirdPos,type:'mouseReleased',button:'left',buttons:0,clickCount:1});
  await s.wait("__audio.stopped===3&&!document.querySelector('.ds-tutor-actions button:nth-child(2)').disabled");
  await s.send('Input.dispatchMouseEvent',{...thirdPos,type:'mousePressed',button:'left',buttons:1,clickCount:1});await s.wait('__audio.mics===4&&!!window.__processor?.onaudioprocess');
  const closed=await s.ev('__audio.closed');
  await s.ev('__releaseResume();true');await s.pause(200);
  assert(await s.ev("document.querySelector('.ds-tutor-status').textContent.includes('Listening while held')"));
  assert.equal(await s.ev('__audio.closed'),closed);assert.equal(await s.ev('__audio.played'),4);assert.equal(await s.ev('__audio.stopped'),3);assert.deepEqual(await s.ev('__topics'),['field','field']);assert.equal(await s.ev("document.querySelector('.ds-tutor-transcript').textContent.includes('STALE EVENT')"),false);
  await s.ev("__processor.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(4096)}});true");
  await s.send('Input.dispatchMouseEvent',{...thirdPos,type:'mouseReleased',button:'left',buttons:0,clickCount:1});
  await s.wait('__audio.played===6&&__audio.stopped===4');
  await s.ev('__players.slice(-2).forEach(player=>player.onended());true');
  await s.wait("!document.querySelector('.ds-tutor-actions button:nth-child(2)').disabled");
  checks.push('a cancelled microphone resume cannot interrupt capture or PCM on a subsequent question');
  await s.send('Input.dispatchMouseEvent',{...thirdPos,type:'mousePressed',button:'left',buttons:1,clickCount:1});await s.wait('__audio.mics===5&&!!window.__processor?.onaudioprocess');
  await s.ev('__host.hidden=true;true');await s.wait('__audio.stopped===5');assert.equal(await s.ev('window.studioVoice.status().then(x=>x.enabled)'),false);
  await s.send('Input.dispatchMouseEvent',{...thirdPos,type:'mouseReleased',button:'left',buttons:0,clickCount:1});
  await s.ev('__tutor.dispose();true');assert.equal(await s.ev("!!document.querySelector('.ds-tutor')"),false);assert.equal(await s.ev('window.studioVoice.status().then(x=>x.enabled)'),false);assert.deepEqual(s.requests,[]);assert.deepEqual(s.errors,[]);
  checks.push('real native consent cancellation/accept with fake key, trusted hold, mock PCM mic/audio, transcript escaping, topic callback, 360px fit, hide while recording and disposal');
  checks.push('queued playback retains Stop, blocks overlapping questions, naturally drains then enables Talk; Stop cancels all remaining speech; delayed input transcript reaches accessible UI');
  checks.push('queued stale IPC audio/transcript/topic/done after Stop and during a later turn cannot restart playback, alter transcript/topics or release the new microphone');
}finally{await s.close();}
writeFileSync(join(root,'checks.json'),JSON.stringify({checks,paidCalls:0,microphoneDevicesOpened:0,limits:LIMITS},null,2));
console.log('PASS tutor offline integration:',checks.length,'checks; evidence',join(root,'checks.json'));
