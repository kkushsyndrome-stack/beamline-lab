/* Desktop surface lighting for the analytic geometry viewer. This is a deferred
 * surface pass: every visible pixel and its depth/part/cut identity comes from
 * geom.js, including CSG, thin parts, cuts and exploded layers. No substitute
 * mesh, projection or physical model is used. The fullscreen carrier is private;
 * all interaction and calibrated annotations remain on the original canvas. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  let preferred = true;
  const vertexSource = `precision highp float;
attribute vec3 position;
attribute vec2 uv;
varying vec2 surfaceUV;
void main(void) { surfaceUV=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
  const fragmentSource = `precision highp float;
varying vec2 surfaceUV;
uniform sampler2D geometryBuffer;
uniform sampler2D albedoBuffer;
uniform vec2 texel;
uniform float sampleStep;
uniform float selected;
uniform vec3 selectionColour;
vec4 geom(vec2 delta) { return texture2D(geometryBuffer,surfaceUV+delta*texel); }
bool same(vec4 a,vec4 b) { return abs(a.y-b.y)<0.1 && abs(a.z-b.z)<0.1; }
float obscure(vec4 c,vec2 delta) {
  vec4 n=geom(delta);
  float dz=c.x-n.x;
  return step(0.5,n.y)*smoothstep(0.5,3.0,dz)*(1.0-smoothstep(4.0,28.0,dz));
}
void main(void) {
  vec4 a=texture2D(albedoBuffer,surfaceUV), c=geom(vec2(0.0));
  vec2 screen=surfaceUV-vec2(0.5);
  float halo=exp(-dot(screen*vec2(1.1,1.0),screen*vec2(1.1,1.0))*5.0);
  vec3 backdrop=mix(vec3(0.025,0.043,0.066),vec3(0.071,0.111,0.146),halo);
  if (a.a<0.5) { gl_FragColor=vec4(backdrop,1.0); return; }
  vec4 l=geom(vec2(-sampleStep,0.0)),r=geom(vec2(sampleStep,0.0));
  vec4 u=geom(vec2(0.0,-sampleStep)),d=geom(vec2(0.0,sampleStep));
  bool sl=same(c,l),sr=same(c,r),su=same(c,u),sd=same(c,d);
  float dx=sl&&sr?(r.x-l.x)/(2.0*sampleStep):sr?(r.x-c.x)/sampleStep:sl?(c.x-l.x)/sampleStep:0.0;
  float dy=su&&sd?(u.x-d.x)/(2.0*sampleStep):su?(u.x-c.x)/sampleStep:sd?(c.x-d.x)/sampleStep:0.0;
  vec3 n=normalize(vec3(dx,dy,1.0)), eye=vec3(0.0,0.0,1.0);
  vec3 key=normalize(vec3(-0.65,0.8,1.1)), fill=normalize(vec3(0.9,-0.1,0.65));
  float metallic=c.w;
  float diffuse=0.29+0.62*max(0.0,dot(n,key))+0.18*max(0.0,dot(n,fill));
  vec3 halfKey=normalize(key+eye),halfFill=normalize(fill+eye);
  float spec=pow(max(0.0,dot(n,halfKey)),mix(26.0,82.0,metallic));
  float softbox=pow(max(0.0,dot(n,halfFill)),18.0);
  float fresnel=pow(1.0-max(0.0,n.z),3.0);
  float ao=obscure(c,vec2(3.0,0.0))+obscure(c,vec2(-3.0,0.0))+obscure(c,vec2(0.0,3.0))+obscure(c,vec2(0.0,-3.0));
  ao+=0.5*(obscure(c,vec2(8.0,0.0))+obscure(c,vec2(-8.0,0.0))+obscure(c,vec2(0.0,8.0))+obscure(c,vec2(0.0,-8.0)));
  vec3 colour=a.rgb*diffuse*(1.0-0.065*ao);
  colour+=mix(vec3(1.0,0.97,0.90),a.rgb,metallic*0.45)*spec*mix(0.18,0.5,metallic);
  colour+=vec3(0.65,0.82,0.94)*(softbox*0.10+fresnel*0.17);
  bool edge=!(sl&&sr&&su&&sd);
  if(edge && sampleStep<2.1) colour*=0.73;
  // A cut face keeps the established flat material colour and hatch convention.
  if(c.z>0.5) {
    float hatch=mod(floor((surfaceUV.x/texel.x+surfaceUV.y/texel.y)/sampleStep),5.0);
    colour=a.rgb*(hatch<1.0?0.62:0.84);
  }
  if(abs(c.y-selected)<0.1) {
    colour=mix(colour,selectionColour,0.29);
    vec4 l2=geom(vec2(-2.0,0.0)),r2=geom(vec2(2.0,0.0)),u2=geom(vec2(0.0,-2.0)),d2=geom(vec2(0.0,2.0));
    if(sampleStep<2.1 && (edge||abs(c.y-l2.y)>0.1||abs(c.y-r2.y)>0.1||abs(c.y-u2.y)>0.1||abs(c.y-d2.y)>0.1)) colour=selectionColour;
  }
  gl_FragColor=vec4(clamp(colour,0.0,1.0),1.0);
}`;
  BL.studio.geometry = function (box, toolbar, repaint) {
    let engine=null, scene=null, material=null, mesh=null, canvas=null, textures=[], arrays=null,
      width=0,height=0,alive=true,active=preferred,ready=false,failed=false,generation=0,frames=0;
    const button=BL.ui.button({id:'geom-studio',label:'Studio',icon:'layers',kind:'quiet',size:'small',
      title:'Studio surface lighting',pressed:active,onClick:()=>{
        active=!active; preferred=active;
        if(active)start(); else release();
        reflect(); repaint();
      }});
    button.setAttribute('aria-label','Studio surface lighting');
    toolbar.appendChild(button);
    function reflect() {
      const state=failed?'unavailable':!active?'off':ready?'on':'loading';
      box.dataset.studio=state;
      button.setAttribute('aria-pressed',String(active&&!failed));
      button.title=failed?'Studio unavailable; classic analytic view is active':'Studio surface lighting';
    }
    function release() {
      ++generation; ready=false; arrays=null;width=height=0;
      textures.forEach(t=>t.dispose()); textures=[];
      if(scene)scene.dispose(); scene=null;material=null;mesh=null;
      if(engine)engine.dispose();engine=null;canvas=null;
    }
    async function start() {
      if(!alive||!active||engine)return;
      const token=++generation;
      try {
        const B=await BL.studio.load();
        if(!alive||!active||token!==generation)return;
        canvas=document.createElement('canvas');
        const gl=canvas.getContext('webgl2',{antialias:false,stencil:true,preserveDrawingBuffer:true});
        if(!gl||gl.isContextLost())throw Error('WebGL 2 unavailable');
        engine=new B.Engine(canvas,false,{preserveDrawingBuffer:true,stencil:true,doNotHandleContextLost:false});
        if(!engine.getCaps().textureFloat)throw Error('Floating-point depth textures unavailable');
        scene=new B.Scene(engine);scene.clearColor=new B.Color4(0,0,0,1);
        scene.activeCamera=new B.FreeCamera('Analytic geometry display',new B.Vector3(0,0,-1),scene);
        mesh=new B.Mesh('Exact analytic pixel carrier',scene);
        const data=new B.VertexData();
        data.positions=[-1,-1,0,1,-1,0,1,1,0,-1,1,0];
        data.uvs=[0,1,1,1,1,0,0,0];data.indices=[0,1,2,0,2,3];data.applyToMesh(mesh);
        mesh.alwaysSelectAsActiveMesh=true;mesh.isPickable=false;
        material=new B.ShaderMaterial('Analytic equipment surfaces',scene,{vertexSource,fragmentSource},
          {attributes:['position','uv'],uniforms:['texel','sampleStep','selected','selectionColour'],samplers:['geometryBuffer','albedoBuffer']});
        material.backFaceCulling=false;material.disableDepthWrite=true;mesh.material=material;
        // Allocate a valid texture before shader compilation; resized on first paint.
        allocate(B,1,1);
        await material.forceCompilationAsync(mesh);
        if(!alive||!active||token!==generation)return;
        ready=true;failed=false;
        canvas.addEventListener('webglcontextlost',lost);
        reflect();repaint();
      }catch(e){
        if(!alive||token!==generation)return;
        release();failed=true;reflect();repaint();
      }
    }
    function lost(e) {
      e.preventDefault();release();failed=true;reflect();repaint();
    }
    function allocate(B,w,h) {
      textures.forEach(t=>t.dispose());width=w;height=h;
      arrays={geometry:new Float32Array(w*h*4),albedo:new Uint8Array(w*h*4)};
      textures=[new B.RawTexture(arrays.geometry,w,h,B.Constants.TEXTUREFORMAT_RGBA,scene,false,false,B.Texture.NEAREST_SAMPLINGMODE,B.Constants.TEXTURETYPE_FLOAT),
        new B.RawTexture(arrays.albedo,w,h,B.Constants.TEXTUREFORMAT_RGBA,scene,false,false,B.Texture.NEAREST_SAMPLINGMODE)];
      textures.forEach(t=>{t.wrapU=B.Texture.CLAMP_ADDRESSMODE;t.wrapV=B.Texture.CLAMP_ADDRESSMODE;});
      material.setTexture('geometryBuffer',textures[0]);material.setTexture('albedoBuffer',textures[1]);
      engine.setSize(w,h);
    }
    const api={
      paint(ctx,C,V,buffer,mode,step,sel,selection) {
        const supported=mode==='solid'||mode==='layers';
        button.hidden=!supported;
        box.dataset.renderer=supported&&ready&&active?'studio':'classic';
        if(!supported||!ready||!active||!V)return false;
        try {
          const B=window.BLStudioEngine,w=V.W,h=V.H;
          if(width!==w||height!==h)allocate(B,w,h);
          const g=arrays.geometry,a=arrays.albedo;
          for(let k=0;k<w*h;k++) {
            const p=buffer.pid[k],o=k*4;
            if(p<0){g[o]=g[o+1]=g[o+2]=g[o+3]=0;a[o]=a[o+1]=a[o+2]=a[o+3]=0;continue;}
            const part=C.parts[p],col=part.col;
            g[o]=buffer.depth[k]/V.s;g[o+1]=p+1;g[o+2]=buffer.cut[k];
            g[o+3]=/metal|heavy|electrode|shield/.test(part.role)?0.8:0.08;
            a[o]=col[0];a[o+1]=col[1];a[o+2]=col[2];a[o+3]=255;
          }
          textures[0].update(g);textures[1].update(a);
          material.setVector2('texel',new B.Vector2(1/w,1/h));material.setFloat('sampleStep',step);
          material.setFloat('selected',sel+1);material.setVector3('selectionColour',new B.Vector3(selection[0]/255,selection[1]/255,selection[2]/255));
          scene.render();ctx.drawImage(canvas,0,0);frames++;return true;
        }catch(e){release();failed=true;reflect();return false;}
      },
      status(){return {active,ready,failed,frames,width,height,engine:engine?.getClassName(),textures:textures.length};},
      destroy(){alive=false;release();button.remove();}
    };
    reflect();if(active)start();return api;
  };
})();
