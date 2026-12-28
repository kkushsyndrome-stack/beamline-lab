/* Presentation only: retain the existing nodes, handlers and saved state. */
(function () {
  'use strict';
  if (document.documentElement.dataset.desktop !== 'studio') return;
  const BL = window.BL;
  function disclose(node, label, id) {
    if (!node || node.closest('.study-disclosure')) return;
    const details = document.createElement('details');
    details.className = 'study-disclosure';
    details.id = id;
    const summary = document.createElement('summary');
    summary.textContent = label;
    node.before(details);
    details.append(summary, node);
  }
  function enhance() {
    const hub = document.getElementById('questions-page');
    if (!hub) return;
    if (!hub.querySelector('.study-jumps')) {
      const body = hub.querySelector('.pg-body');
      if (body) {
        const nav = document.createElement('nav');
        nav.className = 'study-jumps';
        nav.setAttribute('aria-label', 'Practice sections');
        for (const [id, label] of [['quiz-ways', 'Practice modes'], ['quiz-by-topic', 'By topic'], ['quiz-search-panel', 'Search questions'], ['quiz-review', 'Review and record'], ['quiz-papers', 'Examinations']]) {
          const target = document.getElementById(id);
          if (!target) continue;
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'btn quiet';
          button.textContent = label;
          button.setAttribute('aria-controls', id);
          button.addEventListener('click', () => {
            const heading = target.querySelector('h2') || target;
            if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'start', behavior: 'instant' });
          });
          nav.appendChild(button);
        }
        body.prepend(nav);
      }
    }
    disclose(hub.querySelector('#quiz-review > .quiz-text'), 'How review scheduling works', 'study-review-help');
    disclose(hub.querySelector('#quiz-limits'), 'About these practice questions and papers', 'study-practice-limits');
  }
  const start = BL.start;
  BL.start = function () {
    const value = start.apply(this, arguments);
    const view = document.getElementById('view');
    if (view) {
      let queued = false;
      const observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        queueMicrotask(() => { queued = false; enhance(); });
      });
      observer.observe(view, { childList: true, subtree: true });
    }
    enhance();
    return value;
  };
})();
