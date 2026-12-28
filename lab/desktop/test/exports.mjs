// Real protocol, isolated preload, native IPC, renderer and disk writes. The
// Windows picker alone is replaced in a disposable copy so the test never
// opens a window or writes to a real user's Downloads folder.
import { launch,local } from './driver.mjs';
import { mkdtempSync,readFileSync,writeFileSync,cpSync,readdirSync,existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
const here=mkdtempSync(join(local,'exports-'));
const temp=join(here,'isolated-app');
const source=process.env.BL_STUDIO_APP||join(local,'build','app');
cpSync(source,temp,{recursive:true});
const meta=JSON.parse(readFileSync(join(temp,'package.json'),'utf8'));
writeFileSync(join(temp,'package.json'),JSON.stringify({...meta, main:'picker.cjs'}));
writeFileSync(join(temp,'picker.cjs'),"'use strict';\nconst {dialog} = require('electron');\nconst path = require('node:path'), fs = require('node:fs');\ndialog.showSaveDialog=async (_window,options)=>{\n  const folder = path.dirname(__dirname), name=path.basename(options.defaultPath);\n  fs.appendFileSync(path.join(folder,'picker.log'),name+'\\n');\n  if(name==='cancel.txt')return {canceled:true,filePath:''};\n  if(name==='wrong.csv')return {canceled:false,filePath:path.join(folder,'wrong.txt')};\n  const dir=name==='missing.txt'?path.join(folder,'not-created'):folder;\n  return {canceled:false,filePath:path.join(dir,name)};\n};\nrequire('./main.cjs');");
const s=await launch({width:1440,height:960,app:temp});
const {ev,wait,click,pause}=s;
const events=[];
try {
  assert.deepEqual(await ev("[location.origin,typeof window.studioFiles.save,typeof require,typeof process]"),
    ['beamline://studio','function','undefined','undefined']);
  assert.equal(await ev("BL.save('fixture.txt','A test line \\u03b1\\n')"),true);
  assert.equal(readFileSync(join(here,'fixture.txt'),'utf8'),'A test line α\n');
  assert.equal(await ev("BL.save('fixture.txt','Replacement')"),true);
  assert.equal(readFileSync(join(here,'fixture.txt'),'utf8'),'Replacement');
  assert.equal(await ev("BL.save('example.webm',new Blob([new Uint8Array([0,1,128,255])]))"),true);
  assert.deepEqual([...readFileSync(join(here,'example.webm'))],[0,1,128,255]);
  assert.equal(await ev("BL.save('cancel.txt','x')"),false);
  assert.equal(existsSync(join(here,'cancel.txt')),false);
  assert.equal(await ev("window.studioFiles.save('wrong.csv',new Uint8Array([1]))"),'failed');
  assert.equal(await ev("window.studioFiles.save('missing.txt',new Uint8Array([1]))"),'failed');
  assert.equal(await ev("window.studioFiles.save('../invalid.txt',new Uint8Array([1]))"),'failed');
  assert.equal(await ev("window.studioFiles.save('invalid.exe',new Uint8Array([1]))"),'failed');
  assert.equal(await ev("window.studioFiles.save('foo.txt','not serialized')"),'failed');
  for (const ext of ['txt','tsv','csv','json','ics','png','webm','mp4'])
    assert.equal(await ev("BL.save('check."+ext+"','signed-off')"),true);
  assert.equal(readdirSync(here).filter(f=>f.endsWith('.tmp')).length,0);
  await ev("BL.go('about-progress');true");
  await wait("!!BL.$('about-export-link')");
  for (const ms of [0,160,420,1400]) {
    await pause(ms);
    events.push(await ev("(()=>{const a=BL.$('about-look-file');a.scrollIntoView({block:'center',behavior:'instant'});const r=a.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return [document.documentElement.className,scrollY,Math.round(r.y),hit.id,a.contains(hit)];})()"));
  }
  assert.equal(events.at(-1).at(-1),true);
  await click('#about-export-link');
  await wait("document.getElementById('toasts').innerText.includes('Progress file saved')");
  const record = readdirSync(here).find(x=>x.endsWith('.json')&&x!=='check.json');
  assert(record && JSON.parse(readFileSync(join(here,record),'utf8')));
  assert.deepEqual(s.requests,[]);
  assert.deepEqual(s.errors,[]);
  console.log('PASS main frame, IPC, eight export types, cancel, invalid types, failed folder, replacement and progress',record);
} finally {
  console.log('Scrolling:',JSON.stringify(events),'Native requests',existsSync(join(here,'picker.log'))?readFileSync(join(here,'picker.log'),'utf8').trim().split('\n').length:0);
  writeFileSync(join(here,'checks.json'),JSON.stringify({events,requests:s.requests,errors:s.errors,diagnostic:s.logs()},null,2));
  console.log(here);
  await s.close();
}
