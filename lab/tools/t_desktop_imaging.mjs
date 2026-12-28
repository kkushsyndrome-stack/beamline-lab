// Integrated desktop-only imaging coverage. Supply an existing desktop build;
// this test never builds, downloads or invokes external simulation programs.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {launch,findBrowser} from './browser.mjs';
import {lab} from './files.mjs';
const ai=process.argv.indexOf('--page'), source=resolve(ai<0?join(lab,'Beamline-Lab-desktop.html'):process.argv[ai+1]);
if(!findBrowser()){console.log('skip  desktop imaging: no offline browser available');process.exit(0)}
const out=join(lab,'local/desktop/imaging/evidence'); mkdirSync(out,{recursive:true});
const page=join(out,'desktop-imaging.html');
writeFileSync(page,readFileSync(source,'utf8').replace(/<html\b/, '<html data-desktop="studio"'));
let checks=0;
const check=(x,label,data)=>{console.log((x?'PASS ':'FAIL ')+label+(data===undefined?'':' '+JSON.stringify(data)));if(!x)throw Error(label);checks++;};
const off=process.argv.includes('--no-webgl');
const S=await launch({width:1440,height:1100,dpr:1,graphics:off?'off':'software'});
const cases=[{name:'ct',route:'ct-thorax',view:'ct-3d-view',button:'ct-volume-studio',ready:'BL.ct.state()?.vol3d',show:'BL.ct.showVolume()',snapshot:'JSON.stringify({st:BL.ct.state().st,hu:BL.ct.state().vol3d.vol.hu,vol:Array.from(BL.ct.state().vol3d.vol.v)})'},
{name:'tps',route:'tps-opposed',view:'tps-3d-view',button:'tps-3d-studio',ready:'BL.tps3d.active',show:"document.getElementById('tpsw-pane-switch-1').click();document.getElementById('tps-calc').click()",snapshot:'JSON.stringify({st:BL.tps.state(),dose:Array.from(BL.tps.current().dose)})'},
{name:'mr',route:'mrphys-spins',view:'mrphys-spins-3d',button:'mrphys-spins-studio',ready:'BL.mr.spins.page()?.ready',show:'',snapshot:'JSON.stringify({cfg:BL.mr.spins.page().cfg,run:Array.from(BL.mr.spins.page().run.sub),mx:Array.from(BL.mr.spins.page().run.mx),mz:Array.from(BL.mr.spins.page().run.mz)})'}];
try{
await S.send('Network.enable');await S.send('Network.setBlockedURLs',{urls:['http://*','https://*','ws://*','wss://*']});
const only=process.argv.indexOf('--only');
for(const c of cases.filter(c=>only<0||c.name===process.argv[only+1])){
  await S.open(page,c.route);await S.waitFor(c.ready,90000);
  check(await S.eval("document.documentElement.dataset.desktop==='studio'"),c.name+' desktop marker');
  if(c.show)await S.eval(c.show);
  if(off){check(await S.eval(`!document.getElementById('${c.button}') && BL.gl.views.length===0`),c.name+' disabled graphics retains normal fallback');check((await S.errors()).length===0,c.name+' fallback has no page errors',await S.errors());continue;}
  if(c.name==='tps')await S.waitFor('BL.tps.current()?.done',90000);
  await S.eval(`window.__im=BL.gl.views.find(v=>v.el.id==='${c.view}');__im.canvas.scrollIntoView({block:'center'});window.__before=${c.snapshot};`);
  check(await S.eval(`document.getElementById('${c.button}')?.tagName==='BUTTON'`),c.name+' accessible Studio control');
  await S.waitFor("['on','off'].includes(__im.el.dataset.studio)",45000);
  if(await S.eval("__im.el.dataset.studio==='off'"))await S.eval(`document.getElementById('${c.button}').click()`);
  await S.waitFor("__im.el.dataset.studio==='on'",90000);
  check(await S.eval(`__before===${c.snapshot}`),c.name+' exact model and numeric arrays unchanged by Studio');
  const geometry=await S.eval(`(()=>{__im.renderNow();const scene=BLStudioEngine.Engine.LastCreatedScene;let e=0,world=0,vertices=0,count=0;for(const n of __im.nodes.filter(n=>n.mat.studio)){const candidates=scene.meshes.filter(q=>q.getVerticesData('position')?.length===n.data.pos.length);const q=candidates.find(q=>Array.from(q.getVerticesData('position')).every((x,i)=>x===n.data.pos[i]));if(!q)throw Error('Missing exact geometry');const a=q.computeWorldMatrix(true).asArray();for(let k=0;k<16;k++)world=Math.max(world,Math.abs(a[k]-n.M[k]));vertices+=n.data.pos.length/3;count++;}return {world,vertices,count};})()`);
  check(geometry.count>=4&&geometry.vertices>500&&geometry.world<1e-5,c.name+' Babylon geometry matches numeric teaching frame',geometry);
  if(c.name==='ct'){
    const a=await S.eval(`(()=>{const q=BL.ct.state(),v=q.vol3d.vol;return {huError:Math.max(...Object.entries(v.hu).map(([k,x])=>Math.abs(x-BL.ct.expectedHU(k,q.st.kvp,q.st.filt,20)))),water:BL.ct.expectedHU('water',120,8,20),voxels:v.v.length};})()`);
    check(a.huError<1e-9&&Math.abs(a.water)<1e-8,c.name+' material HU independently checked against attenuation model and water zero',a);
  }
  if(c.name==='mr'){
    const a=await S.eval(`(()=>{const cfg=BL.mr.spins.defaults('echo'),r=BL.mr.spins.simulate(cfg,16),want=Math.exp(-cfg.TE/cfg.t2);return {value:r.ev.echo,want,error:Math.abs(r.ev.echo-want),samples:r.S};})()`);
    check(a.error<1e-9,'MR spin echo independently agrees with exp(-TE/T2)',a);
    await S.eval("document.getElementById('mrphys-spins-step').click()");
    const b=await S.eval(`(()=>{__im.renderNow();const s=BLStudioEngine.Engine.LastCreatedScene,q=s.getMeshByName('head'),a=q.computeWorldMatrix(true).asArray(),n=__im.nodes.find(n=>n.mat.studio&&n.data.pos.length===q.getVerticesData('position').length);return Math.max(...Array.from(a,(x,i)=>Math.abs(x-n.M[i])));})()`);
    check(b<1e-5,'MR stepped Bloch arrow pose remains synchronized',b);
  }
  const exported=await S.eval('__im.snapshot()');
  const exportedBytes=Buffer.from(exported.split(",")[1],"base64");writeFileSync(join(out,c.name+'-export.png'),exportedBytes);
  check(exported.startsWith('data:image/png;base64,')&&exportedBytes.length>5000,c.name+' normal PNG export includes Studio frame',{bytes:exportedBytes.length});
  if(c.name==='mr'){
    const recording=await S.eval(`(async()=>{const save=BL.save, size={width:__im.el.style.width,fill:__im.opts.fill,maxH:__im.opts.maxH};BL.save=()=>{};try{__im.el.style.width='320px';__im.opts.fill=false;__im.opts.maxH=240;__im.renderNow();const ctrl=__im.recordClip({seconds:2,fps:20,file:'mr-desktop'});if(!ctrl)throw Error('Recording unavailable');const r=await ctrl.done;const data=await new Promise(resolve=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.readAsDataURL(r.blob);});return {bytes:r.bytes,frames:r.frames,saved:r.saved,ext:r.ext,t:BL.mr.spins.page().t,data};}finally{BL.save=save;__im.el.style.width=size.width;__im.opts.fill=size.fill;__im.opts.maxH=size.maxH;__im.renderNow();}})()`);
    writeFileSync(join(out,'mr-playback.'+recording.ext),Buffer.from(recording.data.split(',')[1],'base64'));
    check(recording.saved&&recording.frames>=4&&recording.bytes>5000&&recording.t>0,'MR actual Studio playback records through existing clip export',{bytes:recording.bytes,frames:recording.frames,t:recording.t});
  }
  const clip=await S.eval('(()=>{__im.renderNow();const r=__im.canvas.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};})()');
  const png=await S.screenshot(join(out,c.name+'-studio.png'),{clip});const px=S.pixels(png),bins=new Set();for(let i=0;i<px.data.length;i+=4)bins.add((px.data[i]>>4)*256+(px.data[i+1]>>4)*16+(px.data[i+2]>>4));check(bins.size>30,c.name+' screenshot has nonblank apparatus and data',{colours:bins.size,width:px.width,height:px.height});
  await S.eval(`document.getElementById('${c.button}').click()`);await S.waitFor("__im.el.dataset.studio==='off'");
  check(await S.eval(`__before===${c.snapshot}`),c.name+' exact numeric arrays preserved after Classic fallback');
  check((await S.errors()).length===0,c.name+' zero page errors',await S.errors());
}
console.log('PASS '+checks+' desktop imaging checks');
}finally{await S.close();}
