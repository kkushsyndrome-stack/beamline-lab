// Windows x64 distribution. Build to a new output folder so a failed build can
// never replace a good installer or a learner's installed copy.
import { assemble,here,lab,work,product,version,sha } from './assemble.mjs';
import { copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync,statSync } from 'node:fs';
import { join,resolve,relative,dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPackage,getRawHeader,listPackage,extractFile } from '@electron/asar';
import { flipFuses,getCurrentFuseWire,FuseVersion,FuseState,FuseV1Options as F } from '@electron/fuses';
import { NtExecutable,NtExecutableResource } from 'pe-library';
import { Resource,Data } from 'resedit';
import assert from 'node:assert/strict';

assert.equal(process.platform,'win32','Use the Windows x64 build environment.');
assert.equal(process.arch,'x64');
const out=resolve(process.env.BL_STUDIO_OUT||join(lab,'dist','studio'));
const runtime=join(here,'node_modules','electron','dist');
const source=join(runtime,'electron.exe');
const filename=product+'.exe';
const portable=join(out,'win-unpacked');
const exePath=join(portable,filename);
const icon=join(here,'assets','studio.ico');
const art=join(here,'assets','setup-art.png');
const pack=join(portable,'resources','app.asar');
const setup=join(out,'Beamline-Lab-Studio-Setup.exe');
const deps=JSON.parse(readFileSync(join(here,'package.json'),'utf8')).devDependencies;
const packagedVersion=readFileSync(join(runtime,'version'),'utf8').trim();
assert.equal(packagedVersion,deps.electron);
for(const name of ['room','scanner','spins','volume','tracks','dose','detector','geometry'])
  assert(statSync(join(here,'assets',name+'.webp')).size>6000,'Missing launch artwork '+name);
for(const file of [icon,art,source])assert(statSync(file).isFile());
assert(!existsSync(out)||!readdirSync(out).length,'A build already exists. Set BL_STUDIO_OUT to an empty output directory.');
mkdirSync(work,{recursive:true});
const input = assemble(mkdtempSync(join(work,'package-')));
mkdirSync(dirname(pack),{recursive:true});
for (const e of readdirSync(runtime,{withFileTypes:true})) {
  if(e.name==='electron.exe'||e.name==='resources') continue;
  assert(e.isDirectory()||e.isFile());
  cpSync(join(runtime,e.name), join(portable,e.name), {recursive:true});
}
const notices=join(portable,'licenses');
mkdirSync(notices,{recursive:true});
for (const name of ['LICENSE','LICENSE-CONTENT.md','THIRD_PARTY_NOTICES.md','AUTHORS.md'])
  copyFileSync(join(lab,'..',name),join(notices,name));
for(const name of ['LICENSE.babylon.txt','NOTICE.babylon.txt','LICENSE.esbuild.txt'])
  copyFileSync(join(lab,'vendor','studio',name),join(notices,name));
copyFileSync(join(here,'LICENSE.ws.txt'),join(notices,'LICENSE.ws.txt'));
for(const name of ['OFL.txt','README.txt'])copyFileSync(join(lab,'src','fonts',name),join(notices,'fonts-'+name));
copyFileSync(join(here,'Getting started.txt'),join(portable,'Getting started.txt'));
copyFileSync(join(here,'VOICE.md'),join(portable,'Voice guide.txt'));
await createPackage(input,pack);
const assets=JSON.parse(readFileSync(join(input,'bundle.json'),'utf8')).assets;
const paths=listPackage(pack).map(x=>x.replaceAll('\\','/').replace(/^\//,''));
assert(!paths.some(p=>/(node_modules|\/local\/|\.log$|\.map$|\.git\/|^test\/)/.test(p)));
for (const [name,hash] of Object.entries(assets))assert.equal(sha(extractFile(pack,join('public',name))),hash,name);
for (const f of ['package.json','bundle.json','main.cjs','preload.cjs','exports.cjs','voice.cjs','studio-ws.cjs'])
  assert.equal(sha(extractFile(pack,f)),sha(readFileSync(join(input,f))),f);
const {headerString}=getRawHeader(pack);
assert.equal(typeof headerString,'string');
const integrity=sha(headerString);
const exe=NtExecutable.from(readFileSync(source),{ignoreCert:true});
const res=NtExecutableResource.from(exe);
const icons=Data.IconFile.from(readFileSync(icon)).icons.map(x=>x.data);
assert.equal(icons.length,10);
Resource.IconGroupEntry.replaceIconsForResource(res.entries,1,1033,icons);
const info=Resource.VersionInfo.fromEntries(res.entries)[0];
const lang={lang:1033,codepage:1200};
const authors='Marchant Van der Walt and Ariadne Brodmann';
const [major,minor,patch]=version.split('.').map(Number);
info.setFileVersion(major,minor,patch,0,lang.lang);
info.setProductVersion(major,minor,patch,0,lang.lang);
info.setStringValues(lang,{
  ProductName:product,FileDescription:product,CompanyName:authors,
  InternalName:product,OriginalFilename:filename,LegalCopyright:'Copyright 2026 '+authors,
  ProductVersion:version,FileVersion:version
});
info.outputToResourceEntries(res.entries);
const content=new TextEncoder().encode(JSON.stringify([{file:'resources\\app.asar',alg:'sha256',value:integrity}]));
res.entries.push({type:'INTEGRITY',id:'ELECTRONASAR',lang:1033,codepage:0,bin:content.buffer});
res.outputResource(exe);
writeFileSync(exePath,Buffer.from(exe.generate()));
const flags={
  [F.RunAsNode]:false, [F.EnableCookieEncryption]:true,
  [F.EnableNodeOptionsEnvironmentVariable]:false,[F.EnableNodeCliInspectArguments]:false,
  [F.EnableEmbeddedAsarIntegrityValidation]:true,[F.OnlyLoadAppFromAsar]:true,
  [F.LoadBrowserProcessSpecificV8Snapshot]:false,[F.GrantFileProtocolExtraPrivileges]:false,
  [F.WasmTrapHandlers]:true
};
await flipFuses(exePath,{version:FuseVersion.V1,strictlyRequireAllFuses:true,...flags});
const check=await getCurrentFuseWire(exePath);
for(const [k,v] of Object.entries(flags))assert.equal(check[k],v?FuseState.ENABLE:FuseState.DISABLE,F[k]);
const appSize=statSync(pack).size;
console.log('Windows application:',exePath,'with',Object.keys(assets).length,'verified assets');
console.log('ASAR header',integrity,'bytes',appSize);
const details={product,version,electron:packagedVersion,assets:Object.keys(assets).length,asarHeaderSha256:integrity,asarBytes:appSize,
  switches:Object.fromEntries(Object.keys(flags).map(k=>[F[k],flags[k]]))};
const files=[exePath,pack];
if(!process.argv.includes('--portable')) {
  // An invoking PowerShell 7 process may put its incompatible Utility module
  // ahead of the built-in Windows PowerShell module that provides Get-FileHash.
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0');
  execFileSync(join(ps,'powershell.exe'),['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
    join(lab,'installer','desktop','build.ps1'),'-Source',portable,'-Output',setup,'-Icon',icon,'-Artwork',art],
    {stdio:'inherit',windowsHide:true,env:{...process.env,PSModulePath:join(ps,'Modules')}});
  assert(statSync(setup).size>50e6);
  files.unshift(setup);
}
const sums=files.map(f=>sha(readFileSync(f))+'  '+relative(out,f).replaceAll('\\','/'));
writeFileSync(join(out,'SHA256SUMS.txt'),sums.join('\n')+'\n');
writeFileSync(join(out,'build.json'),JSON.stringify(details,null,2)+'\n');
console.log(sums.join('\n'));
