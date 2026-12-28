// Architectural finishes for the desktop treatment room. The colour and
// surface response live on the original three planes, including the laser hits.
// Maps are from the four CC0 sets listed in THIRD_PARTY_NOTICES.md.
(function () {
  'use strict';
  const sources={
    floor:'terrazzo.jpg',normal:'terrazzo-normal.jpg',arm:'terrazzo-arm.jpg',
    oak:'oak.jpg',light:'studio-light.webp',landscape:'horizon.webp',cart:'cart.webp'
  };
  const maps=Object.create(null);
  let loading=null,cart=null;
  function ready(){
    if(!loading)loading=Promise.all([loadCart(),...Object.entries(sources).map(async([id,name])=>{
      const img=new Image();img.src='assets/'+name;
      try{await img.decode();maps[id]=img;}catch{ /* Keep the painted finish if a local file is missing. */ }
    })]);
    return loading;
  }
  async function loadCart(){
    try{
      const r=await fetch('assets/cart.json');if(!r.ok)return;
      const g=await r.json();
      if(g.pos?.length!==16302||g.nrm?.length!==g.pos.length||g.uv?.length!==10868||
         g.idx?.length!==21243||g.idx.some(i=>!Number.isInteger(i)||i<0||i>=5434))return;
      cart=g;
    }catch{ /* A decorative prop must never prevent a room from opening. */ }
  }
  function trolley(B,scene,p,software){
    if(!cart||!maps.cart)return null;
    const mat=p.enamel('Cart finish','#d1dfe3',.13,.52);
    mat.albedoTexture=texture(B,scene,'cart',software);
    const mesh=p.surface('Equipment cart',cart,mat,true);
    mesh.position.set(183,-130,-270);mesh.rotation.y=-.18;
    mesh.computeWorldMatrix(true);
    return mesh;
  }
  function texture(B,scene,key,software){
    const img=maps[key];if(!img)return null;
    const scale=software ? .5 : 1;
    const width=img.naturalWidth*scale,height=img.naturalHeight*scale;
    const t=new B.DynamicTexture('Room '+key,{width,height},scene,true);
    t.getContext().drawImage(img,0,0,width,height);t.update(false);
    return t;
  }
  function light(B,scene,p,software){
    const sun=scene.lights.find(l=>l.name==='Ceiling panels');
    const rim=scene.lights.find(l=>l.name==='Cool rim');
    const sky=scene.lights.find(l=>l.name==='Softbox');
    if(sun){sun.diffuse=p.color('#fff0df');sun.intensity=1.72;}
    if(rim){rim.diffuse=p.color('#97d7f0');rim.specular=rim.diffuse.scale(.32);rim.intensity=1.14;}
    if(sky)sky.intensity=.78;
    const env=texture(B,scene,'light',software);
    if(env){
      env.coordinatesMode=B.Texture.EQUIRECTANGULAR_MODE;env.level=.48;
      for(const mat of [p.shell,p.bone,p.titanium,p.aluminum,p.glaze,p.steel]){
        mat.reflectionTexture=env;mat.environmentIntensity=.47;
      }
    }
    p.bone.roughness=.25;p.shell.roughness=.32;
    p.titanium.metallic=.52;p.aluminum.metallic=.44;
  }
  function rect(c,colour,x,y,w,h){c.fillStyle=colour;c.fillRect(x,y,w,h);}
  function glow(c,x,y,rx,ry,col){
    c.save();c.translate(x,y);c.scale(rx,ry);
    const grad=c.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,col);grad.addColorStop(1,'rgba(0,0,0,0)');
    rect(c,grad,-1,-1,2,2);c.restore();
  }
  function floor(B,scene,mat,c,software){
    // The scanned tile covers two metres. Match the normal and ARM maps
    // to this same scale and the room's 11 m extent.
    const n=200;
    if(maps.floor){
      c.save();
      rect(c,'#47616b',-550,-550,1100,1100);
      c.globalAlpha=.50;
      for(let i=0;i<6;i++)for(let j=0;j<6;j++)
        c.drawImage(maps.floor,-550+i*n,-550+j*n,n+.15,n+.15);
      c.globalAlpha=1;rect(c,'#18364054',-550,-550,1100,1100);
      c.restore();
      for(const key of ['normal','arm']){
        const t=texture(B,scene,key,software);if(!t)continue;
        t.gammaSpace=false;t.uScale=t.vScale=1100/n;
        t.wrapU=t.wrapV=B.Texture.WRAP_ADDRESSMODE;
        if(key==='normal'){
          t.level=.27;mat.bumpTexture=t;mat.invertNormalMapY=true;
        }else{
          mat.metallicTexture=t;mat.useRoughnessFromMetallicTextureAlpha=false;
          mat.useRoughnessFromMetallicTextureGreen=true;mat.useMetallnessFromMetallicTextureBlue=true;
          mat.useAmbientOcclusionFromMetallicTextureRed=true;mat.roughness=1;mat.metallic=.05;
          mat.specularIntensity=.23;
        }
      }
    }
    glow(c,-360,12,176,252,'#bce6f336');
    glow(c,20,112,233,360,'#d2e8e32e');
    glow(c,170,-275,155,160,'#ffd19d29');
    const shade=(x,y,dx,dy)=>{
      const gradient=c.createLinearGradient(x,y,x+dx,y+dy);
      gradient.addColorStop(0,'#08151dcd');gradient.addColorStop(.22,'#0c1e2d91');
      gradient.addColorStop(1,'#12242c00');return gradient;
    };
    rect(c,shade(-440,0,60,0),-440,-550,60,1100);
    rect(c,shade(0,-340,0,56),-550,-340,1100,56);
  }
  function wall(c,west) {
    // studio.enclosure supplies a centimetre transform with positive y up.
    // All reveals, timber and diffusers are painted into the same wall UVs.
    rect(c,'#20333d',-550,-130,1100,380);
    const panel=c.createLinearGradient(0,-130,0,250);
    for(const [stop,color] of [[0,'#182d38'],[.18,'#35515d'],[.50,'#4e6770'],[.71,'#637e86'],[.83,'#2b4553'],[1,'#1e3641']])
      panel.addColorStop(stop,color);
    for(let i=-5;i<5;i++){
      const x=110*i;
      rect(c,panel,x+.8,-130,109.2,380);rect(c,'#90a6ab73',x+1,-130,.5,380);
    }
    const timber=(x,w)=>{
      rect(c,'#201e1d',x,-119,w,270);
      for(let p=x;p<x+w-3;p+=6.2){
        const grain=c.createLinearGradient(p,0,p+5.1,0);
        grain.addColorStop(0,'#594633');grain.addColorStop(.22,'#b88b67');
        grain.addColorStop(.81,'#c69772');grain.addColorStop(1,'#76563f');
        rect(c,grain,p,-119,5,270);
        if(maps.oak){
          c.save();c.globalAlpha=.59;
          for(let i=0;i<5;i++)c.drawImage(maps.oak,((p-x)*17)%900,0,90,1024,p+.1,-119+i*54,4.65,54);
          c.restore();
        }
      }
      glow(c,x+w/2,129,w*.7,124,'#ffe0b470');
    };
    if(west){
      timber(-337,193);
      // A framed landscape behind glass, with a narrow shadow gap.
      const x=-87,y=-55,w=292,h=147;
      glow(c,x+w/2,y+70,230,153,'#dbf5fd48');
      rect(c,'#172933',x-4,y-5,w+8,h+9);
      rect(c,'#869997',x-2.4,y-2.4,w+4.8,h+4.8);
      rect(c,'#16232b',x-1.8,y-1.8,w+3.6,h+3.6);
      if(maps.landscape){
        c.save();c.translate(x,y+h);c.scale(1,-1);
        c.drawImage(maps.landscape,908,311,696,350,0,0,w,h);
        const glazing=c.createLinearGradient(0,0,0,h);
        glazing.addColorStop(0,'#dbe9f014');glazing.addColorStop(.59,'#e6f3ec18');glazing.addColorStop(1,'#34526248');
        rect(c,glazing,0,0,w,h);c.restore();
      }
      for(const left of [x+w/3,x+2*w/3])rect(c,'#122b3691',left-1,y,2,h);
    }else{
      timber(266,149);
      rect(c,'#182832',-300,-124,118,246);
      rect(c,'#4b616a',-297.4,-122,112.7,240.5);
      rect(c,'#172d36',-278,4,73,41);
      rect(c,'#74dcc9',-267,124,50,2.4);
      rect(c,'#b1bdba',-204,-35,2.5,27);
      const x=183;
      glow(c,x,115,90,138,'#fff0d85a');
      c.save();c.translate(x,68);c.scale(1,-1);
      c.fillStyle='#e2f2f2b0';c.textAlign='center';c.font='500 31px sans-serif';c.fillText('01',0,0);
      c.restore();
    }
    rect(c,'#142630',-550,-130,1100,12);
    rect(c,'#859da3',-550,-118.5,1100,1.1);
    rect(c,'#b2ffed',-550,-115.5,1100,1.1);
    rect(c,'#162a35',-550,136,1100,14);
    rect(c,'#87a5ab',-550,150,1100,1);
    rect(c,'#eefcfb',-550,138,1100,4);
    const wash=c.createLinearGradient(0,136,0,60);
    wash.addColorStop(0,'#bbf2f669');wash.addColorStop(1,'#96d7ee00');
    rect(c,wash,-550,60,1100,76);
    for(let i=-4;i<=4;i++)glow(c,i*110+54,124,66,127,i%3?'#c7ecff28':'#f3debf36');
  }
  function finish(B,scene,mat,name,c,software){
    c.save();
    try{if(name==='floor')floor(B,scene,mat,c,software);else wall(c,name==='wallL');}
    finally{c.restore();}
  }
  window.BL.desktop.roomMaterials={ready,light,finish,trolley,loaded:()=>Object.keys(maps).sort()};
})();
