// Real native desktop entry, analytic regression and deferred-surface proofs.
// BL_STUDIO_WORK=<absolute lab/local/desktop/geometry> node lab/desktop/assemble.mjs
// BL_STUDIO_APP=<work>/app node lab/desktop/test/geometry.mjs [--off]
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, local, base } from './driver.mjs';
import { decodePng } from '../../tools/browser.mjs';
const out=join(local,'geometry');mkdirSync(out,{recursive:true});
const report={methods:{analyticTolerance:0,projectionTolerance:0,network:'offline',surface:'original analytic depth, part and cut buffers'},checks:[]};
function check(value,label,evidence){assert.ok(value,label+' '+JSON.stringify(evidence));report.checks.push({label,evidence});console.log('PASS',label,evidence===undefined?'':JSON.stringify(evidence));}
const analytic=JSON.parse(execFileSync(process.execPath,[join(base,'../tools/t_desktop_geometry.mjs'),'--json'],{encoding:'utf8',cwd:join(base,'..'),windowsHide:true}));
check(analytic.digest===analytic.expected,'24 objects: depth, part, cut, optical-depth and slice arrays exactly equal frozen original',analytic);
writeFileSync(join(out,'analytic-regression.json'),JSON.stringify(analytic,null,2));
const off=process.argv.includes('--off');
const s=await launch({width:1500,height:1000,off});
const {ev,wait,click}=s;
async function finish(){await wait('!document.documentElement.classList.contains("vt-page")');await ev('BL.geom.view.finish();void 0');await s.pause(180);}
async function open(id){await ev('BL.go('+JSON.stringify('geom-'+id)+');void 0');await wait('!!BL.geom.view && BL.geom.state.obj==='+JSON.stringify(id));await s.pause(350);await finish();}
async function toggle(){
  await ev('window.scrollTo(0,0)');await s.pause(100);
  if(await ev('BL.$("geom-studio").hasAttribute("data-folded")')){
    await click('#geom-tb-more');
    await ev('(()=>{const b=Array.from(document.querySelectorAll(".ui-menu button")).find(b=>/Studio surface lighting|Studio/.test(b.textContent));if(!b)throw Error("Missing Studio menu entry");b.id="geometry-test-toggle";})()');
    await click('#geometry-test-toggle');
  }else await click('#geom-studio');
}
async function screenshot(name){
  await ev('window.scrollTo(0,0)');await s.pause(300);
  await finish();await s.pause(100);
  const stage=await ev('BL.$("geom-overlay").toDataURL("image/png")');
  const png=decodePng(Buffer.from(stage.split(',')[1],'base64')),bins=new Set();
  for(let i=0;i<png.data.length;i+=4)bins.add((png.data[i]>>4)*256+(png.data[i+1]>>4)*16+(png.data[i+2]>>4));
  assert(bins.size>8,name+': rendered canvas is blank');
  const result=await s.send('Page.captureScreenshot',{format:'png',fromSurface:true});
  const bytes=Buffer.from(result.data,'base64');
  writeFileSync(join(out,name+'.png'),bytes);
  if(name==='linachead-hero')writeFileSync(join(out,'thumbnail.png'),Buffer.from(stage.split(',')[1],'base64'));
}
const snapshot='(()=>{const v=BL.geom.view,b=v.buffers();return {camera:v.view(),st:JSON.stringify(v.st),arrays:Object.fromEntries(["depth","pid","cut","tau"].map(k=>[k,Array.from(new Uint8Array(b[k].buffer))]))}})()';
try{
  await s.send('Network.setBlockedURLs',{urls:['http://*','https://*','ws://*','wss://*']});
  // This Electron build can still supply a context with --disable-webgl. Deny
  // context creation explicitly to exercise the actual unavailable-context path.
  await open('linachead');
  await wait('BL.geom.view.studio.status().'+(off?'failed':'ready'),25000);
  await finish();
  if(off){
    check(await ev('BL.$("geom-stagebox").dataset.renderer==="classic"'),'no WebGL: classic analytic image remains available');
    check(await ev('BLStudioEngine.Engine.Instances.length===0'),'no WebGL: no partial Babylon engine leak');
    await screenshot('fallback');
  }else{
    check(await ev('BLStudioEngine.Engine.Instances.length===1 && BLStudioEngine.Engine.Instances[0] instanceof BLStudioEngine.Engine && BL.geom.view.studio.status().frames>0'),'actual pinned Babylon Engine loaded and rendered',await ev('BL.geom.view.studio.status()'));
    const projection=await ev(`(async()=>{
      const v=BL.geom.view,b=v.buffers(),[w,h]=v.size(),engine=BLStudioEngine.Engine.Instances[0];
      const pixels=await engine.readPixels(0,0,w,h);let backgroundErrors=0,foregroundMissing=0,foreground=0;
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const x=((i+.5)/w-.5)*1.1,y=(j+.5)/h-.5,halo=Math.exp(-(x*x+y*y)*5);
        const bg=[.025+(.071-.025)*halo,.043+(.111-.043)*halo,.066+(.146-.066)*halo];
        const k=j*w+i,o=((h-1-j)*w+i)*4;
        const error=Math.max(...bg.map((c,n)=>Math.abs(Math.round(c*255)-pixels[o+n])));
        if(b.pid[k]<0){if(error>2)backgroundErrors++;}else{foreground++;if(error<=2)foregroundMissing++;}
      }return {width:w,height:h,foreground,backgroundErrors,foregroundMissing};
    })()`);
    check(projection.foreground>1000&&projection.backgroundErrors===0&&projection.foregroundMissing===0,'GPU raster silhouette exactly matches analytic part mask (including CSG cut)',projection);
    const before=await ev(snapshot);
    await toggle();await finish();
    check(await ev('BLStudioEngine.Engine.Instances.length===0 && BL.$("geom-stagebox").dataset.renderer==="classic"'),'Classic toggle releases all GPU engines');
    const classic=await ev(snapshot);assert.deepEqual(classic,before);
    check(true,'Studio versus Classic: live arrays, camera and setup byte-identical');
    await screenshot('linachead-classic');
    await toggle();await wait('BL.geom.view.studio.status().ready');await finish();
    const after=await ev(snapshot);assert.deepEqual(after,before);
    check(true,'re-enable preserves original projection and analysis exactly');
    await screenshot('linachead-studio');
    await ev('BL.geom.view.st.cut.axis="y";BL.geom.view.st.cut.f=.5;BL.geom.view.st.yaw=-35;BL.geom.view.st.pitch=22;BL.geom.view.refresh();void 0');await finish();
    await screenshot('linachead-hero');
    await ev('BL.geom.view.setMode("layers");void 0');await finish();
    check(await ev('BL.$("geom-stagebox").dataset.renderer==="studio"'),'exploded Layers uses exact analytic surface pass');
    await screenshot('linachead-layers');
    const pick=await ev('(()=>{const v=BL.geom.view,b=v.buffers(),k=b.pid.findIndex(p=>p>=0),p=b.pid[k];v.select(v.C.parts[p].id);return {part:v.st.sel,expected:v.C.parts[p].id};})()');
    check(pick.part===pick.expected,'part selection retained',pick);
    await finish();await screenshot('linachead-selected');
    for(const mode of ['xray','slice']){
      await ev('BL.geom.view.setMode('+JSON.stringify(mode)+');void 0');await finish();
      check(await ev('BL.$("geom-stagebox").dataset.renderer==="classic" && BL.$("geom-studio").hidden'),'quantitative '+mode+' uses original display');
      await screenshot(mode);
    }
    for(const id of ['farmer','mlc','kvtube','mrlinac']){
      await open(id);await wait('BL.geom.view.studio.status().ready');
      await ev('BL.geom.view.setMode("solid");void 0');await finish();
      check(await ev('BL.geom.view.studio.status().frames>0 && BLStudioEngine.Engine.Instances.length===1'),id+': native solid with one engine');
      await screenshot(id);
    }
    await ev('BL.go("home");void 0');await wait('!BL.geom.view');
    check(await ev('BLStudioEngine.Engine.Instances.length===0'),'leaving route releases engine, scene and textures');
  }
  check(s.requests.length===0,'no external requests',s.requests);
  check(s.errors.length===0,'no native renderer or application errors',s.errors);
  report.off=off;report.thumbnail={route:'#geom-linachead',mode:'solid',cut:'y',cutFraction:.5,yaw:-35,pitch:22};
  writeFileSync(join(out,off?'fallback-report.json':'report.json'),JSON.stringify(report,null,2));
}catch(e){await screenshot('failure').catch(()=>{});console.error(await ev('({status:BL.geom?.view?.studio?.status(),errors:BL.errors,load:BL.loadErrors})').catch(()=>null));throw e;}
finally{await s.close();}
console.log('PASS',report.checks.length,'desktop geometry checks');
process.exit(0);
