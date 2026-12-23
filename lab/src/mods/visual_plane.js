// Material, field and reference histories are cached separately from the selected trace.
(function () {
  'use strict';
  const BL = window.BL;
  // Species data colours, the same as the bench's QCOL (a data code, not a theme colour), indexed by q + 1.
  const colours = ['#62d2e8', '#f2b759', '#f07fa9', '#b6a1ff'];
  const cell = (w, x, y) => {
    const i = Math.floor(x / w.h), j = Math.floor(y / w.h);
    return i >= 0 && i < w.nx && j >= 0 && j < w.ny ? i + w.nx * j : -1;
  };
  function analyse(w, scene, history) {
    const s = history.samples, counts = [0, 0, 0, 0];
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, air = 0;
    for (let i = 0; i < s.length; i += 5) {
      const q = s[i], x = s[i + 3], y = s[i + 4];
      counts[q + 1]++;
      const m = w.mat[cell(w, (s[i + 1] + x) / 2, (s[i + 2] + y) / 2)];
      if (scene === 'ere' && q === -1 && m === BL.ID.air) air++;
      if (scene === 'ere' ? q !== -1 || m !== BL.ID.air :
          scene === 'shower' && (!q || m === BL.ID.air || m === BL.ID.vacuum)) continue;
      l = Math.min(l, x, s[i + 1]); t = Math.min(t, y, s[i + 2]);
      r = Math.max(r, x, s[i + 1]); b = Math.max(b, y, s[i + 2]);
    }
    const score = scene === 'ere' ? air : scene === 'orbits' ? r - l + b - t :
      1000 * counts.filter(Boolean).length + Math.min(counts[2], 500) + counts[1];
    const margin = scene === 'orbits' ? 1.8 : Math.max(0.55, (b - t) * 0.16);
    const detail = Number.isFinite(l) ? [l - margin, t - margin, r + margin, b + margin] : null;
    return { ...history, counts, score, detail, air };
  }
  function raster(w) {
    const canvas = document.createElement('canvas');
    canvas.width = w.nx; canvas.height = w.ny;
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(w.nx, w.ny);
    const palette = BL.KEYS.map(k => BL.matColor(k).match(/\d+/g).map(Number));
    const edges = new Path2D();
    for (let j = 0; j < w.ny; j++) for (let i = 0; i < w.nx; i++) {
      const p = i + w.nx * j, m = w.mat[p], rgb = palette[m];
      for (let k = 0; k < 3; k++) pixels.data[4 * p + k] = rgb[k];
      pixels.data[4 * p + 3] = 255;
      if (i && m !== w.mat[p - 1]) { edges.moveTo(i, j); edges.lineTo(i, j + 1); }
      if (j && m !== w.mat[p - w.nx]) { edges.moveTo(i, j); edges.lineTo(i + 1, j); }
    }
    ctx.putImageData(pixels, 0, 0);
    return { canvas, edges };
  }
  function spacing(scale) {
    const step = 74 / scale, p = Math.pow(10, Math.floor(Math.log10(step)));
    return [1, 2, 5, 10].find(n => n * p >= step) * p;
  }
  // One glyph style, drawn by BL.visualField (the sign of Bz is carried by the shape, not by colour).
  function field(c, w, v) {
    if (BL.visualField && BL.visualField.version === 1) BL.visualField.draw(c, w, v);
  }
  // k: the text size (BL.ui.px(1)), read once for the frame; the lettering and the room it needs scale with it
  function axes(c, w, v, step, k) {
    const xMax = w.nx * w.h, yMax = w.ny * w.h, fs = 12 * k;
    c.save(); c.font = fs + 'px ' + BL.css('--font-m'); c.fillStyle = BL.css('--screen-dim');
    c.textAlign = 'center';
    for (let i = 0; i * step <= xMax; i++) {
      const x = v.x(i * step);
      if (x > 42 * k && x < v.width - 56 * k) c.fillText(BL.fmt.sig(i * step, 4), x, v.height - 9);
    }
    c.textAlign = 'right'; c.fillText('x (cm)', v.width - 9, v.height - 9);
    for (let j = 0; j * step <= yMax; j++) {
      const y = v.y(j * step);
      if (y > 30 * k && y < v.height - 30 * k) c.fillText(BL.fmt.sig(j * step, 4), 34 * k, y + fs / 3);
    }
    c.textAlign = 'left'; c.fillText('y (cm)', 9, 5 + fs);
    c.restore();
  }
  // Locate material labels from runs of equal cells along one visible row.
  function materialLabels(c, w, v, k) {
    const y = Math.max(34 * k, v.oy + 22 * k), j = Math.floor((y - v.oy) / (v.scale * w.h));
    if (j < 0 || j >= w.ny) return;
    c.save(); c.font = '600 ' + 13 * k + 'px '+BL.css('--font-d'); c.textAlign = 'center';
    for (let i = 0; i < w.nx;) {
      const start = i, m = w.mat[j * w.nx + i++];
      while (i < w.nx && w.mat[j * w.nx + i] === m) i++;
      const a = Math.max(44 * k, v.x(start * w.h)), b = Math.min(v.width - 12, v.x(i * w.h));
      const label = BL.B.MATS[m].name.toUpperCase();
      if (b - a > c.measureText(label).width + 28 * k) {
        c.fillStyle = BL.css('--screen-ink'); c.globalAlpha = 0.78;
        c.fillText(label, (a + b) / 2, y);
      }
    }
    c.restore();
  }
  function plane(canvas, w) {
    const V = BL.visual, base = raster(w);
    return (v, ratio, mode, context) => {
      V.size(canvas, v, ratio);
      const k = BL.ui && BL.ui.px ? BL.ui.px(1) : 1;
      const c = canvas.getContext('2d'), sci = mode === 'Scientific', cinema = mode === 'Cinematic';
      const width = w.nx * w.h * v.scale, height = w.ny * w.h * v.scale, step = spacing(v.scale);
      c.setTransform(canvas.width / v.width, 0, 0, canvas.height / v.height, 0, 0);
      c.fillStyle = BL.css('--screen'); c.fillRect(0, 0, v.width, v.height);
      c.save(); c.beginPath(); c.rect(v.ox, v.oy, width, height); c.clip();
      c.imageSmoothingEnabled = false; c.globalAlpha = sci ? 0.68 : cinema ? 0.32 : 0.48;
      c.drawImage(base.canvas, v.ox, v.oy, width, height);
      c.globalAlpha = 1;
      if (cinema) {
        const light = c.createRadialGradient(v.width / 2, v.height / 2, 0, v.width / 2, v.height / 2, v.width * 0.6);
        light.addColorStop(0, 'transparent'); light.addColorStop(1, BL.css('--screen'));
        c.fillStyle = light; c.globalAlpha = 0.58; c.fillRect(0, 0, v.width, v.height); c.globalAlpha = 1;
      }
      c.beginPath();
      for (let i = 0; i * step <= w.nx * w.h; i++) { const x = v.x(i * step); c.moveTo(x, 0); c.lineTo(x, v.height); }
      for (let j = 0; j * step <= w.ny * w.h; j++) { const y = v.y(j * step); c.moveTo(0, y); c.lineTo(v.width, y); }
      c.lineWidth = 1; c.strokeStyle = BL.css('--screen-dim');
      c.globalAlpha = sci ? 0.18 : cinema ? 0.04 : 0.105; c.stroke();
      c.save(); c.translate(v.ox, v.oy); c.scale(w.h * v.scale, w.h * v.scale);
      c.globalAlpha = 0.7; c.lineWidth = 1.2 / (w.h * v.scale); c.stroke(base.edges); c.restore();
      c.globalAlpha = 1; field(c, w, v);
      c.globalAlpha = sci ? 0.12 : 0.19;
      for (const s of context) V.stroke(c, v, s, s.length / 5, colours, 1, false);
      c.restore();
      c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(v.ox, v.oy, width, height);
      if (!cinema) axes(c, w, v, step, k);
      if (mode === 'Educational') materialLabels(c, w, v, k);
    };
  }
  BL.visualPlane = { colours, cell, analyse, plane };
})();
