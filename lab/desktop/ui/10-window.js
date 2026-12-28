// Keep the lab's route, keyboard and access services. Only the Windows chrome
// and the landing pages change. The native Save dialog is handled separately.
(function () {
  'use strict';
  const BL = window.BL, {h, ui: U} = BL, html = document.documentElement;
  const desktop = BL.desktop = {};
  if (BL.store.get('theme') === undefined) {
    BL.store.set('theme','dark');
    html.dataset.theme = 'dark';
  }
  const icon = desktop.icon = (id,size=19) => U.icon(id,{size});
  const button = desktop.button = (id,label,action,...content) =>
    h('button',{type:'button',id,class:'ds-icon','aria-label':label,title:label,on:action ? {click:action} : null},...content);
  const links = [
    ['home','Home'], ['labs','Labs'], ['study','Study'], ['practice','Practice']
  ];
  const category = desktop.category = r => {
    if (r.name === 'home') return r.arg === 'study' || r.arg === 'chooser' ? 'study' : 'home';
    if (links.some(x => x[0] === r.name)) return r.name;
    if (['role','module','tutorial','guide'].includes(r.name)) return 'study';
    if (['challenge','assignment'].includes(r.name)) return 'practice';
    const group = BL.sections(null,true).find(s => s.id === r.name)?.group;
    return group === 'learn' ? 'study' : group === 'assess' ? 'practice' : 'labs';
  };
  function install() {
    const shell = BL.$('shell'), app = BL.$('app'), top = shell.querySelector('.top'), bar = top.querySelector('.top-in');
    // The native window controls occupy the right edge. The remaining blank
    // strip can be grabbed even on a narrow window or with larger text.
    app.insertBefore(top,BL.$('side'));
    const home = h('a',{class:'ds-wordmark',href:'#home','aria-label':'Beamline Lab Studio home'},
      h('img',{src:'assets/mark.svg',alt:'',width:30,height:30}),h('span',null,'Beamline ',h('b',{text:'Lab'})));
    const back = button('ds-back','Back (Alt + Left)',()=>history.back(),icon('chevron-left',20));
    const forward = button('ds-forward','Forward (Alt + Right)',()=>history.forward(),icon('chevron-right',20));
    const historyActions = h('div',{class:'ds-history'},back,forward);
    const nav = h('nav',{class:'ds-nav','aria-label':'Main'},links.map(([id,title]) =>
      h('a',{id:'ds-nav-'+id,href:'#'+id,text:title})));
    const find = button('ds-search','Search (Ctrl + K)',()=>U.palette.open(''),icon('search',18),
      h('span',{text:'Search'}),h('kbd',{text:'Ctrl K'}));
    find.setAttribute('aria-keyshortcuts','Control+K');
    const options = button('ds-menu','Settings and help',null,icon('settings',21));
    U.menu(options,{id:'ds-menu-items',label:'Settings and help',items:() => [
      {id:'ds-options',label:'Display and access',onSelect:()=>U.display(options)},
      {id:'ds-progress',label:'Save or load progress',href:'#about-progress'},
      {id:'ds-role',label:'Training pathway',href:'#role'},
      {id:'ds-guide',label:'Getting started',href:'#guide'},
      {id:'ds-keys',label:'Keyboard shortcuts',onSelect:()=>U.keys.open()},
      {id:'ds-about',label:'About Beamline Lab',href:'#about'}
    ]});
    const compact = button('ds-nav-button','Navigate',null,icon('grid',20));
    U.menu(compact,{id:'ds-fast',label:'Navigate',items:()=>links.map(([id,title])=>({
      label:title,href:'#'+id,current:category(BL.route())===id
    }))});
    bar.prepend(home,historyActions,nav,compact,h('div',{class:'ds-drag','aria-hidden':'true'}),find);
    bar.appendChild(options);
    const update = () => {
      const active = category(BL.route());
      html.dataset.desktopArea = active;
      for (const link of nav.querySelectorAll('a')) {
        if (link.hash === '#'+active) link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
      }
      const n = window.navigation;
      back.disabled = n ? !n.canGoBack : history.length <= 1;
      forward.disabled = n ? !n.canGoForward : false;
    };
    window.navigation?.addEventListener('currententrychange',update);
    window.addEventListener('hashchange',update);
    new MutationObserver(update).observe(html,{attributes:true,attributeFilter:['data-route']});
    update();
    // The old tour points to the permanent web sidebar. The desktop guide
    // covers the actual controls and is reachable from the command palette.
    if (U.tour) U.tour.start = () => BL.go('guide');
    for(const [name,title] of links.slice(2).concat([['guide','Getting started']]))
      U.palette.addAction({id:'desktop-'+name,label:title,icon:'book',words:'Studio',run:()=>BL.go(name)});
  }
  const start = BL.start;
  BL.start = function () {
    const result = start.apply(this,arguments);
    install();
    return result;
  };
})();
