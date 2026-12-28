// One area at a time. All destinations and set-ups come from the running
// program, so role filters, bookmarks and saved progress use the original IDs.
(function () {
  'use strict';
  const BL=window.BL, {h,desktop:D,syllabus:S}=BL;
  const page=(root,name,extra='')=>{
    const main=h('div',{class:'ds-page '+extra});
    main.appendChild(h('header',{class:'ds-heading'},h('h1',{text:name})));
    root.appendChild(main);return main;
  };
  const action=(name,route)=>h('a',{class:'ds-primary',href:'#'+route},name,D.icon('arrow-right',18));
  const label=id=>BL.meta(id)?.title||BL.sections(null,true).find(s=>s.id===id)?.title||id;
  function row(route,title,note,glyph,extra) {
    const id=route.split('-')[0];
    return h('li',{class:'ds-row'},h('a',{href:'#'+route},
      h('span',{class:'ds-glyph','aria-hidden':'true'},glyph ? D.icon(glyph,26) : BL.glyph(id,{size:29})),
      h('span',{class:'ds-row-text'},h('strong',{text:title}),note?h('span',{text:note}):null),
      extra?null:D.icon('chevron-right',18)),extra);
  }
  const entry=(id,note)=>row(id,label(id),note||BL.meta(id)?.blurb);
  const group=(title,...children)=>h('section',{class:'ds-group'},h('h2',{text:title}),h('ul',{class:'ds-list'},...children));
  const roleName=()=>BL.ROLES.find(x=>x[0]===BL.role())?.[2]||'All pathways';
  const groups=['physics','beamlab','planning','imaging','clinic','protect','learn','assess','ref'];
  const groupTitle=k=>BL.GROUPS.find(([id])=>id===k)?.[1]||'All areas';
  const oldLabs=BL.views.labs;
  let unsubscribe;
  BL.views.labs={
    title:'Labs',
    enter(root,arg) {
      if (arg==='catalogue') { oldLabs.enter(root,'');return; }
      document.documentElement.dataset.page='launcher';
      const main=page(root,'Labs','ds-library');
      const visible=BL.sections(null).filter(s=>s.id!=='home'&&BL.views[s.id]);
      const sectionList=groups.flatMap(g=>visible.filter(s=>s.group===g));
      const menu=groups.filter(g=>visible.some(s=>s.group===g)).map(g=>[g,groupTitle(g)]);
      const active=menu.some(([g])=>g===arg)||['all','pinned'].includes(arg) ? arg :
        BL.pins.list().some(id=>visible.some(s=>s.id===id))?'pinned':menu[0]?.[0]||'all';
      const search=h('input',{id:'ds-find-lab',type:'search',autocomplete:'off',placeholder:'Find a lab or set-up','aria-label':'Find a lab or set-up'});
      const field=h('label',{class:'ds-find'},D.icon('search',18),search);
      main.firstChild.appendChild(field);
      const list=h('div',{id:'ds-matches'});
      const count=h('span',{class:'sr','aria-live':'polite',role:'status'});
      const empty=()=>h('p',{class:'ds-note',text:active==='pinned'&&!search.value.trim() ?
        'Use the pin beside a lab to keep it here.' : 'No matching labs in this pathway. Try another term or change your training pathway.'});
      const areas=[...menu,['all','All areas'],['pinned','Pinned']];
      const narrow=h('select',{class:'ds-category input','aria-label':'Browse by area',on:{change:e=>BL.go('labs-'+e.target.value)}},
        areas.map(([id,title])=>h('option',{value:id,selected:id===active,text:title})));
      const nav=h('nav',{class:'ds-areas','aria-label':'Areas'},
        areas.map(([id,title])=>h('a',{href:'#labs-'+id,'aria-current':id===active?'page':null},
        id==='pinned'?D.icon('pin',16):null,title)));
      const controls=h('div',{class:'ds-choices'},nav,narrow,
        h('div',{class:'ds-views'},D.link(roleName(),'role'),D.link('Detailed catalogue','labs-catalogue')));
      main.appendChild(h('div',{class:'ds-browser'},controls,h('div',{class:'ds-directory'},count,list)));
      const pin=id=>{
        const b=D.button('ds-pin-'+id,'Pin '+label(id),()=>BL.pins.toggle(id),D.icon('pin',17));
        b.classList.add('ds-pin');b.setAttribute('aria-pressed',String(BL.pins.has(id)));
        return b;
      };
      const norm=x=>String(x||'').toLowerCase().replace(/[-‐–]/g,' ').trim();
      function display() {
        const q=norm(search.value);
        const selected=q||active==='all'?sectionList:active==='pinned'?
          BL.pins.list().map(id=>sectionList.find(s=>s.id===id)).filter(Boolean):visible.filter(s=>s.group===active);
        const sets=[];
        const filtered=selected.filter(x=>{
          if (!q) return true;
          const m=BL.meta(x.id);
          const text=norm([x.id,x.title,m?.title,m?.blurb,...(m?.keywords||[])].join(' '));
          const matches=(BL.PRESETS[x.id]||[]).filter(p=>p?.id&&/^[a-z0-9-]+$/.test(p.id)&&norm(p.title||p.name).includes(q));
          for (const p of matches) sets.push(row(x.id+'-'+p.id,p.title||p.name,label(x.id),'layers'));
          return text.includes(q);
        });
        const rows=filtered.map(s=>row(s.id,label(s.id),BL.meta(s.id)?.blurb,'',pin(s.id)));
        list.replaceChildren();
        if(rows.length)list.appendChild(group(q?'Sections':areas.find(x=>x[0]===active)[1],rows));
        if(sets.length)list.appendChild(group('Set-ups',sets));
        if(!rows.length&&!sets.length)list.appendChild(empty());
        count.textContent=rows.length+' sections and '+sets.length+' set-ups.';
        controls.classList.toggle('ds-searching',!!q);
      }
      search.addEventListener('input',display);
      search.addEventListener('keydown',e=>{
        if(e.key==='Enter')list.querySelector('li a')?.click();
        if(e.key==='Escape'&&search.value){e.preventDefault();e.stopPropagation();search.value='';display();}
      });
      unsubscribe=BL.pins.on(()=>{
        const prev=document.activeElement?.id;
        if (active==='pinned'&&!search.value.trim()) {
          display(); (BL.$(prev)||list.querySelector('.ds-pin')||search).focus({preventScroll:true});
        } else for(const b of list.querySelectorAll('.ds-pin'))
          b.setAttribute('aria-pressed',String(BL.pins.has(b.id.slice('ds-pin-'.length))));
      });
      display();
    },
    leave() {unsubscribe?.();unsubscribe=null;oldLabs.leave?.();}
  };
  function syllabus(main) {
    const sections=S.byArea(S.visible(),BL.store.get('syllabus',{})?.pathway||'teap');
    const holder=h('div',{class:'ds-syllabus'});
    for(const area of sections) {
      const f=h('details',null,h('summary',null,area.name,h('span',{text:String(area.mods.length)})));
      f.addEventListener('toggle',()=>{
        if(f.open&&!f.querySelector('ul'))f.appendChild(h('ul',{class:'ds-list'},
          area.mods.map(m=>row('module-'+m.id,m.title||m.name,S.isRead(m.id)?'Read':null,'book'))));
      });
      holder.appendChild(f);
    }
    main.appendChild(holder);
  }
  BL.views.study={
    title:'Study',
    enter(root,arg) {
      const all=arg==='syllabus', main=page(root,all?'Syllabus':'Study','ds-small');
      main.firstChild.appendChild(D.link(all?'Back to study':roleName(),all?'study':'role'));
      if(all) {syllabus(main);return;}
      const next=S.nextLesson();
      if(next) main.appendChild(h('section',{class:'ds-next-lesson'},
        h('div',null,h('p',{class:'ds-kicker',text:'Next lesson'}),h('h2',{text:next.title||next.name})),
        action('Read lesson','module-'+next.id)));
      main.appendChild(group('Learning materials',
        row('study-syllabus','Syllabus','Browse lessons by subject.','book'),
        entry('tutorials','Work through a guided experiment.'),
        entry('library','Look up a term, reference or formula.')));
      main.appendChild(group('Your studies',
        entry('plan','Plan your sessions and check what is due.'),
        entry('map','See how the lessons cover your curriculum.'),
        row('home-study','Study overview','Review progress, recent work and study goals.','chart')));
    }
  };
  BL.views.practice={
    title:'Practice',
    enter(root) {
      const main=page(root,'Practice','ds-small');
      main.firstChild.appendChild(D.link(roleName(),'role'));
      const due=BL.quizDue?.()||0;
      main.appendChild(h('section',{class:'ds-next-lesson'},h('div',null,
        h('p',{class:'ds-kicker',text:'Quick practice'}),
        h('h2',{text:due?due+' questions due for review':'Ten questions from your pathway'})),
        action(due?'Start review':'Start ten',due?'questions-due':'questions-ten')));
      main.appendChild(group('Questions and exams',entry('questions','Choose a subject, practise freely or sit a timed paper.')));
      main.appendChild(group('Practical work',
        entry('missions','Try a task inside a lab and check your result.'),
        entry('challenges','Work through a case using the lab tools.'),
        entry('assignments','Open a set of tasks and record your answers.')));
    }
  };
  BL.views.role={
    title:'Training pathway',
    enter(root) {
      const main=page(root,'Training pathway','ds-small');
      main.appendChild(h('p',{class:'ds-intro',text:'Choose which labs, lessons and questions to see. Changing pathways keeps your previous work.'}));
      const form=h('form',{class:'ds-pathways'});
      const all=h('input',{type:'checkbox',id:'ds-path-extra',checked:!!BL.role()&&BL.showAll()});
      const extra=h('label',{class:'ds-more-paths',hidden:!BL.role()},all,'Include labs from other pathways');
      const notes={romp:'Beams, dosimetry, treatment planning and quality assurance',dimp:'Image quality, CT, MR, PET and nuclear medicine',hp:'Surveys, dose assessment and shielding'};
      const options=[...BL.ROLES,['','All pathways']];
      for (const [id,name] of options) {
        const input=h('input',{type:'radio',name:'pathway',id:'ds-path-'+(id||'all'),value:id,checked:id===(BL.role()||''),
          on:{change:()=>{extra.hidden=!id;}}});
        form.appendChild(h('label',{class:'ds-path'},input,h('span',{class:'ds-row-text'},
          h('strong',{text:name}),h('span',{text:notes[id]||'Show the full catalogue and syllabus.'}))));
      }
      form.append(extra,h('button',{class:'ds-primary',type:'submit',id:'ds-path-apply'},'Continue to study',D.icon('arrow-right',18)));
      form.addEventListener('submit',event=>{
        event.preventDefault();
        const id=form.elements.pathway.value;
        BL.store.set('roleSkip',true);
        BL.setRole(id||null,!id||all.checked);
        BL.go('study');
      });
      main.appendChild(form);
    }
  };
  BL.views.guide={
    title:'Getting started',
    enter(root) {
      const main=page(root,'Getting started','ds-small');
      main.appendChild(h('p',{class:'ds-intro',text:'Beamline Lab Studio stores your work on this computer. The models are for teaching only and must never be used to make clinical decisions.'}));
      main.appendChild(group('Explore the lab',
        row('home','Open a 3D scene','Pick a preview, then open it. Drag to turn the model. In most views, hold Ctrl and use the wheel to zoom.','layers'),
        row('labs','Choose an experiment','Use Controls to change settings, Results to inspect readings and Information to learn about the model.','flask'),
        row('study','Read a lesson','Choose a training pathway to narrow the syllabus and practice questions.','book')));
      main.appendChild(group('Your workspace',
        row('about-progress','Move your progress','Save a progress file in your old copy of Beamline Lab and load that file here.','download'),
        row('role','Training pathway','Choose a specialty or keep all sections available.','compass')));
      main.appendChild(h('p',{class:'ds-note',text:'Press Ctrl + K to search, Alt + Left to go back, or ? for keyboard shortcuts. Use Settings and help to change the display, pause motion or adjust text size.'}));
    }
  };
})();
