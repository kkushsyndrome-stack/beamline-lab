// The room and the close-up share the same aperture. Only the comparison
// slider uses a private copy. Following the walkthrough never saves a setup.
(function () {
  'use strict';
  const BL=window.BL, {h,ui:U}=BL, D=BL.desktop;
  const steps=[
    // Sentence onsets measured on the bundled recordings, in seconds.
    {id:'beam',name:'Beam',title:'Follow the beam',next:'See the leaves',starts:[0,4.721,7.836],
      text:'Follow the beam from the treatment head to the small target inside the phantom. Rotate the gantry and watch where the beam enters. The point it rotates around is called the isocentre.'},
    {id:'leaves',name:'Leaves',title:'Shape the opening',next:'Compare fields',starts:[0,2.749,5.298],
      text:'Look between the two banks of metal leaves. Each pair can open by a different amount. Together, those small steps shape the opening around a curved target.'},
    {id:'field',name:'Field',title:'Compare the outlines',next:'Back to room',starts:[0,2.874,5.170,9.500,11.101],
      text:'The jaws set the outer limits of the field. The leaves can narrow it further. Watch the opening change, then compare its outline with the target. This shows geometry. The dose needs a separate calculation.'}
  ];
  const el=(tag,cls,...children)=>h(tag,{class:cls},...children);
  const btn=(id,label,click)=>h('button',{type:'button',id,text:label,on:{click}});
  const number=n=>n.toLocaleString('en-AU',{minimumFractionDigits:1,maximumFractionDigits:1});
  function area(polys){
    return polys.reduce((sum,points)=>{
      let twice=0;
      points.forEach(([x,y],i)=>{const [a,b]=points[(i+1)%points.length];twice+=x*b-y*a;});
      return sum+Math.abs(twice)/2;
    },0);
  }
  // Hold the jaws fixed at the positions which enclose this fitted MLC.
  // Varying the margin refits the leaves and recomputes the enclosing jaws.
  function comparison(host,room) {
    const api=BL.machlab.room, ns='http://www.w3.org/2000/svg';
    function svg(parent,tag,attrs) {
      const n=document.createElementNS(ns,tag);
      for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
      parent.append(n);return n;
    }
    const fig=el('figure','ds-field'),plot=el('div','ds-field-map');
    const image=svg(plot,'svg',{viewBox:'-180 -155 360 310',role:'img','aria-labelledby':'ds-field-description'});
    const desc=svg(image,'title',{id:'ds-field-description'});
    const grid=svg(image,'g',{stroke:'#547383','stroke-width':'.65',opacity:'.34'});
    const jaw=svg(image,'rect',{fill:'#b4cddd','fill-opacity':'.055',stroke:'#b4cddd','stroke-width':'1.6','stroke-dasharray':'5 5'});
    const opening=svg(image,'path',{fill:'#f6bc66','fill-opacity':'.25',stroke:'#f7c078','stroke-width':'2','stroke-linejoin':'round'});
    const target=svg(image,'path',{fill:'#61d8c8','fill-opacity':'.22',stroke:'#84e6d8','stroke-width':'2'});
    svg(image,'path',{d:'M-6 0H6 M0 -6V6',stroke:'white','stroke-width':'1.4'});
    const key=el('div','ds-field-key',el('span','jaws','Jaws'),el('span','opening','Leaf opening'),el('span','target','Target'));
    const value=h('output',{id:'ds-field-margin-value',for:'ds-field-margin'});
    const range=h('input',{type:'range',id:'ds-field-margin',min:0,max:2,step:.1,value:String(room.margin),
      'aria-label':'Leaf margin in centimetres'});
    const label=h('label',{for:'ds-field-margin'},'Leaf margin',range,value);
    const measure=h('p',{id:'ds-field-areas','aria-live':'polite','aria-atomic':'true'});
    const note=el('figcaption','ds-field-foot',label,measure);
    fig.append(plot,key,note);host.append(fig);
    const hull=api.targetHull(room.g,room.c,room.t);
    function draw(){
      const margin=Number(range.value),ap=api.aperture({...room,shape:'target',margin}),[l,r,b,t]=ap.jaws;
      const polys=api.aperturePolys(ap);
      const max=api.aperture({...room,shape:'target',margin:2}).jaws;
      const scale=142/Math.max(1,...max.map(Math.abs));
      const path=poly=>poly.map(([x,y],i)=>(i?'L':'M')+x*scale+' '+(-y*scale)).join(' ')+'Z';
      if(!grid.childNodes.length){
        for(let k=-Math.ceil(180/scale);k<=Math.ceil(180/scale);k++){
          const p=k*scale;
          if(Math.abs(p)<=150)svg(grid,'line',{x1:-166,x2:166,y1:p,y2:p});
          if(Math.abs(p)<=166)svg(grid,'line',{x1:p,x2:p,y1:-150,y2:150});
        }
      }
      for(const [k,v] of Object.entries({x:l*scale,y:-t*scale,width:(r-l)*scale,height:(t-b)*scale}))jaw.setAttribute(k,v);
      target.setAttribute('d',path(hull));opening.setAttribute('d',polys.map(path).join(' '));
      const jaws=(r-l)*(t-b),leaf=area(polys);
      value.value=number(margin)+' cm';range.setAttribute('aria-valuetext',value.value);
      measure.textContent='Jaw opening '+number(jaws)+' cm²   ·   Leaf opening '+number(leaf)+' cm²';
      desc.textContent='Beam’s-eye view at the isocentre. Grid spacing 1 cm. '+measure.textContent+'. Margin '+value.value+'.';
      fig.dataset.jawArea=String(jaws);fig.dataset.leafArea=String(leaf);
    }
    range.addEventListener('input',draw);draw();
  }
  function narrate(button,status,onSpeaking,cue){
    let audio=null,speech=null,seq=0,active=false;
    const synth=window.speechSynthesis;
    function stop(){
      ++seq;active=false;
      if(audio){
        audio.onplaying=audio.ontimeupdate=audio.onended=audio.onerror=null;
        audio.pause();audio.removeAttribute('src');audio.load();audio=null;
      }
      if(speech){speech=null;synth?.cancel();}
      button.setAttribute('aria-pressed','false');button.textContent='Listen';
      status.textContent='';onSpeaking(false);cue(-1);
    }
    function device(step,token){
      if(token!==seq||speech)return;
      cue(-1);
      const voices=synth?.getVoices().filter(v=>v.localService&&/^en(-|_)/i.test(v.lang))||[];
      if(!voices.length||typeof SpeechSynthesisUtterance!=='function'){
        stop();status.textContent='No local narration is available. The full text is shown here.';return;
      }
      speech=new SpeechSynthesisUtterance(step.text);
      speech.voice=voices.find(v=>v.lang==='en-AU')||voices[0];speech.lang=speech.voice.lang;speech.rate=.96;
      speech.onend=()=>{if(token===seq)stop();};
      speech.onerror=()=>{if(token===seq){stop();status.textContent='The device voice is unavailable.';}};
      synth.speak(speech);
    }
    function play(step){
      if(active){stop();return;}
      stop();const token=seq;active=true;onSpeaking(true);
      button.setAttribute('aria-pressed','true');button.textContent='Stop';
      audio=new Audio('assets/explain-'+step.id+'.mp3');
      audio.onplaying=audio.ontimeupdate=()=>{
        if(token===seq&&!speech)cue(step.starts.findLastIndex(t=>t<=audio.currentTime));
      };
      audio.onended=()=>{if(token===seq)stop();};
      audio.onerror=()=>device(step,token);
      audio.play().catch(()=>device(step,token));
    }
    return {play,stop};
  }
  D.explainRoom=()=>{
    const state=BL.machlab.roomState(),holder=BL.$('machines-room-view');
    if(!state||!holder||BL.$('ds-explain')?.open)return;
    const room={...state.room},marker=document.createComment('Live room');
    let mounted=null,voice=null,current=-1,returnRoom=null,off=null;
    const visual=el('div','ds-explain-visual');
    const progress=el('div','ds-explain-steps');
    progress.setAttribute('role','group');progress.setAttribute('aria-label','Walkthrough steps');
    const heading=h('h3',{id:'ds-explain-heading',tabindex:-1});
    const text=h('p',{class:'ds-explain-text'});
    const read=btn('ds-explain-read','Listen',()=>{
      live.open=false;endVoice();narrator.play(steps[current]);
    });
    read.setAttribute('aria-pressed','false');
    const help=h('p',{class:'ds-explain-hint'});
    const spoken=h('span',{class:'ds-explain-feedback',role:'status'});
    const narrator=narrate(read,spoken,speaking=>{
      if(mounted){if(speaking)mounted.play();else mounted.pause();}
    },index=>{
      for(const [i,sentence] of [...text.children].entries()){
        if(i===index)sentence.setAttribute('aria-current','true');
        else sentence.removeAttribute('aria-current');
      }
    });
    const back=btn('ds-explain-back','Back',()=>show(current-1));
    const next=btn('ds-explain-next','Next',()=>current===steps.length-1?dialog.close():show(current+1));
    const live=el('details','ds-explain-live',h('summary',{},
      el('span','ds-explain-ask','Ask a question by voice'),el('span','ds-explain-return','Back to explanation')));
    const liveHost=el('div','ds-explain-voice');live.append(liveHost);
    function endVoice(){voice?.dispose();voice=null;}
    live.addEventListener('toggle',()=>{
      if(!live.open||!dialog.isOpen){endVoice();if(dialog.isOpen)dialog.body.scrollTop=0;return;}
      narrator.stop();mounted?.pause();
      voice=D.mountTutor(liveHost,{onTopic:id=>{
        const index=steps.findIndex(x=>x.id===id);
        if(index>=0&&dialog.isOpen&&live.open)show(index,true);
      }});
      live.scrollIntoView({block:'nearest',behavior:'instant'});
    });
    const side=el('section','ds-explain-side',progress,heading,text,help,
      el('div','ds-explain-audio',read,spoken),live,el('div','ds-explain-move',back,next));
    side.setAttribute('aria-labelledby','ds-explain-heading');
    const body=el('div','ds-explain-layout',visual,side);
    const dialog=U.modal({id:'ds-explain',class:'ds-explain',title:'Inside the treatment room',body,
      onClose:()=>{cleanup();endVoice();off?.();document.removeEventListener('visibilitychange',hide);}});
    function cleanup(){
      narrator.stop();mounted?.dispose();mounted=null;
      if(returnRoom){returnRoom();returnRoom=null;}
      visual.replaceChildren();
    }
    function hide(){if(document.hidden){narrator.stop();mounted?.pause();live.open=false;endVoice();}}
    function show(i,fromVoice=false){
      if(!dialog.isOpen||i<0||i>=steps.length||i===current)return;
      cleanup();current=i;
      const step=steps[i];
      body.dataset.topic=step.id;
      for(const [n,b] of [...progress.children].entries()){
        if(n===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
      }
      heading.textContent=step.title;next.textContent=step.next;back.hidden=i===0;
      text.replaceChildren(...step.text.split(/(?<=\.) /).map((s,i)=>el('span','',i?' '+s:s)));
      if(i===0){
        // Reparent the live workbench canvas. This retains the camera,
        // overlays and the actual rendering context, including the 2D fallback.
        const stub=el('div','ds-explain-placeholder');
        stub.style.height=holder.getBoundingClientRect().height+'px';
        holder.before(marker,stub);
        const bar=el('div','ds-angle-strip');
        const angle=h('input',{id:'ds-preview-angle',type:'range',min:0,max:359,step:1,
          'aria-label':'Preview gantry angle',value:String(Math.round(room.g)%360)});
        const degrees=h('output',{id:'ds-preview-degrees',for:'ds-preview-angle'});
        const detail=h('span',{class:'ds-preview-caption',role:'status'});
        bar.append(h('label',{for:'ds-preview-angle'},'Gantry',angle,degrees),detail);
        function preview(a) {
          const value=BL.machlab.previewRoomAngle(a);
          angle.disabled=!value;
          degrees.value=number(value?.angle??room.g)+'°';
          angle.setAttribute('aria-valuetext',degrees.value);
          detail.textContent=!value?'Stop the arc in the room to try another angle.':
            value.collision?'Collision in this preview. '+value.collision+'.':'Preview only. Your room settings stay unchanged.';
          detail.classList.toggle('warning',!!value?.collision);
        }
        angle.addEventListener('input',()=>preview(Number(angle.value)));
        visual.append(holder,bar);
        preview(room.g);
        const v=BL.gl?.views.find(q=>q.el.id==='machines-3d');
        returnRoom=()=>{
          BL.machlab.previewRoomAngle(null);
          if(marker.parentNode)marker.replaceWith(holder);
          stub.remove();if(v&&!v.dead)v.redraw();U.stageBudget();
        };
        v?.redraw();
        help.textContent='Collimator '+number(room.c)+'°   ·   Couch '+number(room.t)+'°';
      }else if(i===1){
        mounted=D.mountLeaves(visual);
        const canvas=visual.querySelector('.ds-leaves canvas');
        const hint=()=>{help.textContent=(canvas&&!canvas.hidden?'Drag to turn the view. ':'')+
          'Move the slider to open or close the leaves.';};
        hint();canvas?.addEventListener('webglcontextlost',hint,{once:true});
      }else{
        comparison(visual,room);
        help.textContent='Adjust the margin to refit the leaves. Grid spacing is 1 cm at the isocentre. This is a preview.';
      }
      if(!fromVoice){dialog.body.scrollTop=0;heading.focus({preventScroll:true});}
    }
    steps.forEach((step,i)=>progress.append(btn('ds-step-'+step.id,step.name,()=>show(i))));
    off=U.onLeave(()=>dialog.close('leave'));
    document.addEventListener('visibilitychange',hide);
    dialog.open();show(0);
  };
})();
