// A single picture uses the workbench's own toolbar. In a comparison, each
// picture keeps its camera and export controls so the target stays unambiguous.
(function () {
  'use strict';
  const BL = window.BL, ui = BL.ui;
  const selector = '.ct-gl-tools, .tps3d-bar, .wb-pane-tools';
  const camera = /-(?:zoom-in|zoom-out|studio|labels)$/;
  BL.desktop.viewActions = view => {
    const host = view.closest(selector);
    if (!host) return [];
    return Array.from(host.children).filter(b => camera.test(b.id) && !b.hidden).map(b => ({
      id: b.id + '-choice',
      label: b.id.endsWith('-zoom-in') ? 'Zoom in' : b.id.endsWith('-zoom-out') ? 'Zoom out' :
        b.id.endsWith('-studio') ? 'Studio lighting' : 'Part labels',
      check: b.hasAttribute('aria-pressed') ? b.getAttribute('aria-pressed') === 'true' : undefined,
      disabled: b.disabled || b.getAttribute('aria-disabled') === 'true',
      onSelect: () => { b.click(); view.focus({preventScroll:true}); }
    }));
  };
  const create = ui.desktopWorkbench;
  ui.desktopWorkbench = (W,K) => {
    create(W,K);
    const bar = W.toolbar, stage = W.stage;
    let active = null;
    function restore() {
      if (!active) return;
      const {host,anchor,pane} = active;
      host.classList.remove('ds-scene-tools');
      pane.classList.remove('ds-single-scene');
      if (anchor.parentNode) anchor.replaceWith(host);
      else host.remove();
      active = null;
    }
    function sync() {
      const panes = Array.from(stage.children).filter(p => p.matches('.wb-pane:not([hidden])'));
      const pane = panes.length === 1 ? panes[0] : null;
      if (active && (active.pane !== pane || !pane.contains(active.anchor) || !bar.contains(active.host))) restore();
      if (!pane || active) return;
      const host = Array.from(pane.querySelectorAll(selector)).find(x=>!x.hidden && x.querySelector('button[id$="-views"]'));
      const end = bar.querySelector('.wb-toolbar-end');
      if (!host || !end) return;
      const anchor = document.createComment('View tools');
      host.before(anchor);
      active = {host,anchor,pane};
      host.classList.add('ds-scene-tools');
      pane.classList.add('ds-single-scene');
      bar.insertBefore(host,end);
      ui.stageBudget();
    }
    const observer = new MutationObserver(sync);
    observer.observe(stage,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
    ui.onLeave(() => { observer.disconnect(); restore(); });
    sync();
  };
})();
