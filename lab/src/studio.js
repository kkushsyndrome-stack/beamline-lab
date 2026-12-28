/* The Studio renderer is an offline display option. Nothing here owns a simulation,
 * a set-up or a learner record. The library is unpacked once, on the first request.
 * All callers share the same promise, including simultaneous requests from two views. */
(function () {
  'use strict';
  const BL = window.BL,
    studio = (BL.studio = {});
  const digest = '__STUDIO_SHA256__'; // build.mjs verifies this against the pinned bundle
  let pending = null;
  async function unpack() {
    // The standalone application ships the verified library as its own asset.
    if (document.documentElement?.dataset?.desktop === 'studio' && window.BLStudioEngine?.Scene && window.BLStudioEngine.Engine)
      return window.BLStudioEngine;
    const data = document.getElementById('bl-studio-data');
    if (!data || !window.DecompressionStream || !window.crypto || !window.crypto.subtle)
      throw new Error('Studio needs a current offline browser.');
    const bytes = Uint8Array.from(atob(data.textContent.trim()), c => c.charCodeAt(0));
    const raw = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const code = await new Response(raw).arrayBuffer();
    const sum = new Uint8Array(await window.crypto.subtle.digest('SHA-256', code));
    if (Array.from(sum, n => n.toString(16).padStart(2, '0')).join('') !== digest)
      throw new Error('The Studio library did not pass its integrity check.');
    // Use the same script policy as the page. No external script, worker, URL or eval.
    const script = document.createElement('script');
    script.textContent = new TextDecoder().decode(code);
    try {
      document.head.appendChild(script);
    } finally {
      script.remove();
    }
    const B = window.BLStudioEngine;
    if (!B || !B.Engine || !B.Scene) throw new Error('Studio could not start in this browser.');
    return B;
  }
  studio.load = function () {
    if (!pending)
      pending = unpack().catch(e => {
        pending = null;
        throw e;
      });
    return pending;
  };
  // Babylon registers an engine before requesting its context. Ask on the
  // actual canvas first so a browser declining WebGL leaves no partial engine.
  // Pass that same canvas to the engine to retain its context recovery hooks.
  studio.context = function (canvas, antialias, allowWebGL1 = false) {
    const options = { antialias, stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    const gl = canvas.getContext('webgl2', options) || (allowWebGL1 && canvas.getContext('webgl', options));
    if (!gl || gl.isContextLost()) throw new Error(allowWebGL1 ? 'WebGL unavailable' : 'Studio needs WebGL 2');
    return { gl, options };
  };
  // Software renderers keep the lightweight view until explicitly asked. This
  // decision is local to the canvas. The device name is never kept or exported.
  studio.software = function (gl) {
    try {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return !!info && /swiftshader|llvmpipe|softpipe|software raster|basic render|warp\b/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    } catch (e) {
      return false;
    }
  };

  // Studio and Classic share one public canvas, camera, interaction model and
  // export path. Only the opaque surfaces are lit by the supplementary scene.
  // Keep the user's display choice for this tab, outside the set-up and record.
  const choices = new Map();
  studio.attach = function (view, id, build) {
    const U = BL.ui,
      software = studio.software(view.gl);
    let phase = 'off',
      generation = 0,
      timeout = 0,
      stage = null,
      dirty = true,
      observer = null;
    const button = U.button({
      id,
      label: 'Studio',
      icon: 'layers',
      kind: 'quiet',
      size: 'small',
      pressed: false,
      title: 'Studio lighting and materials',
      onClick: () => {
        if (phase === 'off') start(true);
        else {
          choices.set(id, false);
          stop();
          U.announce('Classic view.');
        }
      }
    });
    button.setAttribute('aria-label', 'Studio lighting and materials');
    function reflect(next) {
      phase = next;
      const active = phase === 'on',
        waiting = phase === 'loading' || phase === 'restoring';
      button.setPressed(active);
      button.setAttribute('aria-busy', String(waiting));
      button.title = waiting
        ? 'Studio is starting. Select to stay in Classic.'
        : active
          ? 'Switch to Classic lighting'
          : 'Show Studio lighting and materials';
      view.el.dataset.renderer = active ? 'studio' : 'classic';
      view.el.dataset.studio = phase;
    }
    function unwatch() {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
    }
    function stop() {
      unwatch();
      ++generation;
      clearTimeout(timeout);
      if (stage) {
        const old = stage;
        stage = null;
        if (old.scene) old.scene.dispose();
        if (old.engine) old.engine.dispose();
        // Rapid set-up changes should not leave a queue of uncollected contexts.
        const ext = old.gl && old.gl.getExtension('WEBGL_lose_context');
        if (ext && !old.gl.isContextLost()) ext.loseContext();
      }
      if (!view.dead) {
        reflect('off');
        view.redraw();
      }
    }
    function fail(error) {
      if (view.dead || phase === 'off') return;
      view.studio.error = error ? error.message : 'Studio did not start in time.';
      stop();
      BL.toast('Studio is unavailable. You can keep working in Classic.');
    }
    view.studio = {
      dispose: stop,
      fail,
      uploaded() {
        if (phase === 'on' || !stage) return;
        clearTimeout(timeout);
        reflect('on');
        if (stage.user) {
          U.announce('Studio view.');
          choices.set(id, true);
          stage.user = false;
        }
      },
      frame(c, w, h, force) {
        if (!stage || !stage.ready || stage.gl.isContextLost()) return null;
        const s = stage,
          value = s.model.key();
        const changed =
          dirty ||
          force ||
          s.value !== value ||
          s.canvas.width !== w ||
          s.canvas.height !== h ||
          !s.view ||
          !c.view.every((n, i) => n === s.view[i]) ||
          !c.proj.every((n, i) => n === s.proj[i]);
        if (changed) {
          if (s.canvas.width !== w || s.canvas.height !== h) s.engine.setSize(w, h);
          s.pose(c);
          s.model.sync(c);
          s.scene.render();
          if (s.gl.isContextLost()) return null;
          s.value = value;
          s.view = c.view;
          s.proj = c.proj;
          dirty = false;
        }
        return { canvas: s.canvas, changed };
      }
    };
    async function start(user) {
      unwatch();
      delete view.studio.error;
      const token = ++generation,
        alive = () => generation === token && !view.dead;
      reflect('loading');
      const limit = () => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          if (alive()) fail();
        }, 30000);
      };
      limit();
      try {
        const B = await studio.load();
        if (id === 'machines-room-studio' && BL.desktop?.roomMaterials)
          await BL.desktop.roomMaterials.ready();
        if (!alive()) return;
        const canvas = document.createElement('canvas');
        // First compile on a small surface, keeping the normal view live. Do
        // not start another animation loop. The public view schedules draws.
        canvas.width = 192;
        canvas.height = 128;
        const { gl, options } = studio.context(canvas, !software);
        const s = (stage = { canvas, gl, ready: false, user });
        const engine = (s.engine = new B.Engine(canvas, !software, options, false));
        engine.enableOfflineSupport = false;
        const scene = (s.scene = new B.Scene(engine));
        scene.useRightHandedSystem = true;
        scene.clearColor = new B.Color4(0.046, 0.079, 0.095, 1);
        const camera = new B.FreeCamera('Lab camera', new B.Vector3(0, 0, 100), scene);
        camera.minZ = 0.5;
        camera.maxZ = 5000;
        s.pose = c => {
          camera.position.copyFromFloats(...c.eye);
          camera.setTarget(new B.Vector3(...view.cam.target));
          camera.fov = (view.cam.fov * Math.PI) / 180;
          camera.freezeProjectionMatrix(B.Matrix.FromArray(c.proj));
        };
        s.model = build(B, scene, software);
        let epoch = 0;
        function prepare() {
          if (!alive() || gl.isContextLost()) return;
          const cycle = ++epoch,
            c = view.matrices();
          s.pose(c);
          s.model.sync(c);
          scene.render();
          scene.executeWhenReady(() => {
            if (!alive() || cycle !== epoch || gl.isContextLost()) return;
            s.ready = true;
            dirty = true;
            clearTimeout(timeout);
            view.redraw();
          });
        }
        engine.onContextLostObservable.add(() => {
          if (!alive()) return;
          ++epoch;
          s.ready = false;
          reflect('restoring');
          limit();
          view.redraw();
        });
        engine.onContextRestoredObservable.add(() =>
          requestAnimationFrame(() => {
            if (!alive()) return;
            try {
              scene.markAllMaterialsAsDirty(B.Material.AllDirtyFlag);
              prepare();
            } catch (e) {
              fail(e);
            }
          })
        );
        prepare();
      } catch (e) {
        if (alive()) fail(e);
      }
    }
    reflect('off');
    // CT has both a scan and a separate room, often in a hidden pane. Avoid
    // compiling shaders or allocating another context until the room is visible.
    if (choices.has(id) ? choices.get(id) : !software && !BL.gl.basic) {
      if (typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(entries => {
          if (observer && !view.dead && entries.some(e => e.isIntersecting && e.intersectionRect.width && e.intersectionRect.height))
            start(false);
        });
        observer.observe(view.el);
      } else start(false);
    }
    return button;
  };
  // A common material palette and lighting rig for generic lab equipment.
  studio.appearance = function (B, scene, software) {
    const vec = (...v) => new B.Vector3(...v),
      color = x => B.Color3.FromHexString(x).toLinearSpace();
    scene.imageProcessingConfiguration.toneMappingEnabled = true;
    scene.imageProcessingConfiguration.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
    scene.imageProcessingConfiguration.exposure = 1.02;
    scene.imageProcessingConfiguration.contrast = 1.09;
    const sky = new B.HemisphericLight('Softbox', vec(0.18, 1, 0.05), scene);
    sky.diffuse = new B.Color3(0.83, 0.925, 1);
    sky.groundColor = new B.Color3(0.32, 0.36, 0.43);
    sky.intensity = 0.93;
    const sun = new B.DirectionalLight('Ceiling panels', vec(-0.48, -1, -0.42).normalize(), scene);
    sun.position = vec(208, 430, 130);
    sun.diffuse = new B.Color3(1, 0.965, 0.9);
    sun.intensity = 1.64;
    sun.shadowMinZ = 50;
    sun.shadowMaxZ = 1050;
    sun.autoUpdateExtends = true;
    const rim = new B.DirectionalLight('Cool rim', vec(0.81, -0.26, 0.52).normalize(), scene);
    rim.diffuse = new B.Color3(0.56, 0.86, 1);
    rim.intensity = 1.2;
    const fill = new B.DirectionalLight('Window', vec(-0.9, -0.12, 0.3).normalize(), scene);
    fill.diffuse = new B.Color3(0.9, 0.97, 1);
    fill.intensity = 0.73;
    const shadow = software ? null : new B.ShadowGenerator(1536, sun);
    if (shadow) {
      shadow.usePercentageCloserFiltering = true;
      shadow.filteringQuality = B.ShadowGenerator.QUALITY_MEDIUM;
      shadow.bias = 0.00065;
      shadow.normalBias = 0.25;
      shadow.darkness = 0.1;
    }
    function enamel(name, hex, metal = 0.05, rough = 0.52, emit = 0) {
      const mat = new B.PBRMaterial(name, scene);
      mat.albedoColor = color(hex);
      mat.metallic = metal;
      mat.roughness = rough;
      mat.backFaceCulling = false;
      mat.twoSidedLighting = false;
      mat.maxSimultaneousLights = 4;
      if (emit) mat.emissiveColor = color(hex).scale(emit);
      return mat;
    }
    const shell = enamel('Silk ceramic', '#dce8eb', 0.065, 0.34),
      bone = enamel('Porcelain', '#f4f6f4', 0.07, 0.3);
    const aluminum = enamel('Satin aluminium', '#96aeb7', 0.32, 0.35),
      titanium = enamel('Titanium', '#677d87', 0.4, 0.39);
    const carbon = enamel('Carbon', '#212e38', 0.12, 0.74),
      ink = enamel('Rubber', '#14232b', 0.02, 0.55);
    const glaze = enamel('Glaze', '#176e70', 0.19, 0.26),
      jade = enamel('Jade light', '#3ce6c9', 0.05, 0.28, 0.72);
    const mint = enamel('Frosted light', '#a4f3e6', 0, 0.36, 0.6);
    const steel = enamel('Cool steel', '#415763', 0.22, 0.49);
    const chalk = enamel('Frost', '#e2f6fb', 0, 0.36, 0.7);
    const panel = enamel('Panel', '#465e65', 0.04, 0.72),
      slate = enamel('Slate', '#344c58', 0.1, 0.67);
    const seam = enamel('Reveal', '#203944', 0.01, 0.67);
    function surface(name, geo, material, casts) {
      const q = new B.Mesh(name, scene),
        data = new B.VertexData();
      data.positions = geo.pos;
      data.normals = geo.nrm;
      data.indices = geo.idx;
      if (geo.uv && geo.uv.length === (geo.pos.length / 3) * 2) data.uvs = geo.uv;
      data.applyToMesh(q, false);
      q.material = material;
      q.isPickable = false;
      q.receiveShadows = material.alpha === 1;
      if (shadow && casts) shadow.addShadowCaster(q);
      return q;
    }
    function place(q, matrix) {
      const rotation = q.rotationQuaternion || (q.rotationQuaternion = new B.Quaternion());
      B.Matrix.FromArray(matrix).decompose(q.scaling, rotation, q.position);
      q.computeWorldMatrix(true);
    }
    return {
      surface,
      place,
      enamel,
      shell,
      bone,
      aluminum,
      titanium,
      carbon,
      ink,
      glaze,
      jade,
      mint,
      steel,
      chalk,
      panel,
      slate,
      seam,
      shadow,
      color
    };
  };
  // A change to an existing teaching mesh must take effect in both passes,
  // including a data layer, a transparent surface, replacement or removal.
  // Track revision and numeric transforms without serialising matrices every frame.
  studio.hardware = function (view, nodes, finishes, palette, options = {}) {
    const { surface, place, shadow } = palette;
    const parts = Object.entries(finishes).map(([name, material]) => ({
      name,
      material,
      node: nodes[name],
      casts: !options.noShadow?.includes(name),
      pose: new Float32Array(16)
    }));
    const visible = n => n.visible && n.pass === 'opaque' && !n.isData && n.layer !== 'inset' && view.nodes.includes(n);
    let revision = 0;
    return {
      visible,
      key() {
        for (const a of parts) {
          const n = a.node;
          if (
            a.data !== n.data ||
            a.version !== n.geometryVersion ||
            a.wasVisible !== visible(n) ||
            !n.M.every((value, i) => value === a.pose[i])
          )
            return ++revision;
        }
        return revision;
      },
      sync(camera) {
        for (const a of parts) {
          const n = a.node;
          if (a.data !== n.data || a.version !== n.geometryVersion) {
            if (a.q) {
              if (shadow && a.casts) shadow.removeShadowCaster(a.q);
              a.q.dispose();
            }
            const data = options.geometry ? options.geometry(a.name, n) : n.data;
            a.q = surface(a.name, data, a.material, a.casts);
            a.data = n.data;
            a.version = n.geometryVersion;
          }
          a.wasVisible = n.mat.studio = visible(n);
          a.q.isVisible = a.wasVisible && (!options.inView || options.inView(a.name, n, camera));
          a.pose.set(n.M);
          place(a.q, n.M);
        }
      }
    };
  };
  // Both rooms use 11 m planes and 3.8 m walls, with their own origins.
  studio.enclosure = function (B, scene, software, nodes, palette, view) {
    // Light and laser markings use the very same floor and wall planes. Keep
    // *all* trim in the albedo map, so a joint or a lamp cannot displace the
    // point at which a laser strikes a wall, even at a grazing angle.
    const { enamel } = palette,
      m = BL.gl.m4;
    const X = nodes.wallL.M[12],
      Y = nodes.floor.M[13],
      Z = nodes.wallB.M[14];
    const room = view.el.id === 'machines-3d' && BL.desktop?.roomMaterials;
    if (room) room.light(B, scene, palette, software);
    function roomFinish(name) {
      const floor = name === 'floor',
        west = name === 'wallL';
      const width = software ? 1024 : 2048,
        height = floor ? width : (width * 3) / 8;
      const texture = new B.DynamicTexture(name + ' finish', { width, height }, scene, true);
      const ctx = texture.getContext();
      const rect = (paint, x, y, w, h) => {
        ctx.fillStyle = paint;
        ctx.fillRect(x, y, w, h);
      };
      function wash(x0, y0, x1, y1, colors) {
        const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
        colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
        return gradient;
      }
      if (floor) {
        ctx.setTransform(width / 1100, 0, 0, height / 1100, width / 2, height / 2);
        rect(wash(0, -350, 0, 420, ['#334953', '#566a74', '#546975', '#354955']), -550, -550, 1100, 1100);
        for (let i = -5; i <= 5; i++) {
          const p = i * 94;
          rect('#394e56', p, -550, 0.48, 1100);
          rect('#728690', p + 0.48, -550, 0.45, 1100);
          rect('#394e56', -550, p, 1100, 0.48);
          rect('#728690', -550, p + 0.48, 1100, 0.45);
        }
        rect(wash(X, 0, X + 25, 0, ['#12242c9c', '#12242c00']), X, -550, 25, 1100);
        rect(wash(0, Z, 0, Z + 24, ['#12242c9c', '#12242c00']), -550, Z, 1100, 24);
      } else {
        // Paint in centimetres. On the left wall the horizontal axis is z.
        ctx.setTransform(width / 1100, 0, 0, -height / 380, width / 2, (height * 250) / 380);
        rect('#1c3440', -550, -130, 1100, 380);
        for (let i = -6; i <= 6; i++) {
          const x = i * 91 - 45.5;
          const base = west || i % 4 === 0 ? '#415864' : '#48616a';
          rect(wash(0, -130, 0, 230, ['#293f49', base, base, '#63848a', '#314852']), x, -130, 90, 380);
          rect('#58717d', x, -130, 0.72, 380);
        }
        rect(wash(0, -124, 0, -10, ['#243a44', '#354e5a', '#354e5a', '#41616b']), -550, -124, 1100, 114);
        rect('#122c36', -550, -11, 1100, 4);
        rect('#a1f5e9', -550, -9.7, 1100, 1.4);
        rect('#1e3440', -550, -130, 1100, 13);
        rect('#69ddcd', -550, -117.3, 1100, 1.2);
        rect(wash(0, 108, 0, 140, ['#b2f8ff00', '#b2f8ff53']), -550, 108, 1100, 32);
        rect('#162c36', -550, 133, 1100, 10);
        rect('#e2faff', -550, 137, 1100, 4.4);
        if (west) {
          rect('#473c38', Z + 31, -115, 207, 246);
          for (let i = 0; i < 33; i++) {
            const z = Z + 33 + i * 6.2;
            const oak = i % 6 ? ['#806b5c', '#b49781', '#ceaf93'] : ['#526873', '#849ea9', '#abc2c9'];
            rect(wash(z, 0, z + 4, 0, oak), z, -115, 4.5, 246);
          }
        } else {
          rect('#162e37', -303, -130, 118, 243);
          rect(wash(-299, 0, -188, 0, ['#354f5c', '#47606c', '#344c58']), -299, -130, 111, 238);
          rect('#8ba9b3', -279, 8, 70, 43);
          rect(wash(-277, 10, -211, 49, ['#142734', '#26414c', '#142734']), -277, 10, 66, 39);
          rect('#65efd8', -266, 123, 45, 3.5);
          rect('#192e39', -207, -34, 4, 30);
          rect('#a2b8bf', -205, -33, 2.5, 29);
        }
      }
      const mat = enamel(name + ' coating', '#ffffff', floor ? 0.13 : 0.04, floor ? 0.69 : 0.72);
      if (room) room.finish(B, scene, mat, name, ctx, software);
      texture.update(false);
      mat.albedoTexture = texture;
      return mat;
    }
    const axes = { floor: 1, wallB: 2, wallL: 0 };
    const finishes = Object.fromEntries(Object.keys(axes).map(name => [name, roomFinish(name)]));
    return studio.hardware(view, nodes, finishes, palette, {
      noShadow: Object.keys(axes),
      geometry(name, node) {
        const floor = name === 'floor',
          west = name === 'wallL';
        const uv = [];
        for (let k = 0; k < node.data.pos.length; k += 3) {
          const [x, y, z] = m.apply(node.M, node.data.pos.slice(k, k + 3));
          uv.push(0.5 + (west ? z : x) / 1100, floor ? 0.5 + z / 1100 : (Y + 380 - y) / 380);
        }
        return { ...node.data, uv: new Float32Array(uv) };
      },
      inView(name, node, camera) {
        const axis = axes[name];
        return camera.eye[axis] > node.M[12 + axis];
      }
    });
  };
})();
