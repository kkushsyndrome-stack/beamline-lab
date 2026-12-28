import {launch} from './driver.mjs';
const s=await launch({width:+process.env.WIDTH||1440,height:+process.env.HEIGHT||940});
try{
  for(const param of process.argv.slice(2).length?process.argv.slice(2):['home']){
    const [name,expr]=param.split('=');
    if(name!=='home'){await s.ev('BL.go('+JSON.stringify(name)+');true');await s.wait("document.documentElement.dataset.route==="+JSON.stringify(name.split('-')[0]));}
    if(expr)await s.ev(expr);
    await s.pause(name==='home'?920:2200);
    console.log(name,JSON.stringify(await s.ev("({route:BL.route(),name:document.title,theme:document.documentElement.dataset.theme,native:document.documentElement.dataset.desktop,load:BL.loadErrors,studio:window.BLStudioEngine?.Engine.Version,three:BL.gl.views.map(x=>x.el.dataset.renderer),width:document.documentElement.scrollWidth,seconds:performance.now()/1000,dialogs:Array.from(document.querySelectorAll('dialog[open]')).map(e=>e.id)})")));
    await s.shot('app-'+name+'.png');
  }
  console.log(JSON.stringify({errors:s.errors.slice(0,6),info:s.messages.slice(0,3),external:s.requests,log:s.logs().slice(-480)}));
}finally{await s.close()}
