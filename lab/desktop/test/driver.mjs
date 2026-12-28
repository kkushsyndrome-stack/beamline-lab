// Exercise the Windows application itself. No system browser or personal profile.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { writeFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import assert from 'node:assert/strict';
export const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const local=resolve(base,'../local/desktop');
export const proof=join(local,'proof');
mkdirSync(proof,{recursive:true});
export function profile() {
  const root=join(local,'profiles');mkdirSync(root,{recursive:true});
  return mkdtempSync(join(root,'case-'));
}
async function portNumber() {
  const server=createServer();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
export async function launch(options={}) {
  // A test with an explicit app directory runs its own instrumented copy.
  // Never launch the unmodified executable with a live native file chooser.
  const program=options.exe || (!options.app && process.env.BL_STUDIO_EXE);
  const dev=join(base,'node_modules','electron','dist','electron.exe');
  const exe=program?resolve(program):dev;
  assert(existsSync(exe),'Build or install the desktop runtime first. Missing '+exe);
  const folder=options.profile||profile();
  assert(resolve(folder).startsWith(resolve(local,'profiles')+'\\case-'));
  const port=await portNumber(), endpoint='http://127.0.0.1:'+port;
  const switches=['--user-data-dir='+folder,'--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1',
    '--test-type=webdriver','--no-first-run','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows'];
  if(options.software)switches.push('--use-angle=swiftshader','--enable-unsafe-swiftshader');
  if(options.off)switches.push('--disable-webgl');
  if(options.mute)switches.push('--mute-audio');
  if(!program)switches.unshift(resolve(options.app || process.env.BL_STUDIO_APP || join(local,'build','app')));
  const child=spawn(exe,switches,{cwd:dirname(exe),windowsHide:true,stdio:['ignore','pipe','pipe']});
  let diagnostic='',done=false,code=null;
  for (const stream of [child.stdout,child.stderr]) stream.on('data',x=>{diagnostic=(diagnostic+x).slice(-5000)});
  const stopped=new Promise(resolve=>{child.once('exit',n=>{code=n;done=true;resolve()})});
  let socket, sequence=0;const pending=new Map(),errors=[],messages=[],requests=[];
  function send(method,params={}){
    return new Promise((resolve,reject)=>{
      const id=++sequence;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Timed out: '+method))},60000);
      pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(method+' '+x.error.message));else resolve(x.result)});
      socket.send(JSON.stringify({id,method,params}));
    });
  }
  const ev=async expression=>{
    const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  };
  async function wait(forWhat,timeout=35000){
    const started=Date.now();let msg='';
    while(!done && Date.now()-started<timeout){
      try {if(await ev('!!('+forWhat+')'))return true;}catch(e){msg=String(e)}
      await pause(90);
    }
    const state=done?code:await ev("[location.href,document.readyState,document.body?.innerText?.slice(0,270),window.BL?.started]").catch(()=>null);
    throw Error('Waiting for '+forWhat+': '+msg+' '+JSON.stringify(state)+' '+JSON.stringify(errors.slice(-4))+' '+diagnostic.slice(-1100));
  }
  async function close(){
    if(!done&&socket?.readyState===1){
      try{socket.send(JSON.stringify({id:++sequence,method:'Page.close'}))}catch{}
      for(let n=0;n<60&&!done;n++)await pause(100);
    }
    if(!done){child.kill();await stopped}
    socket?.close();
  }
  const size=async(width,height,dpr=1)=>{
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
    await pause(220);
  };
  const shot=async(file,clip)=>{
    const result=await send('Page.captureScreenshot',{format:'png',fromSurface:true,...(clip?{captureBeyondViewport:true,clip:{...clip,scale:1}}:{})});
    writeFileSync(resolve(proof,file),Buffer.from(result.data,'base64'));
  };
  async function click(selector){
    const pos=await ev("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e)throw Error('Missing '+ "+JSON.stringify(selector)+");e.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});const r=e.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;if(!r.width||!r.height||!e.contains(document.elementFromPoint(x,y)))throw Error('Not clickable '+e.outerHTML.slice(0,160)+' '+document.elementFromPoint(x,y)?.outerHTML.slice(0,120));return {x,y}})()");
    for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{...pos,type,button:'left',buttons:type==='mousePressed'?1:0,clickCount:type==='mouseMoved'?0:1});
    await pause(100);
  }
  const key=async(key,code=key,number=0,modifiers=0)=>{
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,modifiers,windowsVirtualKeyCode:number,...(key==='Enter'&&type==='keyDown'?{text:'\r'}:{})});
    await pause(75);
  };
  try{
    let page;
    for(let i=0;i<300&&!page&&!done;i++){
      try {const list=await(await fetch(endpoint+'/json/list',{signal:AbortSignal.timeout(1200)})).json();
        page=list.find(p=>p.type==='page'&&p.webSocketDebuggerUrl);
      } catch{}
      if(!page)await pause(120);
    }
    if(!page)throw Error('Desktop process exited '+code+': '+diagnostic);
    socket=new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
    socket.onmessage=msg=>{
      const x=JSON.parse(msg.data), cb=pending.get(x.id);
      if(cb){pending.delete(x.id);cb(x);return}
      const p=x.params||{};
      if(x.method==='Runtime.exceptionThrown')errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text);
      if(x.method==='Runtime.consoleAPICalled'){
        const t=p.args.map(a=>String(a.value??a.description)).join(' ').slice(0,600);
        if(p.type==='error')errors.push(t);else if(p.type==='warning')messages.push(t);
      }
      if(x.method==='Log.entryAdded'){const log=p.entry;if(log.level==='error')errors.push(log.text.slice(0,600));else if(log.level==='warning')messages.push(log.text.slice(0,500))}
      if(x.method==='Network.requestWillBeSent'&&/^https?:/.test(p.request.url))requests.push(p.request.url);
    };
    for(const m of ['Runtime.enable','Page.enable','Log.enable','Network.enable'])await send(m);
    await wait("location.protocol==='beamline:'&&document.readyState==='complete'&&window.BL?.started",40000);
    if(options.off) {
      // Some offscreen GPU backends still supply a context with --disable-webgl.
      // Deny it before the app probes graphics support, and verify that denial.
      await send('Page.addScriptToEvaluateOnNewDocument',{source:`(() => {
        for(const cls of [window.HTMLCanvasElement,window.OffscreenCanvas]) {
          if(!cls) continue;
          const get=cls.prototype.getContext;
          cls.prototype.getContext=function(type,...args) {
            return /^(experimental-)?webgl/i.test(type) ? null : get.call(this,type,...args);
          };
        }
        window.__graphicsUnavailable=true;
      })()`});
      await send('Page.reload',{ignoreCache:true});
      await wait("window.__graphicsUnavailable===true&&document.readyState==='complete'&&window.BL?.started",40000);
      assert(await ev("document.createElement('canvas').getContext('webgl2')===null"));
    }
    if(options.width)await size(options.width,options.height||960,options.dpr||1);
    await ev("document.fonts.ready.then(()=>true)");
    await pause(320);
    return {child,exe,folder,send,ev,wait,click,key,shot,size,close,pause,errors,messages,requests,logs:()=>diagnostic};
  }catch(e){await close();throw e}
}
