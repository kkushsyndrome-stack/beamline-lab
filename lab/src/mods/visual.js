// Visual Engine 2.0. Presentation only. Coordinates remain in the model's XY plane, in cm.
(function () {
  'use strict';
  const BL = window.BL;
  const modes = ['Scientific', 'Educational', 'Cinematic'];
  const qualities = ['Economy', 'High', 'Ultra'];
  function settings(value) {
    const v = value || {};
    return { mode: modes.includes(v.mode) ? v.mode : 'Educational',
      quality: qualities.includes(v.quality) ? v.quality : 'High' };
  }
  function resolution(quality, dpr) {
    return quality === 'Economy' ? 0.85 : quality === 'Ultra' ? Math.min(3, Math.max(1.5, dpr * 1.5)) : Math.min(2, Math.max(1, dpr));
  }
  // W.nPrim increments before the engine drains the particle stack. Every callback
  // in that history has the same id. Never join endpoints, even within one species.
  // Stop at whole histories. An unusually large last history is discarded in full.
  function createRecorder(limit, capacity = 240000) {
    const histories = [];
    let current, used = 0;
    return {
      histories, full: false, overflow: false,
      reset() { histories.length = used = 0; current = null; this.full = this.overflow = false; },
      record(id, q, x0, y0, x1, y1) {
        if (this.full) return;
        if (!current || current.id !== id) {
          if (histories.length >= limit) { this.full = true; return; }
          current = { id, samples: [] };
          histories.push(current);
        }
        if (used >= capacity) {
          histories.pop();
          current = null;
          this.full = this.overflow = true;
          return;
        }
        current.samples.push(q, x0, y0, x1, y1);
        used++;
      }
    };
  }
  function projection(width, height, bounds) {
    const [left, top, right, bottom] = bounds;
    const pad = (width < 500 ? 25 : 38) * (BL.ui && BL.ui.px ? BL.ui.px(1) : 1);
    const scale = Math.max(0.01, Math.min((width - 2 * pad) / (right - left), (height - 2 * pad) / (bottom - top)));
    const ox = (width - scale * (left + right)) / 2, oy = (height - scale * (top + bottom)) / 2;
    return { width, height, scale, ox, oy, x: x => ox + x * scale, y: y => oy + y * scale };
  }
  function size(canvas, view, ratio) {
    const w = Math.round(view.width * ratio), h = Math.round(view.height * ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }
  // Start and stop a frame loop with its owner. Hidden time never advances replay.
  function clock(host, step, halted) {
    let frame = 0, last = null, visible = true, playing = false;
    const stop = () => { playing = false; schedule(); };
    function tick(now) {
      frame = 0;
      if (BL.ui.motionPaused()) { stop(); halted(); return; }
      const dt = last === null ? 0 : Math.min(100, now - last);
      last = now;
      if (!step(dt)) { stop(); halted(); return; }
      frame = requestAnimationFrame(tick);
    }
    function schedule() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0; last = null;
      if (playing && !document.hidden && visible) frame = requestAnimationFrame(tick);
    }
    const obs = window.IntersectionObserver && new IntersectionObserver(rows => { visible = rows[0].isIntersecting; schedule(); });
    if (obs) obs.observe(host);
    document.addEventListener('visibilitychange', schedule);
    return {
      start() { if (!BL.ui.motionPaused()) { playing = true; schedule(); } },
      stop, get playing() { return playing; },
      destroy() { stop(); if (obs) obs.disconnect(); document.removeEventListener('visibilitychange', schedule); }
    };
  }
  // Instanced round-ended screen-space lines. Screen coordinates and widths are
  // CSS pixels on both paths. Only the final upload narrows doubles to float32.
  const vertex = `#version 300 es
    layout(location=0) in vec4 endpoints;
    layout(location=1) in float kind;
    uniform vec4 transform;
    uniform vec2 viewport;
    uniform float radius;
    out vec2 p;
    flat out float lengthPx;
    flat out int species;
    void main() {
      vec2 a = endpoints.xy * transform.z + transform.xy;
      vec2 delta = (endpoints.zw - endpoints.xy) * transform.z;
      lengthPx = length(delta);
      vec2 axis = lengthPx > 0.0 ? delta / lengthPx : vec2(1,0);
      float margin = radius + transform.w;
      p = vec2((gl_VertexID & 1) == 0 ? -margin : lengthPx + margin,
               gl_VertexID < 2 ? -margin : margin);
      vec2 pixel = a + axis*p.x + vec2(-axis.y,axis.x)*p.y;
      gl_Position = vec4((pixel/viewport * 2.0 - 1.0)*vec2(1,-1),0,1);
      species = int(kind) + 1;
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec2 p;
    flat in float lengthPx;
    flat in int species;
    uniform vec3 colours[4];
    uniform float radius, halo, aa;
    out vec4 colour;
    void main() {
      if (lengthPx == 0.0) discard;
      if (species == 1 && lengthPx > 10.0 && mod(p.x, 12.0) > 8.0 && p.x < lengthPx - 2.0) discard;
      float d = length(vec2(p.x - clamp(p.x,0.0,lengthPx), p.y));
      float core = 1.0 - smoothstep(radius-aa,radius+aa,d);
      float glow = halo * 0.20 * exp(-0.62 * max(0.0, d-radius));
      float alpha = halo > 0.0 ? glow : core;
      colour = vec4(colours[species] * alpha,alpha);
    }`;
  function compile(gl, type, src) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    const error = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(error);
  }
  function pipeline(gl, colours) {
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = compile(gl, type, src);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const loc = name => gl.getUniformLocation(program, name);
    const transform = loc('transform'), viewport = loc('viewport'), radius = loc('radius'), halo = loc('halo'), aa = loc('aa');
    const rgb = colours.flatMap(c => c.match(/[0-9a-f]{2}/ig).map(hex => parseInt(hex, 16) / 255));
    gl.uniform3fv(loc('colours[0]'), rgb);
    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i ? 1 : 4, gl.FLOAT, false, 20, i ? 0 : 4);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return {
      upload(data) { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); },
      draw(view, ratio, count, width, glow) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(viewport, view.width, view.height);
        gl.uniform1f(radius, width / 2); gl.uniform1f(aa, 0.68 / ratio);
        // Composite the optional glow behind the data. A later segment's halo must never
        // tint a solid track core, even when the segments belong to different particles.
        if (glow) {
          gl.uniform4f(transform, view.ox, view.oy, view.scale, 7);
          gl.uniform1f(halo, 1);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        }
        gl.uniform4f(transform, view.ox, view.oy, view.scale, 1);
        gl.uniform1f(halo, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      },
      destroy() { gl.deleteBuffer(buffer); gl.deleteVertexArray(vao); gl.deleteProgram(program); }
    };
  }
  // Used for the static context layer as well as the software fallback. Independent
  // subpaths preserve jumps between secondaries. Never modify a source array.
  function stroke(ctx, view, data, count, colours, width, glow) {
    ctx.save(); ctx.lineWidth = width; ctx.lineCap = 'round';
    let q = null, lastDash = false;
    for (let i = 0; i < count * 5; i += 5) {
      const x = view.x(data[i + 1]), y = view.y(data[i + 2]), u = view.x(data[i + 3]), v = view.y(data[i + 4]);
      if (x === u && y === v) continue;
      const dash = data[i] === 0 && Math.hypot(x - u, y - v) > 10;
      if (data[i] !== q || lastDash !== dash) {
        if (q !== null) ctx.stroke();
        q = data[i]; lastDash = dash;
        ctx.beginPath(); ctx.strokeStyle = colours[q + 1]; ctx.setLineDash(dash ? [8, 4] : []);
        if (glow) { ctx.shadowColor = colours[q + 1]; ctx.shadowBlur = 6; }
      }
      ctx.moveTo(x, y); ctx.lineTo(u, v);
    }
    if (q !== null) ctx.stroke();
    ctx.restore();
  }
  function lines(host, colours, onBackend) {
    const layer = id => {
      const c = BL.h('canvas', { id, 'aria-hidden': 'true' });
      host.appendChild(c);
      return c;
    };
    const canvas = layer('ve-lines'), fallback = layer('ve-fallback');
    let gl, gpu, data = [], last;
    function draw(view, ratio, count, mode) {
      last = [view, ratio, count, mode];
      const glow = mode === 'Cinematic', width = mode === 'Scientific' ? 1.6 : 2.15;
      if (gpu) { size(canvas, view, ratio); gpu.draw(view, ratio, count, width, glow); }
      else {
        size(fallback, view, ratio);
        const c = fallback.getContext('2d');
        c.setTransform(fallback.width / view.width, 0, 0, fallback.height / view.height, 0, 0);
        c.clearRect(0, 0, view.width, view.height);
        if (glow) stroke(c, view, data, count, colours, width, true);
        stroke(c, view, data, count, colours, width, false);
      }
    }
    function activate() {
      canvas.hidden = !gpu; fallback.hidden = !!gpu;
      onBackend(gpu ? 'WebGL 2' : 'Canvas 2D');
      if (last) draw(...last);
    }
    function lost(e) { e.preventDefault(); gpu = null; activate(); }
    function init() {
      try {
        if (BL.gl && BL.gl.supported()) {
          gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
          if (gl) { gpu = pipeline(gl, colours); gpu.upload(data); }
        }
      } catch (e) { gpu = null; console.warn('Visual Engine using Canvas 2D', e); }
      activate();
    }
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', init);
    init();
    return {
      draw, set(samples) { data = samples; if (gpu) gpu.upload(data); },
      destroy() {
        canvas.removeEventListener('webglcontextlost', lost);
        canvas.removeEventListener('webglcontextrestored', init);
        if (gpu) gpu.destroy();
        if (gl) { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
        canvas.remove(); fallback.remove();
      }
    };
  }
  BL.visual = { modes, qualities, settings, resolution, createRecorder, projection, size, clock, lines, stroke };
})();
