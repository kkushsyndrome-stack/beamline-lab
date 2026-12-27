/* Search for "Studio" from anywhere. A shortcut reuses the open set-up when
 * possible. Let the lab finish mounting its normal controls before focusing it. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio || !BL.ui?.palette) return;
  const scenes = [
    { id: 'room', title: 'Treatment room', route: 'machines-room', stage: 'machines-room-view', button: 'machines-room-studio' },
    { id: 'scanner', title: 'CT scanner', route: 'ct-thorax', stage: 'ct-room-stage', button: 'ct-room-studio' },
    { id: 'tracks', title: 'Particle tracks in water', route: 'particles-tracks', stage: 'pt-tr-stage', button: 'pt-tr-studio' },
    { id: 'detector', title: 'Detector sampling', route: 'tank', stage: 'tank-sensitive-volume' }
  ];
  let serial = 0;
  function visit(scene, initial) {
    const token = ++serial;
    const mounted = !!BL.$(scene.stage);
    const seq = BL.navSeq + (mounted ? 0 : 1);
    if (!mounted && !initial) BL.go(scene.route);
    let attempts = 0;
    function reveal() {
      if (token !== serial || BL.navSeq > seq) return;
      let stage = BL.$(scene.stage);
      if (BL.navSeq < seq || !stage || (scene.id === 'scanner' && !BL.ct?.state()?.room3d)) {
        if (++attempts < 120) requestAnimationFrame(reveal);
        return;
      }
      if (scene.id === 'detector') {
        BL.$('tank-g-detector').open = true;
        stage.focus();
        stage.click();
        return;
      }
      if (scene.id === 'scanner' && !BL.ct.showRoom()) {
        // Without WebGL the two 3D panes only contain availability notes.
        stage = BL.$('ct-image');
        BL.toast('The 3D scanner needs WebGL 2. Showing the CT image instead.');
      }
      const button = BL.$(scene.button), wrap = stage.querySelector('[data-studio]');
      if (button && wrap?.dataset.studio === 'off') button.click();
      stage.scrollIntoView({ block: 'nearest' });
      const canvas = stage.querySelector('canvas');
      if (canvas) canvas.focus({ preventScroll: true });
    }
    requestAnimationFrame(reveal);
  }
  for (const scene of scenes) {
    BL.ui.palette.addAction({ id: 'studio-' + scene.id, label: 'Studio · ' + scene.title, icon: 'layers',
      words: '3D lighting', run: () => visit(scene, false) });
  }
  // A local shortcut can select one of the same four views on first load.
  // Never change the current route or replay a request on later navigation.
  if (BL.gl && BL.gl.urlFlag(window.location?.search, 'studio')) {
    const start = scenes.find(s => window.location.hash === '#' + s.route);
    if (start) window.addEventListener('load', () => visit(start, true), { once: true });
  }
})();
