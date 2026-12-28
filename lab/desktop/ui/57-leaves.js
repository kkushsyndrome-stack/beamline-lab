(function () {
  'use strict';
  const BL = window.BL;
  let viewId = 0;
  // An explanatory projection, in the room's collimator coordinates. Nothing
  // here writes to the room, its aperture, the dose engine or saved progress.
  BL.desktop.mountLeaves = function (container) {
    const root = document.createElement('figure'); root.className = 'ds-leaves';
    const stage = document.createElement('div'); stage.className = 'ds-leaves-stage';
    const canvas = document.createElement('canvas'); canvas.setAttribute('aria-label', 'Close-up of two opposing banks of collimator leaves. Drag to change the viewing angle.');
    canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home');
    const badge = document.createElement('span'); badge.className = 'ds-leaves-badge';
    const fallback = document.createElement('div'); fallback.className = 'ds-leaves-fallback'; fallback.hidden = true;
    const svgNS = 'http://www.w3.org/2000/svg';
    function svgNode(tag, attrs, parent) { const el = document.createElementNS(svgNS, tag); for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value); parent?.append(el); return el; }
    const vector = svgNode('svg', { viewBox: '-32 -24 64 48', role: 'img', 'aria-label': 'Top-down MLC: 40 opposing leaf pairs; luminous opening clipped by jaws. Coordinates in cm at isocentre.' }, fallback);
    const defs = svgNode('defs', {}, vector);
    const glowId = 'leaf-access-light-' + (++viewId);
    const glow = svgNode('linearGradient', { id: glowId, x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    svgNode('stop', { offset: '0', 'stop-color': '#f8da9a' }, glow); svgNode('stop', { offset: '1', 'stop-color': '#c18b42' }, glow);
    const vectorRows = [], lights = svgNode('g', { class: 'ds-leaves-light' }, vector), metal = svgNode('g', { class: 'ds-leaves-metal' }, vector);
    const jawOutline = svgNode('rect', { class: 'ds-leaves-jaws', fill: 'none' }, vector);
    svgNode('path', { d: 'M-1 0H1M0 -1V1', class: 'ds-leaves-origin' }, vector);
    for (const [x, y, text] of [[-26, -21.5, 'BANK A'], [26, -21.5, 'BANK B'], [0, 22.7, 'x → · cm at isocentre'], [0, -21.5, '+y ↑']]) { const t = svgNode('text', { x, y, 'text-anchor': 'middle', class: 'ds-leaves-axis' }, vector); t.textContent = text; }
    const fallbackText = document.createElement('p'); fallbackText.className = 'ds-leaves-summary'; fallback.append(fallbackText);
    stage.append(canvas, badge, fallback);
    const controls = document.createElement('div'); controls.className = 'ds-leaves-controls';
    const playButton = document.createElement('button'); playButton.type = 'button'; playButton.textContent = 'Animate leaves';
    const label = document.createElement('label'); label.textContent = 'Opening';
    const scrub = document.createElement('input'); scrub.type = 'range'; scrub.min = '0'; scrub.max = '100'; scrub.step = '1'; scrub.value = '100'; scrub.setAttribute('aria-label', 'Illustrative leaf opening, percent');
    label.append(scrub);
    const output = document.createElement('output'); output.textContent = '100%';
    controls.append(playButton, label, output);
    const caption = document.createElement('figcaption');
    root.append(stage, controls, caption); container.append(root);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let B, engine, scene, camera, resizeObserver, disposed = false, ready = false, failed = false, failureReason = '', playing = false, frame = 0, phase = 1, time = 0, last = 0, source = '', aperture = null, roomCopy = null;
    let leafW = 1, leafN = 40, leafMeshes = [], openings = [], currentTips = [], frames = 0, painted = false, drag = null, yaw = -.4, tilt = .54;
    function text(el, value) { if (el.textContent !== value) el.textContent = value; }
    function describe() {
      text(badge, (failed ? 'Top-down · ' : '') + (phase < .999 || playing ? 'Illustrative leaf motion' : source === 'current' ? 'Current room aperture' : 'Illustrative MLC aperture'));
      text(caption, (source === 'current' ? 'Your fitted field. ' : 'Your room uses jaws. These leaves fit the same target. ') +
        'Each row spans 1 cm at the isocentre. The light and metal thickness are illustrative.');
      const percent = Math.round(phase * 100);
      text(fallbackText, aperture ? 'Jaw extent: x ' + aperture.jaws.slice(0, 2).map(x => x.toFixed(2)).join(' to ') + ', y ' + aperture.jaws.slice(2).map(x => x.toFixed(2)).join(' to ') + ' cm.' : 'Open the treatment room to see its aperture.');
      const equivalent = 'Top-down MLC: ' + leafN + ' opposing leaf pairs. ' + percent + '% illustrative opening. Bright rows show the jaw-clipped opening. Centre cross marks (0, 0). ' + fallbackText.textContent;
      if (vector.getAttribute('aria-label') !== equivalent) vector.setAttribute('aria-label', equivalent);
      if (scrub.value !== String(percent)) scrub.value = String(percent); text(output, percent + '%');
      text(playButton, playing ? 'Pause' : reduced.matches ? 'Show open field' : 'Animate leaves');
      if (playButton.getAttribute('aria-pressed') !== String(playing)) playButton.setAttribute('aria-pressed', String(playing));
    }
    function vectorPose() {
      if (!aperture) return;
      while (vectorRows.length < leafN) vectorRows.push({ left: svgNode('rect', {}, metal), right: svgNode('rect', {}, metal), light: svgNode('rect', { fill: 'url(#' + glowId + ')' }, lights) });
      function rect(el, x, y, width, height) { for (const [key, value] of Object.entries({ x, y, width: Math.max(0, width), height: Math.max(0, height) })) el.setAttribute(key, value); }
      const j = aperture.jaws;
      rect(jawOutline, j[0], -j[3], j[1] - j[0], j[3] - j[2]);
      vectorRows.forEach((row, i) => {
        const left = currentTips[2 * i], right = currentTips[2 * i + 1], y0 = -leafN * leafW / 2 + i * leafW;
        rect(row.left, -30, -(y0 + leafW) + .025, left + 30, leafW - .05);
        rect(row.right, right, -(y0 + leafW) + .025, 30 - right, leafW - .05);
        const lo = Math.max(left, j[0]), hi = Math.min(right, j[1]), a = Math.max(y0, j[2]), b = Math.min(y0 + leafW, j[3]);
        rect(row.light, lo, -b, hi - lo, b - a);
      });
    }
    function draw() { if (ready && !disposed) { engine.beginFrame(); scene.render(); engine.endFrame(); frames++; } }
    function pose() {
      currentTips = [];
      if (aperture?.leaves) for (let i = 0; i < leafN; i++) {
        const left = aperture.leaves[2 * i] * phase, right = aperture.leaves[2 * i + 1] * phase;
        currentTips.push(left, right);
        if (leafMeshes[i]) {
          leafMeshes[i][0].position.x = left; leafMeshes[i][1].position.x = right;
          const j = aperture.jaws, y0 = -leafN * leafW / 2 + i * leafW;
          const lo = Math.max(left, j[0]), hi = Math.min(right, j[1]), a = Math.max(y0, j[2]), b = Math.min(y0 + leafW, j[3]);
          const light = openings[i]; light.setEnabled(hi > lo && b > a);
          light.scaling.x = Math.max(.00001, hi - lo); light.scaling.z = Math.max(.00001, b - a);
          light.position.x = (lo + hi) / 2; light.position.z = -(a + b) / 2;
        }
      }
      if (failed) vectorPose(); describe(); draw();
    }
    function pause() { playing = false; cancelAnimationFrame(frame); frame = 0; last = 0; describe(); }
    function tick(now) {
      if (disposed || !playing) return;
      time += last ? Math.min(.08, (now - last) / 1000) : 0; last = now;
      phase = (.5 + .5 * Math.cos(time * Math.PI / 3)); pose(); frame = requestAnimationFrame(tick);
    }
    function play() {
      if (disposed || !aperture || playing) return;
      if (reduced.matches) { phase = 1; pose(); return; }
      playing = true; time = Math.acos(Math.max(-1, Math.min(1, phase * 2 - 1))) * 3 / Math.PI; last = 0; describe(); frame = requestAnimationFrame(tick);
    }
    function refresh() {
      if (disposed) return;
      pause();
      const state = BL.machlab?.roomState(), room = BL.machlab?.room;
      if (!state || !room) { failed = true; fallback.hidden = false; canvas.hidden = true; controls.hidden = true; describe(); return; }
      roomCopy = { ...state.room }; source = state.ap.leaves ? 'current' : 'illustration';
      const ap = state.ap.leaves ? state.ap : room.aperture({ ...state.room, shape: 'target' });
      aperture = { jaws: Array.from(ap.jaws), leaves: Array.from(ap.leaves || []) };
      leafW = room.RM.leafW; leafN = room.RM.leafN; phase = 1; pose();
    }
    // A single brushed-metal finish shared by all 80 leaves. The long axis
    // runs from the rear of each leaf to the calibrated tip in both banks.
    function brushedMetal() {
      const t = new B.DynamicTexture('Leaf finish', { width: 1024, height: 64 }, scene, true);
      const c = t.getContext(), strip = c.createLinearGradient(0, 0, 1024, 0);
      for (const [u, color] of [[0,'#4d697b'],[.35,'#77909b'],[.52,'#c5d9de'],
        [.65,'#738c99'],[.91,'#92a5ac'],[.98,'#c8c1af'],[1,'#f6dbaa']]) strip.addColorStop(u,color);
      c.fillStyle = strip; c.fillRect(0,0,1024,64);
      for (let i=0;i<64;i++) {
        c.fillStyle = i%3?'#07151c':'#e6f5fa';
        c.globalAlpha = .035 + .052*Math.abs(Math.sin(i*73.7));
        c.fillRect(0,i,1024,1);
      }
      c.globalAlpha=1;
      const edges=c.createLinearGradient(0,0,0,64);
      for (const [p,color] of [[0,'#051722bb'],[.07,'#e4f5ff70'],[.17,'#e4f5ff09'],
        [.71,'#0b19200b'],[.93,'#07172555'],[1,'#051722bb']]) edges.addColorStop(p,color);
      c.fillStyle=edges;c.fillRect(0,0,1024,64);
      t.wrapU=t.wrapV=B.Texture.CLAMP_ADDRESSMODE;t.update(false);
      return t;
    }
    // The chamfers leave the tip at x = 0. The projection and reported
    // opening depend on the teaching coordinates, independent of lighting.
    function leafGeometry() {
      const mesh = new B.Mesh('bevelled-leaf', scene), p = [], indices = [];
      const ring = (y, inset) => [[-20 + inset, y, -leafW / 2 + .012 + inset], [-inset, y, -leafW / 2 + .012 + inset], [-inset, y, leafW / 2 - .012 - inset], [-20 + inset, y, leafW / 2 - .012 - inset]];
      const rings = [ring(-.28, .055), ring(-.225, 0), ring(.225, 0), ring(.28, .055)];
      const face = points => { const n = p.length / 3; points.forEach(q => p.push(...q)); for (let i = 1; i < points.length - 1; i++) indices.push(n, n + i, n + i + 1); };
      face(rings[0].slice().reverse()); face(rings[3]);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) face([rings[r][i], rings[r][(i + 1) % 4], rings[r + 1][(i + 1) % 4], rings[r + 1][i]]);
      const normals = []; B.VertexData.ComputeNormals(p, indices, normals);
      const uv = [];
      for (let i = 0; i < p.length; i += 3) uv.push(1+p[i]/20,.5+p[i+2]/leafW);
      const data = new B.VertexData(); data.positions = p; data.indices = indices; data.normals = normals; data.uvs = uv;
      data.applyToMesh(mesh); return mesh;
    }
    function size() {
      if (!ready || disposed) return;
      engine.resize(); const aspect = Math.max(.5, canvas.clientWidth / Math.max(1, canvas.clientHeight));
      const half = Math.max(7.5, aperture ? Math.max(...aperture.jaws.map(Math.abs)) + 2 : 8);
      const h = Math.max(half, half * 1.65 / aspect);
      camera.orthoLeft = -h * aspect; camera.orthoRight = h * aspect; camera.orthoTop = h; camera.orthoBottom = -h; draw();
    }
    function lost(e) {
      e.preventDefault(); pause(); ready = false; failed = true; failureReason = 'Graphics context lost';
      scene?.dispose(); engine?.dispose(); leafMeshes = []; openings = [];
      fallback.hidden = false; canvas.hidden = true; controls.hidden = false; vectorPose(); describe();
    }
    function motionChanged() { if (reduced.matches) pause(); describe(); }
    function visibilityChanged() { if (document.hidden) pause(); else draw(); }
    function view() {
      if (!camera || disposed || failed) return;
      camera.position = new B.Vector3(Math.sin(yaw) * 34 * Math.sin(tilt), 34 * Math.cos(tilt), -Math.cos(yaw) * 34 * Math.sin(tilt));
      camera.setTarget(B.Vector3.Zero()); draw();
    }
    function pointerDown(e) { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }
    function pointerUp() { drag = null; }
    function pointerMove(e) {
      if (!drag) return;
      yaw = Math.max(-.65, Math.min(.65, yaw + (e.clientX - drag[0]) * .003));
      tilt = Math.max(.15, Math.min(.85, tilt + (e.clientY - drag[1]) * .003));
      drag = [e.clientX, e.clientY]; view();
    }
    function viewKey(e) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'Home') { yaw = -.4; tilt = .54; }
      if (e.key === 'ArrowLeft') yaw = Math.max(-.65, yaw - .06);
      if (e.key === 'ArrowRight') yaw = Math.min(.65, yaw + .06);
      if (e.key === 'ArrowUp') tilt = Math.max(.15, tilt - .06);
      if (e.key === 'ArrowDown') tilt = Math.min(.85, tilt + .06);
      view();
    }
    function playClick() { playing ? pause() : play(); }
    function scrubInput() { const value = Number(scrub.value) / 100; pause(); phase = value; pose(); }
    playButton.addEventListener('click', playClick); scrub.addEventListener('input', scrubInput);
    reduced.addEventListener('change', motionChanged); document.addEventListener('visibilitychange', visibilityChanged);
    refresh();
    try {
      B = window.BLStudioEngine;
      if (!B || !aperture || !B.Engine.isSupported()) throw Error('3D unavailable');
      const context = canvas.getContext('webgl2', { antialias: true, stencil: true, preserveDrawingBuffer: true });
      if (!context) throw Error('3D unavailable');
      engine = new B.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true }, false);
      scene = new B.Scene(engine); scene.clearColor = new B.Color4(.025, .035, .049, 1);
      camera = new B.FreeCamera('leaf-camera', new B.Vector3(7, 28, -17), scene);
      camera.mode = B.FreeCamera.ORTHOGRAPHIC_CAMERA; view();
      canvas.addEventListener('pointerdown', pointerDown); canvas.addEventListener('pointerup', pointerUp); canvas.addEventListener('pointercancel', pointerUp);
      canvas.addEventListener('pointermove', pointerMove); canvas.addEventListener('keydown', viewKey);
      const fill = new B.HemisphericLight('soft-fill', new B.Vector3(0, 1, 0), scene); fill.intensity = .4; fill.groundColor = new B.Color3(.08, .1, .14);
      const key = new B.DirectionalLight('cool-strip', new B.Vector3(.35, -1, .7), scene); key.intensity = .9; key.diffuse = new B.Color3(.83, .9, 1);
      const rim = new B.DirectionalLight('warm-rim', new B.Vector3(-.7, -.4, -.6), scene); rim.intensity = .35; rim.diffuse = new B.Color3(1, .76, .43);
      const apertureLight = new B.PointLight('aperture-reflection', new B.Vector3(0, 2, 0), scene); apertureLight.intensity = 1.8; apertureLight.diffuse = new B.Color3(1, .66, .3); apertureLight.range = 9;
      const steel = new B.StandardMaterial('brushed-steel', scene); steel.diffuseTexture=brushedMetal();steel.diffuseColor = new B.Color3(.61, .71, .78); steel.specularColor = new B.Color3(.55, .63, .72); steel.specularPower = 65; steel.backFaceCulling = false;
      const warm = new B.StandardMaterial('warm-opening', scene); warm.diffuseColor = new B.Color3(.35, .32, .19); warm.emissiveColor = new B.Color3(.53, .32, .12); warm.specularColor = B.Color3.Black();
      const bedMat = new B.StandardMaterial('dark-bed', scene); bedMat.diffuseColor = new B.Color3(.025, .04, .057); bedMat.specularColor = new B.Color3(.1, .14, .2);
      const bed = B.MeshBuilder.CreateBox('aperture-bed', { width: 55, depth: leafN * leafW + 2, height: .12 }, scene); bed.position.y = -.52; bed.material = bedMat;
      const master = leafGeometry(); master.material = steel; master.setEnabled(false);
      for (let i = 0; i < leafN; i++) {
        const z = -(-leafN * leafW / 2 + (i + .5) * leafW), pair = [];
        for (let bank = 0; bank < 2; bank++) {
          const leaf = master.clone('bank-' + bank + '-leaf-' + i); leaf.setEnabled(true); leaf.position.z = z; leaf.rotation.y = bank ? Math.PI : 0; pair.push(leaf);
        }
        leafMeshes.push(pair);
        const light = B.MeshBuilder.CreateBox('open-row-' + i, { width: 1, depth: 1, height: .012 }, scene); light.position.y = -.31; light.material = warm; openings.push(light);
      }
      ready = true; failed = false; pose(); size();
      scene.executeWhenReady(() => requestAnimationFrame(() => { if (!disposed && ready) { draw(); painted = true; requestAnimationFrame(draw); } }));
      resizeObserver = new ResizeObserver(size); resizeObserver.observe(stage);
      canvas.addEventListener('webglcontextlost', lost);
    } catch (error) {
      failureReason = String(error?.message || error);
      ready = false; failed = true; scene?.dispose(); engine?.dispose(); engine = null; scene = null;
      canvas.hidden = true; fallback.hidden = false; controls.hidden = !aperture; vectorPose(); describe();
    }
    return {
      refresh() { refresh(); size(); }, play, pause,
      snapshot() {
        const meshTips = leafMeshes.flatMap(pair => pair.map((mesh, bank) => {
          mesh.computeWorldMatrix(true); const b = mesh.getBoundingInfo().boundingBox;
          return bank ? b.minimumWorld.x : b.maximumWorld.x;
        }));
        return { ready: ready && painted, fallback: failed, failureReason, disposed, playing, phase, source, frames, units: 'cm at isocentre', leafWidth: leafW, leafCount: leafN, room: roomCopy && { ...roomCopy }, jaws: aperture?.jaws.slice() || [], leaves: aperture?.leaves.slice() || [], tips: currentTips.slice(), meshTips, vectorRows: vectorRows.map(row => Object.fromEntries(Object.entries(row).map(([key, el]) => [key, ['x', 'y', 'width', 'height'].map(attr => Number(el.getAttribute(attr)))]))) };
      },
      dispose() {
        if (disposed) return; pause(); disposed = true; ready = false;
        resizeObserver?.disconnect(); reduced.removeEventListener('change', motionChanged); document.removeEventListener('visibilitychange', visibilityChanged);
        playButton.removeEventListener('click', playClick); scrub.removeEventListener('input', scrubInput); canvas.removeEventListener('webglcontextlost', lost);
        canvas.removeEventListener('pointerdown', pointerDown); canvas.removeEventListener('pointerup', pointerUp); canvas.removeEventListener('pointercancel', pointerUp); canvas.removeEventListener('pointermove', pointerMove); canvas.removeEventListener('keydown', viewKey);
        camera?.detachControl(); scene?.dispose(); engine?.dispose(); leafMeshes = []; openings = []; root.remove();
      }
    };
  };
})();
