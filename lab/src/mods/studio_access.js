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
  const desktop = document.documentElement?.dataset?.desktop === 'studio';
  if (desktop) scenes.push(
    { id: 'volume', title: 'CT volume', route: 'ct-thorax', stage: 'ct-3d-stage', button: 'ct-volume-studio' },
    { id: 'dose', title: 'Treatment plan', route: 'tps-opposed', stage: 'tps-3d-stage', button: 'tps-3d-studio' },
    { id: 'spins', title: 'MR spins', route: 'mrphys-spins', stage: 'mrphys-spins-3d', button: 'mrphys-spins-studio' },
    { id: 'geometry', title: 'Machine geometry', route: 'geom-linachead', stage: 'geom-stagebox', button: 'geom-studio' }
  );
  let serial = 0;
  function visit(scene, initial) {
    const token = ++serial;
    const mounted = !!BL.$(scene.stage) || (scene.id === 'dose' && !!BL.$('tpsw-pane-switch-1'));
    const seq = BL.navSeq + (mounted ? 0 : 1);
    if (!mounted && !initial) BL.go(scene.route);
    let attempts = 0, switched = false;
    function reveal() {
      if (token !== serial || BL.navSeq > seq) return;
      if (BL.navSeq === seq && scene.id === 'dose' && !switched) {
        const tab = BL.$('tpsw-pane-switch-1');
        if (tab) { switched = true; tab.click(); }
      }
      let stage = BL.$(scene.stage);
      if (BL.navSeq < seq || !stage || (scene.id === 'scanner' && !BL.ct?.state()?.room3d)
          || (scene.id === 'volume' && !BL.ct?.state()?.vol3d)) {
        if (++attempts < 120) requestAnimationFrame(reveal);
        else if (desktop && BL.navSeq === seq) BL.toast('The 3D view is unavailable. The lab is still open.');
        return;
      }
      if (scene.id === 'detector') {
        BL.$('tank-g-detector').open = true;
        stage.focus();
        stage.click();
        return;
      }
      if ((scene.id === 'scanner' && !BL.ct.showRoom()) || (scene.id === 'volume' && !BL.ct.showVolume())) {
        // Without WebGL the two 3D panes only contain availability notes.
        stage = BL.$('ct-image');
        BL.toast('The 3D view needs WebGL 2. Showing the CT image instead.');
      }
      if (!stage) return;
      const button = BL.$(scene.button), wrap = stage.matches?.('[data-studio]') ? stage : stage.querySelector('[data-studio]');
      if (button && wrap?.dataset.studio === 'off') button.click();
      stage.scrollIntoView({ block: 'nearest' });
      const canvas = stage.querySelector('canvas');
      if (canvas) canvas.focus({ preventScroll: true });
    }
    requestAnimationFrame(reveal);
  }
  if (desktop) {
    BL.studio.scenes = scenes.map(s => Object.freeze({ ...s }));
    BL.studio.visit = id => {
      const s = scenes.find(x => x.id === id);
      if (s) visit(s, false);
      return !!s;
    };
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
