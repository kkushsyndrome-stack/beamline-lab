/* Sensitive-volume geometry from the water tank's live numerical kernel. No measurement or housing geometry. */
(function () {
  'use strict';
  const BL = window.BL,
    NS = 'http://www.w3.org/2000/svg';
  let active = null;
  const axisNames = ['Crossline X', 'Inline Y', 'Depth Z'];
  const orientation = { perp: 'Axis along inline', perpx: 'Axis along crossline', end: 'Axis along depth (end-on)' };
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function svg(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function num(n) {
    return Number(n.toPrecision(6)).toString();
  }
  // Copies protect the cached kernel and configuration from view interaction.
  function model(cfg) {
    const e = BL.tank.effective(cfg),
      d = e.det,
      k = BL.tank.kernel(d.id, e.orient);
    return {
      id: d.id,
      name: d.name,
      radius: d.r,
      length: d.L,
      nominal: d.vol,
      orient: e.orient,
      delta: e.delta,
      beam: e.b.name || e.b.id,
      kind: d.kind,
      points: k.dx.map((x, i) => [x, k.dy[i], k.dz[i]]),
      stem: k.sx.map((x, i) => [x, k.sy[i], k.sz[i]]),
      axis: e.orient === 'perp' ? 1 : e.orient === 'perpx' ? 0 : 2
    };
  }
  function map(m, a, b, c) {
    return m.axis === 1 ? [a, c, b] : m.axis === 0 ? [c, a, b] : [a, b, c];
  }
  function ring(m, c) {
    return Array.from({ length: 97 }, (_, i) => map(m, m.radius * Math.cos((i * Math.PI) / 48), m.radius * Math.sin((i * Math.PI) / 48), c));
  }
  function projection(m, a, b, title) {
    const fig = el('figure', 'tank-studio-projection'),
      s = svg('svg', {
        viewBox: '0 0 300 194',
        role: 'img',
        'aria-label': title + ': all ' + m.points.length + ' equal-weight nodes. Overlapping nodes share a position.'
      });
    const extent = [0, 1, 2].map(i => (i === m.axis ? m.length / 2 : m.radius)),
      scale = Math.min(125 / Math.max(extent[a], 0.001), 68 / Math.max(extent[b], 0.001));
    const xy = p => [150 + p[a] * scale, 91 + p[b] * scale];
    const path = ps => ps.map((p, i) => (i ? 'L' : 'M') + xy(p).join(',')).join(' ');
    s.appendChild(svg('path', { d: 'M20 91H280 M150 14V168', class: 'tank-studio-grid' }));
    const ex = extent[a] * scale,
      ey = extent[b] * scale;
    if (m.axis !== a && m.axis !== b) s.appendChild(svg('ellipse', { cx: 150, cy: 91, rx: ex, ry: ey, class: 'tank-studio-envelope' }));
    else
      s.appendChild(
        svg('rect', { x: 150 - ex, y: 91 - ey, width: Math.max(0, 2 * ex), height: Math.max(0, 2 * ey), class: 'tank-studio-envelope' })
      );
    if (!m.length && (m.axis === a || m.axis === b))
      s.appendChild(
        svg('path', {
          d: path([map(m, -m.radius, 0, 0), map(m, m.radius, 0, 0), map(m, 0, -m.radius, 0), map(m, 0, m.radius, 0)]),
          class: 'tank-studio-outline'
        })
      );
    m.points.forEach((p, i) => {
      const q = xy(p);
      s.appendChild(svg('circle', { cx: q[0], cy: q[1], r: 2.5, class: 'tank-studio-node', 'data-node-index': i }));
    });
    const t = svg('text', { x: 16, y: 185, class: 'tank-studio-svglabel' });
    t.textContent = axisNames[a] + ' →   /   ' + axisNames[b] + ' ↓';
    s.appendChild(t);
    const cap = el('figcaption', '', title);
    fig.append(s, cap);
    return fig;
  }
  function fallback(a, x, y, title) {
    a.waiting.replaceChildren(projection(a.model, x, y, title));
  }
  function selectPreset(a, index) {
    a.preset = index;
    a.presets.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  }
  function reset(a) {
    a.yaw = -0.65;
    a.pitch = 0.35;
    a.zoom = 1;
    selectPreset(a, 0);
    fallback(a, 1, 2, 'Inline / depth projection');
    render(a);
  }
  // Both loading the renderer and compiling its scene have bounded, cancellable waits.
  function waitReady(a, promise) {
    return new Promise((resolve, reject) => {
      const finish = (error, value) => {
        clearTimeout(timer);
        if (a.cancelWait === cancel) a.cancelWait = null;
        if (error) reject(error);
        else resolve(value);
      };
      const cancel = () => finish(new Error('Geometry view closed'));
      const timer = setTimeout(() => finish(new Error('3D preparation timed out')), 8000);
      a.cancelWait = cancel;
      Promise.resolve(promise).then(
        value => finish(null, value),
        error => finish(error)
      );
    });
  }
  function releaseGPU(a) {
    if (a.cancelWait) a.cancelWait();
    if (a.frame) cancelAnimationFrame(a.frame);
    a.frame = 0;
    if (a.resize) a.resize.disconnect();
    if (a.onLost) a.canvas.removeEventListener('webglcontextlost', a.onLost);
    const scene = a.scene,
      engine = a.engine,
      gl = a.gl;
    a.scene = null;
    a.engine = null;
    a.gl = null;
    a.meshes = [];
    try {
      if (scene) scene.dispose();
    } finally {
      try {
        if (engine) engine.dispose();
      } finally {
        // Disposing objects alone does not guarantee immediate release of the context.
        try {
          if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch (error) {
          /* already released */
        }
      }
    }
  }
  function close() {
    if (!active) return;
    const a = active;
    active = null;
    a.dead = true;
    releaseGPU(a);
    window.removeEventListener('hashchange', a.route);
    if (a.dialog.open) a.dialog.close();
    a.dialog.remove();
    if (a.trigger && a.trigger.isConnected) a.trigger.focus();
  }
  function open(cfg) {
    close();
    const m = model(cfg || BL.tank.state.cfg),
      dialog = el('dialog', 'tank-studio casework');
    const a = (active = {
      model: m,
      dialog,
      trigger: document.activeElement,
      dead: false,
      frame: 0,
      yaw: -0.65,
      pitch: 0.35,
      zoom: 1,
      surface: true,
      nodes: true,
      meshes: []
    });
    dialog.id = 'tank-studio';
    dialog.setAttribute('aria-labelledby', 'tank-studio-title');
    dialog.setAttribute('aria-describedby', 'tank-studio-description');
    const header = el('header', 'tank-studio-header'),
      intro = el('div');
    intro.append(el('p', 'tank-studio-eyebrow', 'Water tank · Geometry studio'), el('h2', '', 'Where the detector samples'));
    intro.lastChild.id = 'tank-studio-title';
    const dismiss = el('button', 'btn small', 'Close');
    dismiss.type = 'button';
    dismiss.id = 'tank-studio-close';
    dismiss.addEventListener('click', close);
    header.append(intro, dismiss);
    const desc = el('p', 'tank-studio-description', m.name + ' · ' + orientation[m.orient] + '.');
    desc.id = 'tank-studio-description';
    const layout = el('div', 'tank-studio-layout'),
      figure = el('section', 'tank-studio-figure'),
      stage = el('div', 'tank-studio-stage');
    const canvas = el('canvas');
    canvas.id = 'tank-studio-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Sensitive volume in 3D. Drag or use arrow keys to rotate. Plus and minus zoom. Zero resets.');
    canvas.hidden = true;
    a.canvas = canvas;
    const waiting = el('div', 'tank-studio-waiting');
    a.waiting = waiting;
    fallback(a, 1, 2, 'Inline / depth projection');
    const status = el('p', 'tank-studio-status', 'Opening the offline 3D view…');
    status.setAttribute('role', 'status');
    a.status = status;
    const badge = el('div', 'tank-studio-badge', m.points.length + ' equal-weight samples');
    stage.append(canvas, waiting, badge, status);
    const controls = el('div', 'tank-studio-controls');
    a.presets = [];
    for (const [label, yaw, pitch] of [
      ['Oblique', -0.65, 0.35],
      ['Crossline / depth', -Math.PI / 2, 0],
      ['Crossline / inline', 0, Math.PI / 2 - 0.001]
    ]) {
      const b = el('button', 'btn small', label);
      b.type = 'button';
      a.presets.push(b);
      b.addEventListener('click', () => {
        selectPreset(a, a.presets.indexOf(b));
        a.yaw = yaw;
        a.pitch = pitch;
        if (label === 'Crossline / depth') fallback(a, 0, 2, label);
        else if (label === 'Crossline / inline') fallback(a, 0, 1, label);
        else fallback(a, 1, 2, 'Inline / depth projection');
        render(a);
      });
      controls.appendChild(b);
    }
    const resetButton = el('button', 'btn small', 'Reset view');
    resetButton.type = 'button';
    resetButton.id = 'tank-studio-reset';
    resetButton.addEventListener('click', () => reset(a));
    controls.appendChild(resetButton);
    selectPreset(a, 0);
    a.presets[0].textContent = 'Inline / depth';
    const flags = el('div', 'tank-studio-flags');
    for (const [key, label] of [
      ['surface', 'Envelope'],
      ['nodes', 'Sample points']
    ]) {
      const l = el('label'),
        input = el('input');
      input.type = 'checkbox';
      input.checked = true;
      input.id = 'tank-studio-' + key;
      input.addEventListener('change', () => {
        a[key] = input.checked;
        render(a);
      });
      l.append(input, document.createTextNode(label));
      flags.appendChild(l);
    }
    a.help = el(
      'p',
      'tank-studio-help',
      'Drag or use arrow keys to rotate · + / − to zoom · 0 to reset. Points are enlarged for visibility. Colour carries no dose information.'
    );
    figure.append(stage, controls, flags, a.help);
    const aside = el('aside', 'tank-studio-details');
    aside.append(el('h3', '', 'The model, at its own scale'));
    const dl = el('dl');
    const entries = [
      ['Diameter', num(m.radius * 20) + ' mm'],
      ['Axial length in kernel', num(m.length * 10) + ' mm'],
      ['Nominal volume label', num(m.nominal) + ' cm³'],
      ['Sampling points', String(m.points.length)],
      ['Weight per point', '1 / ' + m.points.length]
    ];
    if (m.length > 0) entries.splice(3, 0, ['Ideal cylinder volume', num(Math.PI * m.radius * m.radius * m.length) + ' cm³']);
    for (const [key, value] of entries) {
      const row = el('div');
      row.append(el('dt', '', key), el('dd', '', value));
      dl.appendChild(row);
    }
    aside.appendChild(dl);
    aside.append(
      el('h3', '', m.length > 0 ? 'The sensitive region' : 'A disc in this calculation'),
      el(
        'p',
        '',
        m.length > 0
          ? 'The envelope follows the radius and length used by the tank calculation. Its ideal volume can differ from the rounded nominal label.'
          : 'This detector has zero axial length in the tank’s averaging kernel. The picture therefore shows a disc. No physical thickness has been inferred from its nominal volume.'
      )
    );
    aside.append(
      el(
        'p',
        '',
        'Typical generic detector geometry. The wall, electrode, stem and cable are omitted. This is a view of sampling positions, not measured dose.'
      )
    );
    layout.append(figure, aside);
    const projections = el('section', 'tank-studio-projections');
    projections.setAttribute('aria-label', 'Orthographic sampling projections');
    projections.append(
      projection(m, 0, 2, 'Crossline / depth'),
      projection(m, 1, 2, 'Inline / depth'),
      projection(m, 0, 1, 'Crossline / inline')
    );
    const foot = el(
      'p',
      'tank-studio-foot',
      'Each projection includes all ' +
        m.points.length +
        ' nodes, including overlapping positions. Axis distances share one scale within each drawing. Coordinates are relative to the sampling centre, before the effective-point offset (' +
        num(m.delta * 10) +
        ' mm upstream for this beam). The three separate extracameral stem samples are outside this sensitive-volume view.'
    );
    if (BL.desktop) {
      const details = el('details', 'ds-detector-notes');
      details.append(el('summary', '', 'Dimensions and sampling projections'), aside, projections, foot);
      dialog.append(header, desc, layout, details);
    } else dialog.append(header, desc, layout, projections, foot);
    document.body.appendChild(dialog);
    dialog.addEventListener('cancel', ev => {
      ev.preventDefault();
      close();
    });
    dialog.addEventListener('close', () => {
      if (active === a) close();
    });
    a.route = close;
    window.addEventListener('hashchange', a.route);
    dialog.showModal();
    dismiss.focus();
    start3D(a);
    return m;
  }
  function render(a) {
    a.dialog.classList.toggle('tank-studio-hide-nodes', !a.nodes);
    a.dialog.classList.toggle('tank-studio-hide-envelope', !a.surface);
    if (a.dead || a.failed || !a.scene) return;
    if (a.frame) return;
    a.frame = requestAnimationFrame(() => {
      a.frame = 0;
      if (a.dead || a.failed || !a.scene) return;
      try {
        const c = Math.cos(a.pitch),
          sn = Math.sin(a.pitch),
          cy = Math.cos(a.yaw),
          sy = Math.sin(a.yaw),
          tangent = Math.tan(a.camera.fov / 2),
          aspect = a.canvas.clientWidth / Math.max(1, a.canvas.clientHeight);
        // Fit the analytic boundary in the current camera basis, including perspective depth.
        // The normal view fills up to 68% of width or 70% of height, leaving room for labels.
        a.distance = Math.max(
          ...a.boundary.map(p => {
            const depth = p[0] * c * cy + p[1] * sn + p[2] * c * sy;
            const horizontal = -p[0] * sy + p[2] * cy,
              vertical = -p[0] * sn * cy + p[1] * c - p[2] * sn * sy;
            return depth + Math.max(Math.abs(horizontal) / (tangent * aspect * 0.68), Math.abs(vertical) / (tangent * 0.7));
          })
        );
        const r = a.distance / a.zoom;
        a.camera.position.copyFromFloats(r * c * Math.cos(a.yaw), r * Math.sin(a.pitch), r * c * Math.sin(a.yaw));
        a.camera.setTarget(a.origin);
        a.envelope.setEnabled(a.surface);
        a.meshes.forEach(n => n.setEnabled(a.nodes));
        a.lines.forEach(n => n.setEnabled(a.surface));
        a.engine.resize();
        a.scene.render();
      } catch (error) {
        unavailable(a);
      }
    });
  }
  async function start3D(a) {
    try {
      if (!BL.studio || !BL.studio.load) throw new Error('Offline renderer unavailable');
      const { gl, options } = BL.studio.context(a.canvas, true, true);
      a.gl = gl;
      const B = await waitReady(a, BL.studio.load());
      if (a.dead || a.failed) return;
      if (gl.isContextLost()) throw new Error('WebGL context lost while preparing the detector');
      const m = a.model,
        v = p => new B.Vector3(p[0], -p[2], p[1]),
        origin = new B.Vector3(0, 0, 0);
      const engine = (a.engine = new B.Engine(a.canvas, true, options, false)),
        scene = (a.scene = new B.Scene(engine));
      a.onLost = ev => {
        ev.preventDefault();
        if (!a.dead) unavailable(a);
      };
      a.canvas.addEventListener('webglcontextlost', a.onLost);
      scene.clearColor = new B.Color4(0.043, 0.063, 0.094, 1);
      const camera = (a.camera = new B.FreeCamera('tank-sensitive-camera', new B.Vector3(2, 1, -3), scene));
      a.origin = origin;
      camera.minZ = 0.00001;
      camera.maxZ = 1000;
      camera.fov = 0.67;
      new B.HemisphericLight('tank-sensitive-light', new B.Vector3(-0.4, 1, -0.6), scene).intensity = 1.1;
      const mat = (name, hex, alpha) => {
        const q = new B.StandardMaterial(name, scene);
        q.diffuseColor = B.Color3.FromHexString(hex);
        q.emissiveColor = q.diffuseColor.scale(0.18);
        q.specularColor = new B.Color3(0.3, 0.4, 0.5);
        q.alpha = alpha;
        q.backFaceCulling = false;
        return q;
      };
      const envelope = (a.envelope =
        m.length > 0
          ? B.MeshBuilder.CreateCylinder('sensitive-envelope', { height: m.length, diameter: m.radius * 2, tessellation: 96 }, scene)
          : B.MeshBuilder.CreateDisc(
              'sensitive-disc',
              { radius: Math.max(m.radius, 0.0001), tessellation: 96, sideOrientation: B.Mesh.DOUBLESIDE },
              scene
            ));
      if (m.length > 0) {
        if (m.axis === 1) envelope.rotation.x = Math.PI / 2;
        else if (m.axis === 0) envelope.rotation.z = Math.PI / 2;
      } else {
        if (m.axis === 0) envelope.rotation.y = Math.PI / 2;
        else if (m.axis === 2) envelope.rotation.x = Math.PI / 2;
      }
      envelope.material = mat('sensitive-glass', '#3987e5', 0.18);
      const amber = mat('quadrature-positions', '#f2b759', 1),
        span = Math.max(m.length, m.radius * 2, 0.01);
      m.points.forEach((p, i) => {
        const n = B.MeshBuilder.CreateSphere('sample-' + i, { diameter: span * 0.017, segments: 8 }, scene);
        n.position.copyFrom(v(p));
        n.material = amber;
        a.meshes.push(n);
      });
      a.lines = [];
      for (const end of m.length ? [-m.length / 2, m.length / 2] : [0]) {
        const line = B.MeshBuilder.CreateLines('sampling-boundary', { points: ring(m, end).map(v) }, scene);
        line.color = B.Color3.FromHexString('#78b2eb');
        a.lines.push(line);
      }
      if (m.length)
        for (let i = 0; i < 4; i++) {
          const angle = (i * Math.PI) / 2;
          const line = B.MeshBuilder.CreateLines(
            'sampling-edge',
            { points: [-m.length / 2, m.length / 2].map(c => v(map(m, m.radius * Math.cos(angle), m.radius * Math.sin(angle), c))) },
            scene
          );
          line.color = B.Color3.FromHexString('#467eac');
          a.lines.push(line);
        }
      a.boundary = (m.length ? ring(m, -m.length / 2).concat(ring(m, m.length / 2)) : ring(m, 0)).map(p => [p[0], -p[2], p[1]]);
      let drag = null;
      a.canvas.addEventListener('pointerdown', ev => {
        drag = [ev.clientX, ev.clientY];
        a.canvas.setPointerCapture(ev.pointerId);
        a.canvas.focus();
      });
      a.canvas.addEventListener('pointerup', () => {
        drag = null;
      });
      a.canvas.addEventListener('pointercancel', () => {
        drag = null;
      });
      a.canvas.addEventListener('pointermove', ev => {
        if (!drag) return;
        selectPreset(a, -1);
        a.yaw -= (ev.clientX - drag[0]) * 0.009;
        a.pitch = Math.max(-1.5, Math.min(1.5, a.pitch + (ev.clientY - drag[1]) * 0.009));
        drag = [ev.clientX, ev.clientY];
        render(a);
      });
      const zoom = f => {
        a.zoom = Math.max(0.5, Math.min(3, a.zoom * f));
        render(a);
      };
      a.canvas.addEventListener(
        'wheel',
        ev => {
          ev.preventDefault();
          zoom(ev.deltaY > 0 ? 0.92 : 1.08);
        },
        { passive: false }
      );
      a.canvas.addEventListener('keydown', ev => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'].includes(ev.key)) return;
        if (ev.key.startsWith('Arrow')) selectPreset(a, -1);
        ev.preventDefault();
        if (ev.key === 'ArrowLeft') a.yaw -= 0.12;
        if (ev.key === 'ArrowRight') a.yaw += 0.12;
        if (ev.key === 'ArrowUp') a.pitch = Math.min(1.5, a.pitch + 0.12);
        if (ev.key === 'ArrowDown') a.pitch = Math.max(-1.5, a.pitch - 0.12);
        if (ev.key === '+' || ev.key === '=') zoom(1.1);
        if (ev.key === '-') zoom(1 / 1.1);
        if (ev.key === '0') reset(a);
        else render(a);
      });
      await waitReady(a, scene.whenReadyAsync());
      if (a.dead || a.failed || a.scene !== scene || active !== a) return;
      a.presets[0].textContent = 'Oblique';
      a.canvas.hidden = false;
      a.waiting.hidden = true;
      a.status.textContent = 'Sensitive volume · dimensions shown in mm';
      a.resize = new ResizeObserver(() => render(a));
      a.resize.observe(a.canvas);
      render(a);
    } catch (err) {
      if (a.dead) return;
      unavailable(a);
    }
  }
  function unavailable(a) {
    if (a.dead || a.failed) return;
    a.failed = true;
    releaseGPU(a);
    if (a.preset < 0) {
      selectPreset(a, 0);
      fallback(a, 1, 2, 'Inline / depth projection');
    }
    a.canvas.hidden = true;
    a.waiting.hidden = false;
    a.status.textContent = '3D unavailable. The sampling projections remain interactive.';
    a.presets[0].textContent = 'Inline / depth';
    a.help.textContent =
      'Choose a projection and switch the envelope or sample points on and off. Points are enlarged for visibility. Colour carries no dose information.';
  }
  function snapshot() {
    if (!active) return null;
    const a = active;
    let envelopeDimensions = null;
    if (a.scene) {
      a.envelope.computeWorldMatrix(true);
      const b = a.envelope.getBoundingInfo().boundingBox;
      envelopeDimensions = [b.maximumWorld.x - b.minimumWorld.x, b.maximumWorld.z - b.minimumWorld.z, b.maximumWorld.y - b.minimumWorld.y];
    }
    return {
      model: a.model,
      ready: !!a.scene && !a.canvas.hidden,
      yaw: a.yaw,
      pitch: a.pitch,
      zoom: a.zoom,
      envelopeDimensions,
      renderedPoints: a.meshes.map(n => [n.position.x, n.position.z, -n.position.y])
    };
  }
  BL.tankStudio = { open, close, model, snapshot };
})();
