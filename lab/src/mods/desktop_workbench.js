/* Progressive workbench presentation for the installed Studio. */
(function () {
  'use strict';
  const BL = window.BL, ui = BL.ui, h = BL.h;
  ui.desktopWorkbench = function (W, K) {
    if (document.documentElement.dataset.desktop !== 'studio') return;
    const root = W.root, row = W.head.querySelector('.wb-title-row');
    root.classList.add('desktop-workbench');
    const controls = ui.button({ id: K.id + '-studio-controls', label: 'Controls', icon: 'controls', kind: 'quiet', onClick: ev => showControls(!root.classList.contains('desktop-controls-open'), true, ev?.detail === 0) });
    controls.setAttribute('aria-controls', W.railEl.id);
    controls.setAttribute('aria-expanded', 'false');
    controls.classList.add('desktop-controls-button');
    function showControls(on, focus, keyboard) {
      if (ui.controlsSheet && ui.controlsSheet.isOpen()) ui.controlsSheet.close({ focus: false });
      root.classList.toggle('desktop-controls-open', on);
      controls.setAttribute('aria-expanded', String(on));
      if (on) W.setRail(true);
      if (on && keyboard) {
        const field = W.rail.querySelector('input:not([type="hidden"]):enabled,select:enabled,button:enabled');
        const aim = field?.getClientRects().length ? field : W.railEl.querySelector('.desktop-controls-close');
        aim?.focus({ preventScroll: true });
      } else if (focus) controls.focus({ preventScroll: true });
      ui.stageBudget();
    }
    // Keep the actual topic actions, including every lab's own state updates.
    // The compact selector sits next to the title even when the notes are shut.
    const choose = h('select', { 'aria-label': 'Topic', id: K.id + '-studio-topic', class: 'desktop-topic-list' });
    const topic = h('label', { class: 'desktop-topic', hidden: true }, h('span',{text:'Topic'}), choose);
    const topics = () => Array.from(K.topics.querySelectorAll('.ui-tabs button[data-v]')).filter(b => !b.hidden);
    choose.addEventListener('change', () => topics().find(b => b.id === choose.value)?.click());
    row.querySelector('.wb-title').after(topic);
    function refreshTopic() {
      const items = topics();
      topic.hidden = K.topics.hidden || items.length < 2;
      if (topic.hidden) return;
      const active = items.find(b => b.matches('[aria-selected="true"], [aria-pressed="true"]'));
      choose.replaceChildren(...items.map(b => h('option', { value:b.id, text:b.textContent.trim(), disabled:b.disabled })));
      if (active) choose.value = active.id;
    }
    row.appendChild(controls);
    const disclosure = (name, cls, id) => {
      const d = h('details', { class: cls, id: id }, h('summary', { text: name }));
      d.addEventListener('toggle', () => ui.stageBudget());
      return d;
    };
    // All educational text and actions remain in the page, behind one disclosure.
    const info = disclosure('Information', 'desktop-information', K.id + '-studio-information');
    const infoBody = h('div', { class: 'desktop-information-body' });
    const purpose = W.head.querySelector('.wb-purpose-row');
    const actions = W.head.querySelector('.wb-head-actions');
    for (const node of [purpose, K.learn, actions, K.topics]) if (node) infoBody.appendChild(node);
    info.appendChild(infoBody);
    W.head.appendChild(info);
    const analysis = disclosure('Analysis & tables', 'desktop-analysis', K.id + '-studio-analysis');
    K.body.insertBefore(analysis, K.read);
    analysis.appendChild(K.read);
    analysis.appendChild(K.wide);
    const model = disclosure('Model & limits', 'desktop-model', K.id + '-studio-model');
    root.insertBefore(model, W.aboutEl);
    model.appendChild(W.aboutEl);
    const reveal = region => {
      if (root.classList.contains('lab-focused')) {
        const exit = document.getElementById(K.id + '-expand');
        if (exit) exit.click();
      }
      region.open = true;
      requestAnimationFrame(() => {
        region.querySelector('summary').focus({ preventScroll: true });
        region.scrollIntoView({ block: 'start', behavior: 'auto' });
      });
    };
    const analysisTool = ui.button({ id: K.id + '-studio-analysis-open', label: 'Analysis & tables', kind: 'quiet', onClick: () => reveal(analysis) });
    const results = ui.button({ id: K.id + '-studio-results', label: 'Results', icon: 'chart', kind: 'quiet', onClick: () => reveal(analysis) });
    results.classList.add('desktop-results');
    results.setAttribute('aria-controls', analysis.id);
    row.appendChild(results);
    const modelTool = ui.button({ id: K.id + '-studio-model-open', label: 'Model & limits', kind: 'quiet', onClick: () => reveal(model) });
    const end = W.toolbar.querySelector('.wb-toolbar-end');
    if (end) { end.appendChild(analysisTool); end.appendChild(modelTool); }
    // Jump buttons still point to the original regions. Open their containing
    // disclosure before the existing listener focuses and scrolls to that region.
    root.addEventListener('click', e => {
      const jump = e.target.closest && e.target.closest('.lab-jump');
      if (!jump) return;
      if (/results/i.test(jump.textContent)) analysis.open = true;
      if (/model/i.test(jump.textContent)) model.open = true;
    }, true);
    W.railEl.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !e.defaultPrevented && !root.classList.contains('lab-focused') && !W.railEl.classList.contains('is-sheet') && !ui.layers.top()) {
        showControls(false, true); e.preventDefault(); e.stopPropagation();
      }
    });
    const close = ui.button({ id: K.id + '-studio-controls-close', label: 'Close controls', icon: 'close', kind: 'quiet', onClick: () => showControls(false, true) });
    close.classList.add('desktop-controls-close');
    W.railEl.querySelector('.wb-rail-head').appendChild(close);
    // A lab may deliberately have no dock or analysis, or fill them asynchronously.
    const sync = () => {
      controls.hidden = W.railEl.hidden || W.railEl.style.display === 'none' || !W.rail.children.length;
      analysis.hidden = !W.panels.children.length && (K.wide.hidden || !K.wide.children.length);
      analysisTool.hidden = analysis.hidden;
      results.hidden = analysis.hidden;
    };
    requestAnimationFrame(sync);
    if (typeof MutationObserver === 'function') {
      const observer = new MutationObserver(sync);
      observer.observe(W.rail, { childList: true });
      observer.observe(W.panels, { childList: true });
      observer.observe(K.wide, { childList: true, attributes: true, attributeFilter: ['hidden'] });
      observer.observe(W.railEl, { attributes: true, attributeFilter: ['hidden', 'style'] });
      const topicObserver = new MutationObserver(refreshTopic);
      topicObserver.observe(K.topics, { childList:true, subtree:true, attributes:true,
        attributeFilter:['hidden','disabled','aria-selected','aria-pressed'] });
      refreshTopic();
      ui.onLeave(() => { observer.disconnect(); topicObserver.disconnect(); });
    }
  };
})();
