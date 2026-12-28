// Separate the installed application's resources from the self-contained web export.
// Use the same build for the bank, benchmark registry, question index and lab sources.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Script } from 'node:vm';
import assert from 'node:assert/strict';
export const here = dirname(fileURLToPath(import.meta.url));
export const lab = resolve(here,'..');
export const product = 'Beamline Lab Studio';
export const version = readFileSync(join(lab, 'VERSION'),'utf8').trim();
export const work = resolve(process.env.BL_STUDIO_WORK || join(lab,'local','desktop','build'));
export const sha = (bytes,format='hex')=>createHash('sha256').update(bytes).digest(format);
const read = path => readFileSync(path,'utf8');
export function assemble(target = join(work,'app')) {
  const web = join(work,'web');
  mkdirSync(web,{recursive:true});
  execFileSync(process.execPath,['build.mjs'],{cwd:lab,env:{...process.env,BL_OUT:web},windowsHide:true,stdio:'inherit'});
  const root=join(target,'public'), assets=Object.create(null);
  function put(rel,bytes){
    const dest=join(root,rel);
    mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,bytes);
    assets[rel]=sha(bytes);
  }
  const script=(name,code)=>{
    new Script(code,{filename:name});
    put(name,code);
    return '<script src="'+name+'"></script>';
  };
  const from=(base,...parts)=>read(join(base,...parts));
  const vendor=join(lab,'vendor','studio');
  const engine=readFileSync(join(vendor,'babylon.min.js'));
  assert.equal(sha(engine),from(vendor,'babylon.sha256').trim());
  put('runtime/babylon.js',engine);
  const fontDir=join(lab,'src','fonts'), fonts=JSON.parse(from(fontDir,'fonts.json'));
  let fontCss='';
  for (const f of fonts) {
    put('fonts/'+f.file,readFileSync(join(fontDir,f.file)));
    fontCss+='@font-face{font-family:"'+f.family+'";font-style:'+f.style+';font-weight:'+f.weight+
      ';font-display:swap;src:url("fonts/'+f.file+'") format("woff2");unicode-range:'+f.range+'}\n';
  }
  put('fonts.css',fontCss);
  let html=from(web,'Beamline-Lab-desktop.html').replace(/\r\n/g,'\n');
  const sub=(pattern,replacement)=>{
    assert(pattern.test(html),'Missing desktop build input '+pattern);
    html=html.replace(pattern,replacement);
  };
  sub(/<html lang="en-AU">/,'<html lang="en-AU" data-desktop="studio">');
  sub(/<title>Beamline Lab<\/title>/,'<title>'+product+'</title>');
  sub(/<title>Beamline Lab<\/title>/,'');
  sub(/<style id="bl-fonts">[\s\S]*?<\/style>/,'<link rel="stylesheet" href="fonts.css">');
  sub(/<script type="application\/octet-stream" id="bl-studio-data">[\s\S]*?<\/script>/,
      '<script src="runtime/babylon.js"></script>');
  sub(/<style>\s*\/\* The style sheet is kept[\s\S]*?<\/style>/, block=>{
    put('lab.css',block.slice(7,-8));
    return '<link rel="stylesheet" href="lab.css">';
  });
  let index=0;
  sub(/<script>\n\/\* Before the first paint:[\s\S]*?<\/script>/,
    s=>script('display.js',s.slice(8,-9)));
  sub(/<script>\s*\(function \(\) \{\s*var G = \['Learn'[\s\S]*?<\/script>/,
    s=>script('boot.js',s.slice(8,-9)));
  // Preserve the exact transport text in #src-engine. The simulation's worker
  // uses it to build an isolated worker, so externalizing the tag would lose it.
  const engineScript=html.match(/<script id="src-engine">([\s\S]*?)<\/script>/)?.[1];
  assert(engineScript && engineScript===from(lab,'src','engine.js').replace(/\r\n/g,'\n'));
  const hash="'sha256-"+sha(engineScript,'base64')+"'";
  const ui=join(here,'ui');
  const scripts=readdirSync(ui).filter(f=>f.endsWith('.js')).sort();
  const styles=readdirSync(ui).filter(f=>f.endsWith('.css')).sort();
  for (const f of styles) put('ui/'+f,from(ui,f));
  const loadUI=scripts.map(f=>script('ui/'+f,from(ui,f))).join('\n');
  html=html.replace(/<script>([\s\S]*?)<\/script>/g,(_s,source)=>{
    if(++index===1)return script('levels.js',source);
    assert.equal(index,2);
    const cut=source.indexOf('// ---- app.js\ntry {');
    assert(cut>0 && source.indexOf('// ---- app.js\ntry {',cut+1)===-1);
    return [script('program.js',source.slice(0,cut)),loadUI,script('start.js',source.slice(cut))].join('\n');
  });
  assert.equal(index,2);
  sub(/<\/head>/,styles.map(f=>'<link rel="stylesheet" href="ui/'+f+'">').join('\n')+'\n</head>');
  for(const f of readdirSync(join(here,'assets')).sort()){
    if(!/\.(png|svg|webp|jpg|ico|json|mp3|ogg)$/.test(f))continue;
    put('assets/'+f,readFileSync(join(here,'assets',f)));
  }
  put('index.html',html);
  const policy="default-src 'none'; script-src 'self' "+hash+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' blob: data:; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'";
  const json=(p,o)=>writeFileSync(join(target,p),JSON.stringify(o,null,2)+'\n');
  json('bundle.json',{assets,policy});
  json('package.json',{name:'beamline-lab-studio',productName:product,version,main:'main.cjs'});
  const host=['main.cjs','preload.cjs','exports.cjs','voice.cjs','studio-ws.cjs'];
  for (const file of host) {
    const bytes=readFileSync(join(here,file));
    if(file==='studio-ws.cjs')
      assert.equal(sha(bytes.toString('utf8').replace(/\r\n/g,'\n')),from(here,'studio-ws.sha256').trim());
    writeFileSync(join(target,file),bytes);
  }
  function check(folder,rel=''){
    for(const e of readdirSync(folder,{withFileTypes:true})){
      const child=join(folder,e.name);
      if(e.isDirectory())check(child,rel+e.name+'/');
      else assert(e.isFile()&&Object.hasOwn(assets,rel+e.name),'Unexpected desktop asset '+rel+e.name);
    }
  }
  check(root);
  assert.deepEqual(readdirSync(target).sort(),['bundle.json',...host,'package.json','public'].sort());
  console.log('Desktop assets verified:',Object.keys(assets).length,'in',target);
  return target;
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) assemble();
