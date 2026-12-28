// Photographs of the running lab, captured with test/art.mjs. Selecting a
// preview never starts a run or writes to the learner's saved simulation.
(function () {
  'use strict';
  const BL = window.BL, {h,desktop:D} = BL;
  const scenes = [
    ['room', 'Treatment room', 'Linear accelerator', 'Turn the gantry and follow the beam as it passes through the target.', 'Open room'],
    ['scanner', 'CT scanner', 'X-ray imaging', 'Look inside the scanner and follow the X-ray tube around the phantom.', 'Open scanner'],
    ['tracks', 'Particle tracks', 'Protons and ions', 'Send a beam into water and trace the paths of individual particles.', 'Open experiment'],
    ['dose', 'Treatment plan', 'Radiotherapy planning', 'Explore the beam angles, then calculate dose to see how the fields overlap.', 'Open plan'],
    ['spins', 'MR spins', 'Magnetic resonance', 'Step through a pulse sequence and watch the magnetisation change direction.', 'Open sequence'],
    ['volume', 'CT volume', 'Three-dimensional imaging', 'Rotate the phantom and cut through the volume to see its internal structure.', 'Explore volume'],
    ['detector', 'Detector sampling', 'Water tank', 'Examine the sensitive volume and see how a detector samples the beam.', 'Open detector'],
    ['geometry', 'Machine geometry', 'Inside the accelerator', 'Cut through the treatment head and inspect the parts that shape the beam.', 'Explore geometry']
  ].map(([id,title,area,description,action]) => {
    const launch = BL.studio.scenes.find(x => x.id === id);
    return {id,title,area,description,action,route:launch.route,section:launch.route.split('-')[0]};
  });
  D.scenes = scenes;
  D.link = (name,route,cls='ds-link') => h('a',{class:cls,href:'#'+route},name,D.icon('arrow-right',18));
  const original = BL.views.home;
  let cleanup;
  BL.views.home = {
    enter(root,arg) {
      if (arg==='chooser' || arg==='study') {
        original.enter(root,arg==='chooser'?arg:'');
        return;
      }
      const use = new Set(BL.sections(null).map(x=>x.id));
      const available = scenes.filter(s=>use.has(s.section));
      const collection = available.length ? available : scenes;
      const resume = BL.resume();
      let current = collection.findIndex(x => x.id===BL.store.get('featuredScene'));
      if(current<0) current = 0;
      const title = h('h1',{id:'ds-feature-title'});
      const label = h('div',{class:'ds-overline'});
      const about = h('p',{class:'ds-feature-copy',id:'ds-feature-copy'});
      const image = h('img',{class:'ds-picture',alt:'',fetchpriority:'high'});
      const action = h('button',{type:'button',class:'ds-primary',id:'ds-open','aria-describedby':'ds-feature-title',
        on:{click:()=>BL.studio.visit(collection[current].id)}});
      const hero = h('section',{class:'ds-feature',id:'ds-feature','aria-labelledby':'ds-feature-title'},
        image,h('div',{class:'ds-feature-shade'}),
        h('div',{class:'ds-feature-body'},
          h('div',{'aria-live':'polite','aria-atomic':'true'},label,title,about),
          h('div',{class:'ds-actions'},action,D.link('Browse labs','labs'))));
      const tiles = h('div',{class:'ds-strip',role:'group','aria-label':'3D previews'});
      const nav = h('div',{class:'ds-strip-wrap'},tiles);
      const buttons = collection.map((s,i) => h('button',{type:'button',class:'ds-tile',id:'ds-preview-'+s.id,
        'aria-controls':'ds-feature','aria-pressed':'false',on:{click:()=>choose(i,true)}},
        h('img',{src:'assets/'+s.id+'.webp',alt:'',draggable:'false',decoding:'async'}),h('span',{text:s.title})));
      tiles.append(...buttons);
      function choose(idx,remember=false) {
        current = (idx+collection.length)%collection.length;
        const s = collection[current];
        hero.dataset.scene = s.id;
        title.textContent = s.title;
        label.textContent = s.area;
        about.textContent = s.description;
        image.src = 'assets/'+s.id+'.webp';
        action.replaceChildren(s.action,D.icon('arrow-right',20));
        buttons.forEach((b,i) => {
          b.setAttribute('aria-pressed',String(i===current));
          b.tabIndex = i===current ? 0 : -1;
        });
        if(remember) {
          BL.store.set('featuredScene',s.id);
          buttons[current].focus({preventScroll:true});
        }
        requestAnimationFrame(()=>{
          const b=buttons[current];
          if(!b.isConnected)return;
          if(b.offsetLeft<tiles.scrollLeft || b.offsetLeft+b.offsetWidth>tiles.scrollLeft+tiles.clientWidth)
            tiles.scrollLeft = Math.max(0,b.offsetLeft+(b.offsetWidth-tiles.clientWidth)/2);
        });
      }
      tiles.addEventListener('keydown',e=>{
        if (e.metaKey||e.altKey||e.ctrlKey) return;
        const target = {ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:collection.length-1}[e.key];
        if (target!==undefined) { e.preventDefault();e.stopPropagation();choose(target,true); }
      });
      const prev = D.button('ds-previous','Previous preview',()=>choose(current-1,true),D.icon('chevron-left',18));
      const next = D.button('ds-next','Next preview',()=>choose(current+1,true),D.icon('chevron-right',18));
      const steps = h('div',{class:'ds-step'},prev,next);
      const cont = resume && use.has(resume.r.split('-')[0]) || resume && /^(module|tutorial|challenge)-/.test(resume.r) ?
        D.link('Continue '+resume.name,resume.r,'ds-resume') : null;
      const head = h('div',{class:'ds-strip-head'},h('h2',{text:'3D labs'}),cont,steps);
      const content = h('div',{class:'ds-home'},hero,
        h('section',{class:'ds-gallery','aria-label':'Explore 3D labs'},head,nav));
      root.appendChild(content);
      const ro = new ResizeObserver(()=>{steps.hidden=tiles.scrollWidth<=tiles.clientWidth+2;});
      ro.observe(tiles);
      cleanup=()=>ro.disconnect();
      choose(current);
    },
    leave() { cleanup?.(); cleanup=null; original.leave?.(); }
  };
})();
