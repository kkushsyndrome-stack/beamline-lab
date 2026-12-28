// Isolated transport integration. No production keys, physical inputs or external connections.
import {launch,local} from './driver.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {writeFileSync,readFileSync,mkdtempSync,mkdirSync,cpSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {once} from 'node:events';
const work=join(local,'voice-device');
mkdirSync(work,{recursive:true});
delete process.env.BEAMLINE_OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY;
const appRequire=createRequire(import.meta.url);
const {WebSocketServer}=appRequire('ws'),asar=appRequire('@electron/asar');
const pkg=process.env.BL_STUDIO_EXE&&resolve(process.env.BL_STUDIO_EXE,'../resources/app.asar');
const app=process.env.BL_STUDIO_APP||join(local,'build','app');
const sha=x=>createHash('sha256').update(readFileSync(x)).digest('hex');
const report={package:pkg?sha(pkg):null,mode:'Synthetic silence via Chromium fake audio source and real permissions. Loopback replacement endpoint. Mocked native consent. No external API calls.',connections:0,frames:0,bytes:0,events:[],errors:[]};
const scratch=mkdtempSync(join(work,'voice-loop-'));
const portServer=new WebSocketServer({host:'127.0.0.1',port:0,perMessageDeflate:false});
await once(portServer,'listening');
const port=portServer.address().port;
portServer.on('connection',(socket,req)=>{
 report.connections++;assert.equal(req.socket.remoteAddress,'127.0.0.1');
 assert.equal(req.headers.authorization,'Bearer synthetic-key');
 const send=o=>socket.send(JSON.stringify(o));
 socket.on('message',bytes=>{
  const e=JSON.parse(bytes.toString('utf8'));
  if (e.type==='input_audio_buffer.append'){
    const b=Buffer.from(e.audio,'base64');report.frames++;report.bytes+=b.length;
    assert(b.length>0&&b.length<=24000);return;
  }
  report.events.push(e.type);
  if(e.type==='session.update'){
    assert.equal(e.session.model,'gpt-realtime-2.1');
    assert.equal(e.session.audio.input.turn_detection,null);
    assert.equal(e.session.audio.input.format.rate,24000);
    assert(e.session.instructions.includes('"gantry":22'));
    send({type:'session.updated'});
  }
  if(e.type==='response.create'){
    if(!e.response){
      send({type:'response.done',response:{status:'completed',output:[{type:'function_call',name:'show_topic',call_id:'loop',arguments:'{"topic":"field"}'}]}});
    }else{
      assert.equal(e.response.tool_choice,'none');
      send({type:'response.output_audio.delta',delta:Buffer.alloc(14400).toString('base64')});
      send({type:'response.output_audio_transcript.delta',delta:'This is a local test. Compare the two field outlines.'});
      send({type:'response.done',response:{status:'completed',output:[]}});
      setTimeout(()=>send({type:'conversation.item.input_audio_transcription.completed',transcript:'Synthetic input.'}),120);
    }
  }
 });
});
function wrapper(port){
  const {app,dialog}=require('electron'),assert=require('node:assert/strict');
  process.env.BEAMLINE_OPENAI_API_KEY='synthetic-key';delete process.env.OPENAI_API_KEY;
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture',require('node:path').join(__dirname,'silence.wav'));
  assert(app.commandLine.hasSwitch('use-fake-device-for-media-stream'));
  assert(app.commandLine.hasSwitch('use-file-for-fake-audio-capture'));
  // Interpose only the connection destination. Use the actual bundled client.
  const file=require.resolve('./studio-ws.cjs'),Real=require(file);
  require.cache[file].exports=class extends Real{
    constructor(url,options){
      assert.equal(url,'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1');
      assert.equal(options.followRedirects,false);assert.equal(options.rejectUnauthorized,true);
      super('ws://127.0.0.1:'+port+'/',options);
    }
  };
  let count=0;
  dialog.showMessageBox=async(win,options)=>{
    assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);
    assert(options.detail.includes('"gantry":22')&&options.detail.includes('OpenAI'));
    return {response:count++===0?0:1};
  };
  require('./main.cjs');
}
let s;
try{
 if(pkg)asar.extractAll(pkg,scratch);
 else cpSync(app,scratch,{recursive:true});
 const wav=Buffer.alloc(44+48000*2*3);
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
 wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
 wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);writeFileSync(join(scratch,'silence.wav'),wav);
 writeFileSync(join(scratch,'fixture.cjs'),'('+wrapper.toString()+')('+port+');');
 const meta=JSON.parse(readFileSync(join(scratch,'package.json'),'utf8'));meta.main='fixture.cjs';writeFileSync(join(scratch,'package.json'),JSON.stringify(meta));
 s=await launch({app:scratch,width:920,height:660,mute:true});
 const {ev,wait,click,pause}=s;
 const status="document.querySelector('.ds-tutor-status')?.innerText";
 const deny=async()=>ev("navigator.mediaDevices.getUserMedia({audio:true,video:false}).then(s=>{s.getTracks().forEach(t=>t.stop());return 'allowed'},e=>e.name)");
 const shot=async name=>writeFileSync(join(work,name+'.png'),Buffer.from((await s.send('Page.captureScreenshot',{format:'png',fromSurface:true})).data,'base64'));
 await ev("BL.studio.visit('room');true");
 await wait("BL.$('machines-3d')?.dataset.renderer==='studio'");
 await ev("BL.machlab.roomSet({g:22,c:14,t:0});true");
 const before=await ev("JSON.stringify(BL.machlab.roomState().room)");
 await click('#machines-room-explain');
 await click('.ds-explain-live > summary');
 await wait("!document.querySelector('.ds-tutor-actions button').disabled");
 async function fits(label,selector){
   const r=await ev("(()=>{const b=document.querySelector('#ds-explain .ui-modal-body'),t=document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect(),v=b.getBoundingClientRect();return {top:t.top,bottom:t.bottom,clipTop:v.top,clipBottom:v.bottom,width:t.width,overflow:b.scrollWidth-b.clientWidth}})()");
   report[label]=r;
   assert(r.width>10&&r.top>=r.clipTop-1&&r.bottom<=r.clipBottom+1&&r.overflow<=2,'clipped '+label+' '+JSON.stringify(r));
 }
 await fits('initial','.ds-tutor-actions button');
 await shot('live-off');
 await click('.ds-tutor-details summary');await pause(120);await shot('live-data');
 await click('.ds-tutor-details summary');assert.equal(report.connections,0);
 await click('.ds-tutor-actions button');await wait(status+".includes('Kept offline')");
 report.afterDecline=await deny();assert.equal(report.afterDecline,'NotAllowedError');
 await click('.ds-tutor-actions button');await wait(status+".includes('Enabled for five minutes')");
 report.afterConsent=await deny();assert.equal(report.afterConsent,'NotAllowedError');
 assert.equal(report.connections,0);
 const pos=await ev("(()=>{const el=document.querySelector('.ds-tutor-actions button:nth-child(2)');el.scrollIntoView({block:'nearest',behavior:'instant'});const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
 await s.send('Input.dispatchMouseEvent',{...pos,type:'mousePressed',button:'left',buttons:1,clickCount:1});
 await wait(status+".includes('Listening while held')",9000);
 const inputs=await ev("navigator.mediaDevices.enumerateDevices().then(d=>d.filter(x=>x.kind==='audioinput').map(x=>/fake|test/i.test(x.label)))");
 report.onlyTestInputs=inputs.length>0&&inputs.every(Boolean);
 await pause(850);await shot('live-held');
 await s.send('Input.dispatchMouseEvent',{...pos,type:'mouseReleased',button:'left',buttons:0,clickCount:1});
 await wait(status+".includes('Ready for another')",10000);
 assert(report.onlyTestInputs,'Expected only Chromium test inputs');
 assert.equal(report.connections,1);assert(report.bytes>=4800&&report.bytes<=960000);
 report.afterRelease=await deny();assert.equal(report.afterRelease,'NotAllowedError');
 report.topic=await ev("document.querySelector('.ds-explain-layout').dataset.topic");assert.equal(report.topic,'field');
 const words=await ev("document.querySelector('.ds-tutor-transcript').textContent");
 assert(words.includes('Synthetic input.')&&words.includes('Compare the two field'));
 assert(words.indexOf('Synthetic input.')<words.indexOf('Compare the two field'),'late question appears before the answer');
 await fits('response','.ds-tutor-transcript');
 await fits('talk','.ds-tutor-actions button:nth-child(2)');
 await shot('live-answer');
 await click('.ds-explain-live > summary');
 await wait("!document.querySelector('.ds-tutor')&&BL.$('ds-explain-read').getClientRects().length");
 await fits('guide','#ds-explain-next');
 assert.equal(await ev('studioVoice.status().then(x=>x.enabled)'),false);
 await s.key('Escape','Escape',27);await wait("!document.querySelector('.ds-tutor')");
 assert.equal(await ev('studioVoice.status().then(x=>x.enabled)'),false);
 assert.equal(await ev("JSON.stringify(BL.machlab.roomState().room)"),before);
 assert.deepEqual(s.requests,[]);assert.deepEqual(s.errors,[]);
 assert.deepEqual(report.events,['session.update','input_audio_buffer.commit','response.create','conversation.item.create','response.create']);
 report.completed=true;
 console.log('PASS native permission, real synthetic device pipeline and loopback transport',report);
}catch(e){
 if(s){
  report.ui=await s.ev("document.querySelector('.ds-tutor-status')?.textContent").catch(()=>null);
  report.errors=s.errors;report.messages=s.messages.map(m=>String(m).slice(0,170)).slice(-6);
  await s.shot('live-synthetic-failure.png').catch(()=>{});
 }
 console.log('FAIL',report);throw e;
}finally{
 writeFileSync(join(work,'voice-loop-result.json'),JSON.stringify(report,null,2)+'\n');
 await s?.close();for(const client of portServer.clients)client.terminate();portServer.close();
}
