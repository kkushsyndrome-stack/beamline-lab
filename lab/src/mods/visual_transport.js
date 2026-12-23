// Selected histories from the existing bench callback. No simulation, seeding or scoring here.
(function () {
  'use strict';
  const BL = window.BL, ui = BL.ui, h = BL.h;
  const species = ['Electron', 'Photon', 'Positron', 'Proton'];
  BL.addStyle('visual-transport', `
    #bench-replay.btn { color:var(--screen-ink); border-color:var(--screen-line); background:var(--screen-3) }
    #ve-replay { width:min(1660px,96vw); max-width:96vw; max-height:95vh; padding:0; background:var(--screen); color:var(--screen-ink); border:1px solid var(--screen-line); color-scheme:dark; }
    #ve-replay::backdrop { background:var(--screen); -webkit-backdrop-filter:none; backdrop-filter:none }
    #ve-replay .ui-modal-head { display:none }
    #ve-replay .ui-modal-body { padding:0; max-height:95vh; overflow:auto }
    .ve-workspace { --ve-accent:var(--screen-accent, var(--lamp)); --ve-active:var(--screen); --focus:var(--screen-focus, #9be3c9); font:calc(14px * var(--ts, 1))/1.45 var(--font-b); color:var(--screen-ink) }
    .ve-workspace :is(button,select) { color:var(--screen-ink); font:500 calc(14px * var(--ts, 1))/1.2 var(--font-d); background:var(--screen-3); border:1px solid var(--screen-line); border-radius:6px; min-height:34px; padding:6px 11px; cursor:pointer; white-space:nowrap }
    .ve-workspace :is(button,select):hover:not(:disabled):not([aria-disabled=true]) { color:var(--ve-accent); background:var(--ve-active) }
    .ve-workspace button[aria-pressed=true] { color:var(--ve-accent); border-color:var(--ve-accent); background:var(--ve-active); box-shadow:inset 0 0 0 1px var(--ve-accent) }
    .ve-workspace :disabled,.ve-workspace [aria-disabled=true] { opacity:.54; cursor:default }
    .ve-workspace :focus-visible { outline:var(--focus-w, 2px) solid var(--focus); outline-offset:var(--focus-off, 2px) }
    .ve-workspace .btn.icon-only { width:34px; min-width:34px; padding:0; justify-content:center }
    .ve-top,.ve-actions,.ve-viewbar,.ve-tag,.ve-field,.ve-choose,.ve-ghost,.ve-playback,.ve-buttons,.ve-readline,.ve-note,.ve-switch {display:flex; align-items:center; gap:8px}
    .ve-top,.ve-viewbar,.ve-field,.ve-readline,.ve-note {justify-content:space-between}
    .ve-top { background:var(--screen-2); padding:18px 22px; gap:22px; flex-wrap:wrap; border-bottom:1px solid var(--screen-line) }
    .ve-heading {flex:1}
    .ve-heading h2 { color:var(--screen-ink); font:600 calc(27px * var(--ts, 1))/1.12 var(--font-d); margin:3px 0 0 }
    .ve-overline { font:600 calc(12px * var(--ts, 1)) var(--font-d); letter-spacing:.14em; text-transform:uppercase; color:var(--screen-dim) }
    .ve-actions {gap:20px; flex-wrap:wrap}
    .ve-actions label {color:var(--screen-dim); font-size:calc(13px * var(--ts, 1))}
    #ve-quality {margin-left:5px}
    .ve-switch {background:var(--screen); padding:3px; gap:2px; border-radius:8px; border:1px solid var(--screen-line)}
    .ve-switch .btn { min-height:30px; background:transparent; border:1px solid transparent; color:var(--screen-dim); padding:5px 10px }
    .ve-main {display:grid; grid-template-columns:minmax(0,1fr) 286px}
    .ve-screen {min-width:0}
    .ve-viewbar,.ve-readline {padding:10px 18px; color:var(--screen-dim); font:calc(13px * var(--ts, 1)) var(--font-b)}
    .ve-tag { color:var(--screen-ink); font-family:var(--font-m); font-size:calc(12px * var(--ts, 1)) }
    #ve-backend {color:var(--screen-dim); border-left:1px solid var(--screen-line); padding-left:10px; margin-left:4px}
    .ve-stage {position:relative; isolation:isolate; overflow:hidden; width:100%; height:clamp(320px,calc(90vh - 300px),780px); background:var(--screen); outline-offset:-2px!important}
    .ve-stage canvas {position:absolute; inset:0; width:100%; height:100%; pointer-events:none}
    #ve-marker {position:absolute; left:-8px; top:-8px; z-index:2; pointer-events:none; width:16px; height:16px; border-radius:50%; border:1.5px solid currentColor; box-shadow:0 0 0 2px var(--screen); background:var(--screen)}
    #ve-marker::before {content:''; position:absolute; width:5px; height:5px; border-radius:50%; top:50%; left:50%; transform:translate(-50%,-50%); background:currentColor}
    #ve-marker i {position:absolute; left:17px; top:50%; margin-top:-4px; border:4px solid transparent; border-left:7px solid currentColor}
    #ve-status {color:var(--screen-ink); font:calc(12px * var(--ts, 1)) var(--font-m)}
    #ve-source {font-size:calc(12px * var(--ts, 1))}
    .ve-panel {min-width:0; background:var(--screen-2); padding:22px 18px; border-left:1px solid var(--screen-line)}
    .ve-field {font:600 calc(16px * var(--ts, 1)) var(--font-d); margin-bottom:12px}
    .ve-field>span:last-child {font:calc(12px * var(--ts, 1)) var(--font-m); color:var(--screen-dim)}
    .ve-choose {gap:5px; margin-bottom:24px}
    #ve-history {min-width:0; flex:1; padding:6px 5px}
    #ve-all {min-height:30px; font-size:calc(13px * var(--ts, 1)); padding:4px 8px}
    .ve-filters {display:grid; gap:4px}
    .ve-filters button {display:flex; align-items:center; gap:10px; min-height:38px; color:var(--screen-ink); background:transparent; border:1px solid transparent; font:calc(14px * var(--ts, 1)) var(--font-b); text-align:left}
    .ve-filters i {display:inline-block; width:24px; height:0; border-top:2px solid var(--species)}
    #ve-q1 i {border-top-style:dashed}
    .ve-filters b {margin-left:auto; font:calc(13px * var(--ts, 1)) var(--font-m)}
    .ve-ghost {margin:12px 0 20px; color:var(--screen-dim); font-size:calc(13px * var(--ts, 1)); cursor:pointer}
    .ve-ghost input {accent-color:var(--ve-accent); width:16px; height:16px; margin:0 4px 0 0}
    .ve-readout {border-top:1px solid var(--screen-line); padding:18px 0; border-bottom:1px solid var(--screen-line)}
    .ve-readout dl {display:grid; grid-template-columns:1fr 1fr .8fr; margin:0 0 10px; gap:5px}
    .ve-readout dt,#ve-medium {color:var(--screen-dim); font-size:calc(12px * var(--ts, 1))}
    .ve-readout dd {font:calc(14px * var(--ts, 1)) var(--font-m); margin:3px 0 0; font-variant-numeric:tabular-nums}
    .ve-panel p {font-size:calc(13px * var(--ts, 1)); color:var(--screen-dim); line-height:1.55; margin:16px 0 0}
    .ve-controls {background:var(--screen-2); border-top:1px solid var(--screen-line); padding:16px 18px}
    .ve-playback {gap:16px}
    .ve-buttons {gap:5px}
    #ve-play {width:84px; justify-content:center; background:var(--ve-accent); color:var(--screen); font-weight:600}
    .ve-stride {display:flex; align-items:center; gap:6px; color:var(--screen-dim); font-size:calc(12px * var(--ts, 1))}
    /* the dialog is dark in either theme, so the switch and the quiet button take the stage's colours, not the page's */
    .ve-stride .seg {background:var(--screen-3); border-color:var(--screen-ctl); flex-wrap:nowrap}
    .ve-stride .seg button {min-height:30px; white-space:nowrap; color:var(--screen-dim)}
    .ve-stride .seg button:hover:not(:disabled) {background:var(--screen-3); color:var(--screen-ink)}
    .ve-stride .seg button[aria-checked=true] {background:var(--screen-tint); color:var(--screen-ink); box-shadow:inset 0 0 0 1px var(--ve-accent)}
    #ve-table.btn {color:var(--screen-ink)}
    #ve-table.btn:hover:not(:disabled) {background:var(--screen-3); color:var(--screen-ink)}
    .ve-timeline {flex:1; position:relative; min-width:60px; height:34px; display:flex; align-items:center}
    #ve-scrub {width:100%; height:26px; cursor:pointer; margin:0; accent-color:var(--ve-accent); background:transparent}
    #ve-ribbon {width:calc(100% - 14px); height:4px; position:absolute; left:7px; bottom:0; pointer-events:none}
    #ve-count {color:var(--screen-ink); font:calc(13px * var(--ts, 1)) var(--font-m); min-width:110px; text-align:right}
    .ve-note {font-size:calc(12px * var(--ts, 1)); margin-top:10px; color:var(--screen-dim); flex-wrap:wrap}
    #ve-reduced {display:inline-flex; align-items:center; gap:6px; color:var(--screen-ink); background:var(--screen-2); border:1px solid var(--screen-ctl); border-radius:6px; padding:2px 8px}
    #ve-reduced[hidden] {display:none}
    #ve-reduced svg {flex:none}
    .ve-table-wrap {margin-top:10px; max-height:260px; overflow:auto; border:1px solid var(--screen-line)}
    .ve-table-wrap[hidden] {display:none}
    .ve-table {border-collapse:collapse; width:100%; font:calc(12px * var(--ts, 1)) var(--font-m); color:var(--screen-ink)}
    .ve-table th,.ve-table td {padding:3px 8px; text-align:right; border-bottom:1px solid var(--screen-line); font-variant-numeric:tabular-nums}
    .ve-table th {position:sticky; top:0; background:var(--screen-2); color:var(--screen-dim); font-weight:600}
    .ve-table tbody tr {cursor:pointer}
    .ve-table tbody tr[aria-current] td {background:var(--screen-tint)}
    .ve-table tbody tr[aria-current] td:first-child {box-shadow:inset 3px 0 0 var(--ve-accent)}
    .ve-table-note {margin:0; padding:6px 8px; color:var(--screen-dim)}
    .ve-filters i {forced-color-adjust:none}
    @media (forced-colors:active) {
      .ve-workspace button[aria-pressed=true] { background:Highlight; color:HighlightText; border-color:HighlightText; forced-color-adjust:none; box-shadow:inset 0 0 0 2px HighlightText }
      #ve-marker {forced-color-adjust:none}
    }
    @media(max-width:1050px) {
      .ve-main {grid-template-columns:minmax(0,1fr) 258px}
      .ve-top {gap:10px; padding:12px 14px}
      .ve-actions {gap:10px}
      .ve-heading h2 {font-size:calc(22px * var(--ts, 1))}
      .ve-panel {padding:18px 12px}
      .ve-playback {gap:8px; flex-wrap:wrap; justify-content:space-between}
      .ve-timeline {flex-basis:100%; order:-1}
      .ve-controls {padding:12px}
    }
    @media(max-width:880px) {
      .ve-actions {order:3; width:100%; justify-content:space-between}
      .ve-main {display:flex; flex-direction:column}
      .ve-stage {height:clamp(235px,50vw,420px)}
      .ve-panel {border:0; border-top:1px solid var(--screen-line)}
      .ve-filters {grid-template-columns:1fr 1fr}
      .ve-readout dl {max-width:400px}
      .ve-choose {margin-bottom:12px}
      .ve-readline {flex-wrap:wrap}
      .ve-ghost {margin:10px 0}
    }
    @media(max-width:580px) {
      #ve-replay {width:100vw; max-width:100vw; border-radius:0; max-height:100dvh}
      #ve-replay .ui-modal-body {max-height:100dvh}
      .ve-overline {letter-spacing:.06em}
      .ve-top {padding:10px; gap:8px}
      .ve-heading {flex:1 1 175px}
      .ve-heading h2 {font-size:calc(20px * var(--ts, 1))}
      .ve-workspace .ve-switch button {font-size:calc(13px * var(--ts, 1)); padding:5px 7px}
      .ve-viewbar,.ve-readline {padding:6px 10px}
      .ve-tag {gap:5px}
      .ve-viewbar svg {display:none}
      #ve-backend {padding-left:5px; margin-left:0}
      .ve-playback {flex-wrap:wrap; justify-content:space-between}
      .ve-timeline {flex-basis:100%; order:-1}
      .ve-stride>span {display:none}
      #ve-count {min-width:0; font-size:calc(12px * var(--ts, 1))}
      #ve-play {width:67px; padding:4px; gap:3px}
      #ve-speed {padding:5px}
      .ve-choose {margin-bottom:12px}
      .ve-ghost,.ve-panel p {font-size:calc(13px * var(--ts, 1))}
      .ve-panel,.ve-controls {padding:10px}
      .ve-filters button {gap:6px; padding:5px}
      .ve-filters i {width:16px}
      .ve-note {margin-top:6px}
    }
  `);
  const int = BL.fmt.int;
  const row = (cls, ...kids) => h('div', { class: 've-' + cls }, ...kids);
  const button = (name, label, fn, icon) => ui.button({ id:'ve-' + name, label, icon, size:'small', onClick:fn });
  const iconButton = (name, title, icon, fn) => ui.button({ id:'ve-' + name, title, ariaLabel:title, icon, size:'small', onClick:fn });
  function select(name, title, items, value, changed) {
    const box = h('select', { id:'ve-' + name, 'aria-label':title, on:{change:() => changed(box.value)} },
      items.map(([key, label]) => h('option', { value:key, text:label })));
    box.value = String(value);
    return box;
  }
  // A control that cannot act now is marked aria-disabled, not disabled, so keyboard focus stays where it is.
  const setOff = (el, on) => { const v = String(!!on); if (el.getAttribute('aria-disabled') !== v) el.setAttribute('aria-disabled', v); };
  // Write a value only when it has changed: a write that changes nothing still costs style and layout in the next frame.
  const put = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  const isOff = el => el.getAttribute('aria-disabled') === 'true';
  const plural = (n, word) => BL.fmt.int(n) + ' ' + word + (n === 1 ? '' : 's');
  function subset(s, q) {
    if (q === null) return s;
    const out = [];
    for (let i = 0; i < s.length; i += 5) if (s[i] === q) out.push(q, s[i + 1], s[i + 2], s[i + 3], s[i + 4]);
    return out;
  }
  function viewer(b, list, overflow, onClose) {
    const V = BL.visual, T = BL.visualPlane;
    const w = b.W, scene = b.scene.id, options = V.settings(BL.store.get('visual', {}));
    const records = list.map(h => T.analyse(w, scene, h));
    const best = records.reduce((a, r) => r.score > a.score ? r : a);
    const state = { current:best, q:null, context:true, focus:'Detail', data:[], index:0, step:'one', options };
    const full = [0, 0, w.nx * w.h, w.ny * w.h];
    let view, ratio, track, backdrop, frames, observer, media, offTheme, offMotion, fraction = 0, tableFrom = 0, readAt = 0, stale = false, markAt = '', markColour = '';
    const backend = h('span', { id:'ve-backend' });
    const play = button('play', 'Play', toggle, 'play');
    const previous = iconButton('prev', 'Step back', 'chevron-left', () => { if (!isOff(previous)) step(-1); });
    const next = iconButton('next', 'Step on', 'chevron-right', () => { if (!isOff(next)) step(1); });
    // how far one step goes: the trace bar's switch, with the change of species as the third choice
    const stride = ui.seg({ id:'ve-step', ariaLabel:'Step', size:'small', value:'one', items:[['one','One','One recorded segment'],['pct','2 %','2 % of the recorded segments'],['kind','Species','To the next change of species']], onChange:v => { state.step = v; } });
    const progress = h('input', { id:'ve-scrub', type:'range', min:1, step:1, 'aria-label':'Recorded segment',
      on:{input:() => seek(+progress.value, true), change:() => say(position())} });
    const count = h('span', { id:'ve-count' });
    const ribbon = h('canvas', { id:'ve-ribbon', 'aria-hidden':'true', width:2048, height:4 });
    const speed = select('speed','Replay speed',[[0.25,'¼×'],[0.5,'½×'],[1,'1×'],[2,'2×']],1,()=>{});
    const name = h('span', { id:'ve-kind' }), status = h('div', { id:'ve-status' });
    const dataCell = (id, title) => h('div', {}, h('dt', { text:title }), h('dd', { id:'ve-' + id }));
    const xRead = dataCell('x','X (cm)'), yRead = dataCell('y','Y (cm)'), bRead = dataCell('bz','Bz (T)');
    const medium = h('span', { id:'ve-medium' });
    const marker = h('div',{ id:'ve-marker','aria-hidden':'true' }, h('i'));
    const image = h('canvas',{ id:'ve-grid','aria-hidden':'true' });
    const summary = h('p',{ id:'ve-summary', class:'sr' });
    const stage = h('div',{ class:'ve-stage', id:'ve-stage', tabindex:0, role:'group', 'aria-describedby':'ve-summary',
      'aria-label':'Recorded XY tracks. Left and right step through segments, with Shift five steps at a time. Space plays or pauses. Home and End jump to the first and last segment.' },image,marker);
    const selector = select('history','Recorded history',records.map(r=>[r.id,'#'+r.id+'  ·  '+int(r.samples.length/5)+' segments']),
      best.id, id => choose(records.find(r=>r.id === +id)));
    const back = iconButton('prior','Previous history','chevron-left',()=>cycle(-1));
    const ahead = iconButton('following','Next history','chevron-right',()=>cycle(1));
    const filters = species.map((label,i) => {
      const el = h('button',{id:'ve-q'+i,type:'button',style:'--species:'+T.colours[i],
        on:{click:()=>{ if (isOff(el)) return; state.q = state.q === i-1 ? null : i-1; reload(); sayFilter();}}},h('i'),label,h('b'));
      return el;
    });
    const all = button('all','All species',()=>{state.q=null;reload();sayFilter();});
    const context = h('input',{id:'ve-context',type:'checkbox',checked:true,on:{change:()=>{state.context=context.checked;redraw();}}});
    const settings = V.modes.map(mode => button(mode.toLowerCase(),mode,()=>{options.mode=mode;preferences();}));
    const quality = select('quality','Graphics quality',V.qualities.map(q=>[q,q]),options.quality,q=>{options.quality=q;preferences();});
    const camera = ['Detail','Full grid'].map(label=>button(label==='Detail'?'detail':'full',label,()=>{ if (label==='Detail' && !state.current.detail) return; state.focus=label;redraw();}));
    const help = h('p',{id:'ve-help'});
    const tableBox = h('div',{ id:'ve-table-box', class:'ve-table-wrap', role:'region', tabindex:0, 'aria-label':'Recorded segments as a table', hidden:true });
    const tableButton = ui.button({ id:'ve-table', label:'Show as table', kind:'quiet', size:'small', onClick:() => showTable(tableBox.hidden) });
    tableButton.setAttribute('aria-expanded','false'); tableButton.setAttribute('aria-controls','ve-table-box');
    const sceneTitle = h('h2',{text:b.scene.title});
    const reduced = h('span',{id:'ve-reduced'},ui.icon('warning',{size:13}),'Motion paused. Use the arrows or scrubber.');
    const actions = row('actions',row('switch',settings),h('label',{for:quality.id},'Quality ',quality));
    const panel = row('panel',
      row('field',h('label',{for:selector.id},'History'),h('span',{text:int(records.length)+' recorded'})),
      row('choose',back,selector,ahead),
      row('field',h('span',{text:'Trace segments'}),all),
      row('filters',filters),
      h('label',{class:'ve-ghost',for:context.id},context,'Show other histories (up to 24)'),
      row('readout',row('field',h('span',{text:'Endpoint'}),name),h('dl',{},xRead,yRead,bRead),medium),
      help,overflow?h('p',{text:'The recording buffer filled. Only complete histories are listed.'}):null);
    const playback = row('playback',row('buttons',play,previous,next),
      row('stride',h('span',{'aria-hidden':'true',text:'Step'}),stride),
      row('timeline',ribbon,progress),count,speed);
    const controls = row('controls',playback,row('note',h('span',{text:'Recorded order only · No physical time or particle ancestry'}), reduced, tableButton), tableBox);
    const content = row('workspace',
      row('top',row('heading',h('div',{class:'ve-overline',text:'Particle transport  /  History replay'}),sceneTitle),actions,
        button('return','Back to bench',()=>modal.close(),'close')),
      row('main',row('screen',summary,row('viewbar',row('tag',ui.icon('layers', {size:16}),'XY plane',backend),row('switch',camera)),stage,
        row('readline',status,h('span',{id:'ve-source'})),controls),panel));
    const modal = ui.modal({id:'ve-replay',title:'Particle transport · '+b.scene.title,body:content,onClose:dispose});
    modal.el.addEventListener('keydown', ev => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey || /^(SELECT|INPUT)$/.test(ev.target.tagName) || tableBox.contains(ev.target) || stride.contains(ev.target)) return;
      if (ev.key==='ArrowRight' || ev.key==='ArrowLeft') step(ev.key==='ArrowLeft'?-1:1,ev.shiftKey);
      else if (ev.key==='Home' || ev.key==='End') seek(ev.key==='Home'?1:state.data.length/5);
      else if (ev.code==='Space' && ev.target === stage) toggle();
      else return;
      ev.stopPropagation(); ev.preventDefault();
    });
    const say = text => { try { ui.announce(text); } catch (e) { /* the status region is optional */ } };
    const fieldWords = (() => {
      let g = [];
      try { if (BL.visualField && BL.visualField.version === 1) g = BL.visualField.glyphs(w, V.projection(800, 450, full)); } catch (e) { g = []; }
      let into = false, out = false, top = 0;
      for (const p of g) { if (p.bz > 0) into = true; else if (p.bz < 0) out = true; top = Math.max(top, Math.abs(p.bz)); }
      if (!into && !out) return 'no magnetic field';
      return (into && out ? 'a magnetic field into the plane in some places and out of it in others' : 'a magnetic field ' + (into ? 'into' : 'out of') + ' the plane') + ', up to ' + BL.fmt.sig(top, 3) + ' T';
    })();
    function describe() {
      const r = state.current, s = r.samples, c = r.counts;
      let l = Infinity, t = Infinity, rt = -Infinity, bt = -Infinity;
      for (let i = 0; i < s.length; i += 5) {
        l = Math.min(l, s[i+1], s[i+3]); rt = Math.max(rt, s[i+1], s[i+3]);
        t = Math.min(t, s[i+2], s[i+4]); bt = Math.max(bt, s[i+2], s[i+4]);
      }
      const kinds = species.map((n, i) => c[i] ? plural(c[i], n.toLowerCase()) : '').filter(Boolean).join(', ');
      summary.textContent = 'History ' + r.id + ' has ' + plural(s.length / 5, 'segment') + ' (' + kinds + '), spanning ' +
        BL.fmt.sig(rt - l, 3) + ' cm across and ' + BL.fmt.sig(bt - t, 3) + ' cm down, with ' + fieldWords + '.';
    }
    function position() {
      const n = state.index, s = state.data, i = (n - 1) * 5;
      return 'Segment ' + int(n) + ' of ' + int(s.length / 5) + ', ' + species[s[i] + 1].toLowerCase() + ', ending at x ' + s[i+3].toFixed(2) + ', y ' + s[i+4].toFixed(2) + ' cm.';
    }
    function sayFilter() {
      say((state.q === null ? 'All species' : species[state.q + 1] + ' only') + ': ' + int(state.data.length / 5) + ' segments.');
    }
    function buildTable() {
      BL.clear(tableBox);
      // a long history is shown a thousand segments at a time: the thousand that holds the segment shown
      const n = state.data.length / 5, first = tableFrom = Math.floor((state.index - 1) / 1000) * 1000, rows = Math.min(n, first + 1000), body = h('tbody');
      for (let i = first; i < rows; i++) {
        const p = i * 5, s = state.data;
        body.appendChild(h('tr', { 'data-n':String(i + 1), on:{ click:() => seek(i + 1) } }, h('td', { text:String(i + 1) }), h('td', { text:species[s[p] + 1] }),
          ...[1,2,3,4].map(k => h('td', { text:s[p + k].toFixed(4) }))));
      }
      tableBox.appendChild(h('table', { class:'ve-table' },
        h('caption', { class:'sr', text:'History ' + state.current.id + ', ' + (state.q === null ? 'all species' : species[state.q + 1].toLowerCase() + ' only') + ', recorded segments in order' }),
        h('thead', {}, h('tr', {}, ['Segment','Species','Start x (cm)','Start y (cm)','End x (cm)','End y (cm)'].map(t => h('th', { scope:'col', text:t })))), body));
      if (n > 1000) tableBox.appendChild(h('p', { class:'ve-table-note', text:'Segments ' + int(first + 1) + ' to ' + int(rows) + ' of ' + int(n) + ' are shown. The table follows the replay.' }));
    }
    function showTable(on) {
      tableBox.hidden = !on;
      tableButton.setAttribute('aria-expanded', String(on));
      if (on) { buildTable(); markRow(); } else BL.clear(tableBox);
      say(on ? 'The segment table is shown below the controls.' : 'The segment table is hidden.');
    }
    function halted() { motion(); say(ui.motionPaused() ? 'Playback stopped because motion is paused.' : 'Replay finished.'); }
    function cycle(d) {
      choose(records[(records.indexOf(state.current)+d+records.length)%records.length]);
    }
    function choose(rec) {
      state.current=rec; selector.value=String(rec.id);
      if (state.q !== null && !rec.counts[state.q+1]) state.q=null;
      reload();
      say('History ' + rec.id + ', ' + int(state.data.length / 5) + ' segments.');
    }
    function reload() {
      frames.stop();
      const r=state.current;
      state.data=subset(r.samples,state.q);
      state.index=state.data.length/5;
      fraction=0;
      track.set(state.data);
      progress.max=String(state.index);
      for (let i=0;i<4;i++) {
        setOff(filters[i],!r.counts[i]);
        filters[i].lastChild.textContent=int(r.counts[i]);
        filters[i].setAttribute('aria-pressed',String(state.q===i-1));
      }
      all.setPressed(state.q===null);
      const c=ribbon.getContext('2d'), n=state.index;
      c.clearRect(0,0,ribbon.width,4);
      for(let i=0;i<n;) {
        const from=i, q=state.data[i*5];
        while(i<n && state.data[i*5]===q) i++;
        c.fillStyle=T.colours[q+1];
        c.fillRect(from/n*ribbon.width,0,(i-from)/n*ribbon.width,4);
      }
      describe();
      if (!tableBox.hidden) buildTable();
      redraw(); motion();
    }
    function preferences() {
      BL.store.set('visual', { ...options });
      redraw();
    }
    function redraw() {
      if (!modal.isOpen || !track) return;
      const detail=state.current.detail, focus=detail && state.focus==='Detail';
      const width=stage.clientWidth || 800, height=stage.clientHeight || 450;
      view=V.projection(width,height,focus?detail:full);
      ratio=V.resolution(options.quality,window.devicePixelRatio || 1);
      quality.title='Render scale '+Math.round(ratio*100)+'% of CSS size. All recorded segments are retained.';
      settings.forEach((b,i)=>b.setPressed(options.mode===V.modes[i]));
      setOff(camera[0],!detail); camera[0].setPressed(!!focus); camera[1].setPressed(!focus);
      const others=state.context?records.filter(r=>r!==state.current).slice(0,24).map(r=>subset(r.samples,state.q)):[];
      backdrop(view,ratio,options.mode,others);
      const hints={
        shower:'Follow dashed photon paths and the shorter, winding charged tracks. Select a species to isolate it.',
        orbits:'The arrow follows the current chord. Crosses mark a field into the plane and dots mark a field out of it.',
        ere:'Look for electron paths that cross into air and curve back to water. Compare the field settings on the bench.'
      };
      help.textContent=options.mode==='Educational'?hints[scene]:
        options.mode==='Scientific'?'Coordinates are recorded endpoints. Material and field use the segment midpoint. The bench retains the scored dose.':
        'Glow highlights paths. Brightness carries no energy or dose information.';
      draw();
    }
    function draw() {
      const start=state.observeDraw && performance.now();
      const n=state.index, s=state.data, i=(n-1)*5, q=s[i], x=s[i+3], y=s[i+4];
      track.draw(view,ratio,n,options.mode);
      const px=view.x(x), py=view.y(y), dx=x-s[i+1], dy=y-s[i+2];
      const inside=px>=0 && px<=view.width && py>=0 && py<=view.height;
      if(marker.hidden===inside) marker.hidden=!inside;
      const at='translate('+px+'px,'+py+'px) rotate('+Math.atan2(dy,dx)+'rad)';
      if(at!==markAt) { markAt=at; marker.style.transform=at; }
      if(T.colours[q+1]!==markColour) { markColour=T.colours[q+1]; marker.style.color=markColour; }
      const still=dx===0 && dy===0;
      if(marker.firstChild.hidden!==still) marker.firstChild.hidden=still;
      // The picture and the marker move every frame. The numbers beside them are text, and text costs layout, so while playing they are
      // written about ten times a second (from the same segment, never ahead of it); at every stop, seek and choice they are exact.
      const now=performance.now();
      if(!frames.playing || now-readAt>=100) { readAt=now; readouts(); } else stale=true;
      if(state.observeDraw) state.observeDraw(performance.now()-start);
    }
    function readouts() {
      stale=false;
      const n=state.index, s=state.data, i=(n-1)*5, q=s[i], x=s[i+3], y=s[i+4];
      const px=view.x(x), py=view.y(y), inside=px>=0 && px<=view.width && py>=0 && py<=view.height;
      const k=T.cell(w,(s[i+1]+x)/2,(s[i+2]+y)/2);
      const field=k<0?null:w.bz[k];
      put(name,species[q+1]);
      put(xRead.lastChild,x.toFixed(4)); put(yRead.lastChild,y.toFixed(4));
      put(bRead.lastChild,field===null?'–':(field>0?'+':'')+BL.fmt.sig(field,4));
      put(medium,k<0?'Outside grid':BL.B.MATS[w.mat[k]].name+' at midpoint'+(field?(field>0?' · Into plane':' · Out of plane'):''));
      put(status,'History '+state.current.id+' · '+species[q+1]+(inside?'':' · Endpoint outside detail'));
      if(progress.value!==String(n)) progress.value=String(n);
      put(count,int(n)+' / '+int(s.length/5));
      setOff(previous,n===1); setOff(next,n===s.length/5);
      markRow();
    }
    // One step: one segment, 2 % of them, or to the first segment of the next (or of this, or the one before) run of one species.
    function step(dir, big) {
      const s=state.data, total=s.length/5, times=big?5:1;
      let n=state.index;
      if (state.step!=='kind') { seek(n+dir*times*(state.step==='pct'?Math.max(1,Math.round(total*0.02)):1)); return; }
      const q=k=>s[(k-1)*5];
      for (let j=0;j<times;j++) {
        if (dir>0) { const from=q(n); while (n<total && q(n)===from) n++; }
        else { if (n>1) n--; while (n>1 && q(n-1)===q(n)) n--; }
      }
      seek(n);
    }
    // the table's row of the segment shown: marked, and kept in sight inside the table's own box
    function markRow() {
      if (tableBox.hidden) return;
      if (Math.floor((state.index-1)/1000)*1000!==tableFrom) buildTable();
      const old=tableBox.querySelector('[aria-current]'), at=tableBox.querySelector('[data-n="'+state.index+'"]');
      if (old===at) return;
      if (old) old.removeAttribute('aria-current');
      if (!at) return;
      at.setAttribute('aria-current','true');
      const head=tableBox.querySelector('thead'), top=at.offsetTop-(head?head.offsetHeight:0), end=at.offsetTop+at.offsetHeight-tableBox.clientHeight;
      if (tableBox.scrollTop>top) tableBox.scrollTop=top; else if (tableBox.scrollTop<end) tableBox.scrollTop=end;
    }
    function seek(i, quiet) {
      frames.stop(); fraction=0;
      state.index=Math.min(state.data.length/5,Math.max(1,i)); draw(); motion();
      if (!quiet) say(position());
    }
    function motion() {
      const paused=ui.motionPaused();
      sampling();
      if (paused) frames.stop();
      if(stale && !frames.playing) readouts();
      const running=frames.playing;
      play.setLabel(running?'Pause':'Play'); play.setPressed(running);
      setOff(play,paused || state.data.length===5);
      reduced.hidden=!paused;
      const icon=play.querySelector('svg');
      if(icon) play.replaceChild(ui.icon(running?'pause':'play',{size:16}),icon);
    }
    function sampling() {
      const el=BL.$('ve-source');
      if (el) el.textContent=b.running?'Measurement continues on the bench':b.show.live && !ui.motionPaused()?'Live sampling continues on the bench':'Bench sampling paused';
    }
    const offDone=b.on('done',sampling);
    function toggle() {
      if (!frames.playing && ui.motionPaused()) { say('Play is off because reduced motion is on. Use the arrow keys or the scrubber.'); return; }
      if (!frames.playing && state.data.length <= 5) { say('This history has one segment, so there is nothing to play.'); return; }
      if (frames.playing) frames.stop();
      else if (!ui.motionPaused() && state.data.length>5) {
        if (state.index===state.data.length/5) seek(1, true);
        frames.start();
      }
      motion();
      say(frames.playing ? 'Playing.' : 'Paused.');
    }
    function advance(dt) {
      const total=state.data.length/5;
      fraction+=dt*Number(speed.value)*total/10000;
      const add=Math.floor(fraction);
      if(add) { fraction-=add; state.index=Math.min(total,state.index+add); draw(); }
      return state.index<total;
    }
    function dispose() {
      try {
        offDone();
        if(frames) frames.destroy();
        if(observer) observer.disconnect();
        if(offMotion) offMotion();
        if(offTheme) offTheme();
        if(media?.removeEventListener) media.removeEventListener('change',motion);
        if(track) track.destroy();
      } finally { V.active=null; onClose(); }
    }
    modal.open();
    try {
      backdrop=T.plane(image,w);
      track=V.lines(stage,T.colours,t=>{backend.textContent=t;});
      frames=V.clock(stage,advance,halted);
      offMotion=ui.onMotion(motion); offTheme=BL.onTheme(redraw);
      media=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
      if(media?.addEventListener) media.addEventListener('change',motion);
      if(window.ResizeObserver) { observer=new ResizeObserver(redraw); observer.observe(stage); }
      reload(); V.active=state;
      stage.focus({preventScroll:true});
    } catch (e) { modal.close(); throw e; }
    return modal;
  }

  function benchReplay(b) {
    if (!['shower','orbits','ere'].includes(b.scene.id)) return;
    const V = BL.visual;
    const recorder=V.createRecorder(b.scene.id==='ere'?1024:24);
    const off=[];
    let modal=null, launch=null;
    function release() {
      try {
        off.splice(0).forEach(f=>f());
        if(modal) modal.close();
      } finally {
        b.historyRecorder=null;
        if(launch) launch.remove();
      }
    }
    function open() {
      if (modal) return;
      if (b.changed || b.drag) { BL.toast('Finish the current edit or drag, then open History replay.'); return; }
      if (!recorder.histories.length) {
        BL.toast(recorder.overflow?'Recording capacity reached. Reset counts and try a shorter history.':'Turn on Tracks, then press Run to record histories.');
        return;
      }
      modal=viewer(b,recorder.histories.slice(),recorder.overflow,()=>{b.replayOpen=false; b.needDraw=true; modal=null;});
      b.replayOpen=true;
    }
    function reset() {
      if(modal) modal.close();
      recorder.reset(); b.historyRecorder=recorder;
    }
    function update() {
      if (recorder.full) b.historyRecorder=null;
    }
    try {
      launch=ui.button({id:'bench-replay',label:'History replay',icon:'step',kind:'quiet',size:'small',onClick:open});
      launch.setAttribute('aria-haspopup','dialog');
      b.btnRun.after(launch);
      off.push(b.on('scene',reset),b.on('edit',reset),b.on('resetCounts',reset),b.on('source',reset),b.on('update',update));
      // the replay's keys are handled in its dialog; the keys sheet lists them (display.js lists none of these)
      if (ui.keys && ui.keys.describe) off.push(ui.keys.describe({id:'bench-replay-keys',keys:['ArrowLeft','ArrowRight','Home','End','Space'],label:'Step through a recorded history (with Shift, five steps), jump to its first or last step, or play and pause',where:'History replay'}));
      reset();
    } catch (e) { release(); throw e; }
    return release;
  }
  // Registration only: the bench page reads BL.visual.benchReplay when it mounts.
  if (BL.visual) BL.visual.benchReplay = benchReplay;
})();
