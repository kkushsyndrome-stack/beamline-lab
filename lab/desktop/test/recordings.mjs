// Verify the real desktop export paths without opening native save dialogs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { launch,local } from './driver.mjs';
const out=resolve(local,'recording/evidence');
mkdirSync(out,{recursive:true});
const software=process.argv.includes('--software'), short=process.argv.includes('--short');
const mode=(software?'software':'gpu')+(short?'-short':'');
const seconds=short?1.2:software?6:3;
const s=await launch({width:1440,height:1100,dpr:1,software});
const evidence=[];
const cases={room:'machines-3d',scanner:'ct-room-view',tracks:'pt-tr-view',dose:'tps-3d-view',volume:'ct-3d-view',spins:'mrphys-spins-3d'};
const only=process.argv.indexOf('--only');
try {
  for(const [name,id] of Object.entries(cases)) {
    if(short&&name!=='spins')continue;
    if(only>=0&&name!==process.argv[only+1])continue;
    assert(await s.ev(`BL.studio.visit(${JSON.stringify(name)})`));
    await s.wait(`BL.gl.views.some(v=>v.el.id===${JSON.stringify(id)}&&v.el.dataset.renderer==='studio'&&v.canvas.clientHeight>0)`,45000);
    if(name==='spins')await s.wait('BL.mr.spins.page()?.ready');
    if(name==='tracks'){
      await s.ev("document.getElementById('pt-tr-run').click();true");
      await s.wait("/Done/.test(document.getElementById('pt-tr-status').textContent)");
    }
    await s.ev(`window.rv=BL.gl.views.find(v=>v.el.id===${JSON.stringify(id)});rv.el.scrollIntoView({block:'center',behavior:'instant'});true`);
    await s.pause(700);
    const info=await s.ev(`(()=>{const ext=rv.gl.getExtension('WEBGL_debug_renderer_info');return {width:rv.canvas.width,height:rv.canvas.height,renderer:rv.el.dataset.renderer,gl:rv.gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:rv.gl.RENDERER)}})()`);
    // Exercise PNG's asynchronous toBlob and save call, not a screenshot substitute.
    const png=await s.ev(`new Promise((resolve,reject)=>{const save=BL.save;const timer=setTimeout(()=>{BL.save=save;reject(Error('PNG export timeout'))},15000);BL.save=(file,blob)=>{clearTimeout(timer);BL.save=save;const r=new FileReader();r.onload=()=>resolve({file,type:blob.type,data:r.result});r.readAsDataURL(blob)};rv.png('desktop-${name}.png')})`);
    const pngBytes=Buffer.from(png.data.split(',')[1],'base64');
    writeFileSync(join(out,mode+'-'+name+'.png'),pngBytes);
    assert(pngBytes.length>5000,name+' PNG empty');
    assert.equal(pngBytes.readUInt32BE(16),info.width);
    assert.equal(pngBytes.readUInt32BE(20),info.height);
    const pngRgb=execFileSync('ffmpeg',['-v','error','-i',join(out,mode+'-'+name+'.png'),'-vf','scale=96:96','-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true});
    const pngColours=new Set();
    for(let i=0;i<pngRgb.length;i+=3)pngColours.add((pngRgb[i]>>4)*256+(pngRgb[i+1]>>4)*16+(pngRgb[i+2]>>4));
    assert(pngColours.size>25,name+' decoded PNG content');
    // Keep the actual composited picture when stop is called. Sampling only
    // after stop avoids giving a slow encoder extra time before the cutoff.
    const clip=await s.ev('('+async function(seconds,name,short){
      const save=BL.save,stop=MediaRecorder.prototype.stop;
      let saved=null,lastImage;
      BL.save=(file,blob)=>{saved={file,bytes:blob.size}};
      if(short) MediaRecorder.prototype.stop=function(){
        const target=this.stream.getVideoTracks()[0].canvas;
        const result=stop.call(this);
        lastImage=target.toDataURL('image/png');
        return result;
      };
      try {
        const ctrl=rv.recordClip({seconds,fps:20,file:'desktop-'+name});
        if(!ctrl)return null;
        const r=await ctrl.done;
        const data=await new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(r.blob)});
        window.recordingBlob=r.blob;
        return {...r,blob:undefined,saveCall:saved,data,lastImage,time:BL.mr.spins.page()?.t};
      } finally {BL.save=save;if(short)MediaRecorder.prototype.stop=stop}
    }.toString()+')('+[seconds,JSON.stringify(name),short].join(',')+')');
    assert(clip,name+' has clip source');
    writeFileSync(join(out,mode+'-'+name+'.'+clip.ext),Buffer.from(clip.data.split(',')[1],'base64'));
    const record={name,mode,...info,pngBytes:pngBytes.length,pngColours:pngColours.size,...clip,data:undefined,lastImage:undefined};
    evidence.push(record);
    writeFileSync(join(out,mode+'.json'),JSON.stringify({evidence,errors:s.errors,requests:s.requests},null,2));
    console.log(JSON.stringify(record));
    assert(clip.saved&&clip.bytes>5000&&clip.frames>=(short?2:4),name+' nonempty clip');
    const file=join(out,mode+'-'+name+'.'+clip.ext);
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_frames','-show_streams','-of','json',file],{windowsHide:true,encoding:'utf8'}));
    // Decode every exported frame independently. The small RGB analysis surface
    // is only for pixel statistics; the exported files retain native resolution.
    const rgb=execFileSync('ffmpeg',['-v','error','-i',file,'-vf','scale=96:96','-fps_mode','passthrough','-enc_time_base','1:1000','-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true,maxBuffer:32*1024*1024});
    const pixels=96*96*3,frames=[];
    assert.equal(rgb.length%pixels,0,'Incomplete decoded frame');
    for(let off=0;off<rgb.length;off+=pixels){
      const frame=rgb.subarray(off,off+pixels),bins=new Set();
      for(let i=0;i<frame.length;i+=3)bins.add((frame[i]>>4)*256+(frame[i+1]>>4)*16+(frame[i+2]>>4));
      frames.push({hash:createHash('sha256').update(frame).digest('hex'),colours:bins.size});
    }
    const video=probe.streams[0],times=probe.frames.map(x=>Number(x.best_effort_timestamp_time));
    const decode={width:video.width,height:video.height,frames:frames.length,first:times[0],last:times.at(-1),unique:new Set(frames.map(x=>x.hash)).size,minColours:Math.min(...frames.map(x=>x.colours))};
    record.decode=decode;
    writeFileSync(join(out,mode+'.json'),JSON.stringify({evidence,errors:s.errors,requests:s.requests},null,2));
    writeFileSync(join(out,mode+'-'+name+'-decoded.json'),JSON.stringify({video,frames:frames.map((x,i)=>({...x,time:times[i]}))},null,2));
    console.log('DECODE',name,JSON.stringify(decode));
    assert.equal(decode.width,info.width);assert.equal(decode.height,info.height);
    assert(decode.minColours>25,name+' decoded nonblank frames');
    assert(decode.unique>=(short?2:3),name+' decoded motion');
    assert(decode.last-decode.first>=(short?.5:2),name+' useful duration');
    if(short){
      // Compare the last decoded MR picture against its source, not just a
      // count of distinct hashes. Lossy VP9 can change even a static picture.
      const ref=join(out,mode+'-'+name+'-last.png');
      writeFileSync(ref,Buffer.from(clip.lastImage.split(',')[1],'base64'));
      const samples=path=>execFileSync('ffmpeg',['-v','error','-i',path,'-vf','scale=320:180','-fps_mode','passthrough','-enc_time_base','1:1000','-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true,maxBuffer:32*1024*1024});
      const expected=samples(ref),decoded=samples(file);
      assert.equal(expected.length,320*180*3);assert.equal(decoded.length,expected.length*frames.length);
      const error=offset=>{
        let sum=0;
        for(let i=0;i<expected.length;i++)sum+=(decoded[offset+i]-expected[i])**2;
        return Math.sqrt(sum/expected.length);
      };
      const first=error(0),last=error(decoded.length-expected.length);
      record.endPicture={width:320,height:180,firstRms:first,lastRms:last,maxRms:4};
      writeFileSync(join(out,mode+'.json'),JSON.stringify({evidence,errors:s.errors,requests:s.requests},null,2));
      console.log('PICTURE',name,JSON.stringify(record.endPicture));
      assert(last<4&&last<first,name+' final picture matches the saved canvas within four RGB levels RMS');
    }
    if(name==='spins'&&!software&&!short){
      const cancelled=await s.ev(`(async()=>{
        const save=BL.save;
        let writes=0;
        try {
          BL.save=()=>{writes++;return true};
          const clip=rv.recordClip({seconds:6,fps:20,start:undefined,isDone:undefined,stop:undefined});
          await new Promise(r=>setTimeout(r,650));
          clip.stop();
          const button=BL.$('mrphys-spins-3d-clip-cancel');
          if (!button||button.hidden) throw Error('No Cancel action during final paint');
          button.click();
          const result=await clip.done;
          return {cancelled:result.cancelled,saved:result.saved,writes};
        } finally {BL.save=save}
      })()`);
      assert.deepEqual(cancelled,{cancelled:true,saved:false,writes:0});
      record.cancelledDuringFinalPaint=cancelled;
      const saves=await s.ev(`(async()=>{const save=BL.save,toast=BL.toast,error=console.error,results=[];try{for(const outcome of ['delayed','cancelled','rejected']){const notices=[];BL.toast=t=>notices.push(t);console.error=()=>{};let release;BL.save=()=>outcome==='delayed'?new Promise(resolve=>{release=resolve}):outcome==='cancelled'?Promise.resolve(false):Promise.reject(Error('Test save failure'));const ctrl=rv.recordClip({seconds:.6,fps:20,start:undefined,isDone:undefined,stop:undefined});let settled=false;ctrl.done.then(()=>{settled=true});if(outcome==='delayed'){const began=performance.now();while(!release&&performance.now()-began<10000)await new Promise(r=>setTimeout(r,25));if(!release)throw Error('Save was not reached');await new Promise(r=>setTimeout(r,100));if(settled||notices.some(t=>t.startsWith('Clip saved:')))throw Error('Premature save success');release(true)}const r=await ctrl.done;results.push({outcome,saved:r.saved,bytes:r.bytes,successToast:notices.some(t=>t.startsWith('Clip saved:'))})}return results}finally{BL.save=save;BL.toast=toast;console.error=error}})()`);
      assert.deepEqual(saves.map(x=>[x.outcome,x.saved,x.successToast]),[['delayed',true,true],['cancelled',false,false],['rejected',false,false]]);
      assert(saves.every(x=>x.bytes>0),'Save result tests must encode real clips');
      record.saveOutcomes=saves;
      writeFileSync(join(out,mode+'.json'),JSON.stringify({evidence,errors:s.errors,requests:s.requests},null,2));
    }
  }
  assert.deepEqual(s.errors,[]);assert.deepEqual(s.requests,[]);
} finally {await s.close()}
