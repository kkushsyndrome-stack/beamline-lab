/* Beamline Lab importer: lets a trainee bring their own measurements and images into a test. DEV.md section 4b.

   BL.importer.open({ accept: ['table', 'image', 'dose'], title, help, sample, columns, onData(result) })
   BL.importer.dropZone(el, { accept, onData, onError, hint })        inline drop target (click, Enter or Space opens the file picker)
   BL.importer.parse(fileOrText, accept, opts)                         Promise of a result (or an Error whose message is fit to show)
   BL.importer.privacyNote()                                           the paragraph every import panel shows
   BL.importer.remember(key, result, keep) / recall(key) / forget(key) / clearButton(key, onClear)   the trainee's data for one view
   BL.importer.gridFromTable(table, kind, o)                           a 2D table as an image or a dose plane
   BL.importer.convert(v, from, to), BL.importer.channel(result, name), BL.importer.toCanvas(result, canvas, o)

   Results
     { kind: 'table', name, columns: [{ name, unit }], rows: [[...]], meta }
     { kind: 'image', name, width, height, data: Float32Array (row-major, top row first), spacing: [dx, dy] mm | null, meta, channels?, frames? }
     { kind: 'dose',  name, nx, ny, nz, spacing: [dx, dy, dz] mm, origin: [x, y, z] mm, data: Float32Array in Gy (index (z * ny + y) * nx + x), meta }
   A DICOM result also has privacy: { identifiers: true|false, count }.

   Everything is written from the public DICOM, TIFF, PNG and JPEG specifications, with no libraries. Nothing is sent anywhere.
   Patient identifiers in DICOM files (all of group 0010 and a short list of other tags, also inside sequences) are counted and
   skipped: their values are never decoded, stored or shown. If any were present the file name is not kept either. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  const imp = BL.importer = { MAX_BYTES: 50 * 1024 * 1024, current: null, decoders: {}, mem: {} };
  const PRIVACY = 'Your files stay in this browser. Nothing is uploaded and nothing leaves this computer. Imported data is kept only until you leave or reload the page, unless you tick “keep on this device”. Patient identifiers in DICOM files are never read into the program: use phantom or QA data.';
  imp.PRIVACY_TEXT = PRIVACY;
  imp.IDENTIFIER_NOTICE = 'This file contains patient identifiers. They were not read into the program. Use phantom or QA images.';
  imp.privacyNote = () => h('p', { class: 'small muted imp-privacy', text: PRIVACY });
  const fail = msg => new Error(msg);

  // ---------- units ----------
  const UNITS = { mm: ['L', 1], cm: ['L', 10], m: ['L', 1000], um: ['L', 0.001], gy: ['D', 1], cgy: ['D', 0.01], mgy: ['D', 0.001], '%': ['R', 1], mu: ['M', 1], v: ['V', 1], kv: ['V', 1000], nc: ['Q', 1], pc: ['Q', 0.001], 'µc': ['Q', 1000], uc: ['Q', 1000] };
  imp.convert = function (v, from, to) {
    const a = UNITS[String(from || '').toLowerCase()], b = UNITS[String(to || '').toLowerCase()];
    if (!a || !b || a[0] !== b[0]) return v;
    return v * a[1] / b[1];
  };

  // ---------- tables ----------
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, NUMC = /^[+-]?(\d+,\d+|,\d+)([eE][+-]?\d+)?$/;
  const DATE = /^\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4}([ T]\d{1,2}:\d{2}(:\d{2})?)?$/;
  function splitLine(line, d) {
    if (d === ' ') return line.trim().split(/\s+/);
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && cur.trim() === '') { q = true; cur = ''; }
      else if (c === d) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  function cellValue(s, decComma) {
    let t = String(s).trim();
    if (t === '') return NaN;
    if (NUM.test(t)) return Number(t);
    if (decComma && NUMC.test(t)) return Number(t.replace(',', '.'));
    return t;
  }
  const isNumLike = (s, dc) => { const t = String(s).trim(); return t === '' || NUM.test(t) || DATE.test(t) || (dc && NUMC.test(t)); };
  function headerUnit(raw) {
    const t = String(raw).trim().replace(/^"|"$/g, '');
    let m = t.match(/^(.*?)\s*[(\[]\s*([^)\]]*?)\s*[)\]]\s*$/);
    if (m && m[1]) return { name: m[1].trim(), unit: m[2].trim() };
    m = t.match(/^(.*?)\s*\/\s*([^\s\/]{1,8})$/);
    if (m && m[1]) return { name: m[1].trim(), unit: m[2].trim() };
    return { name: t, unit: '' };
  }
  imp.parseTable = function (text, name, o) {
    o = o || {};
    text = String(text).replace(/^﻿/, '');
    const raw = text.split(/\r\n|\r|\n/), lines = []; let skipped = 0;
    for (const l of raw) { if (l.trim() === '') continue; if (/^\s*(#|\/\/|%)/.test(l)) { skipped++; continue; } lines.push(l); }
    if (!lines.length) throw fail('There is nothing in this file but blank or comment lines.');
    // choose the delimiter: the first of tab, semicolon, comma, spaces that splits the data lines evenly into numbers
    const sample = lines.slice(0, 40), body = sample.length > 1 ? sample.slice(1) : sample;
    let delim = null, fallback = null;
    for (const d of ['\t', ';', ',', ' ']) {
      if (o.delimiter && o.delimiter !== d) continue;
      const counts = body.map(l => splitLine(l, d).length), freq = {}; counts.forEach(c => { freq[c] = (freq[c] || 0) + 1; });
      let mode = 0, mc = 0; for (const k of Object.keys(freq)) if (freq[k] > mc) { mc = freq[k]; mode = +k; }
      if (mode < 2 || mc < 0.9 * counts.length) continue;
      const dc = d !== ',';
      let nn = 0, tot = 0;
      for (const l of body) for (const c of splitLine(l, d)) { tot++; if (isNumLike(c, dc)) nn++; }
      if (!fallback) fallback = d;
      if (nn >= 0.9 * tot) { delim = d; break; }
    }
    if (!delim) delim = fallback;
    const single = !delim;
    const decComma = delim !== ',';
    const split = l => (single ? [l.trim()] : splitLine(l, delim));
    const first = split(lines[0]), second = lines.length > 1 ? split(lines[1]) : null;
    let header = false;
    if (o.header === true) header = true;
    else if (o.header === false) header = false;
    else if (first.some(c => c.trim() !== '' && !isNumLike(c, decComma))) header = !second || second.some(c => c.trim() !== '' && (NUM.test(c.trim()) || (decComma && NUMC.test(c.trim())) || DATE.test(c.trim()))) || lines.length === 1;
    let ncol = 0;
    const rowsRaw = (header ? lines.slice(1) : lines).map(split);
    for (const r of rowsRaw) if (r.length > ncol) ncol = r.length;
    if (header && first.length > ncol) ncol = first.length;
    if (!rowsRaw.length && !header) throw fail('No data rows were found.');
    let hdrCells = first;
    // spaces between words in a header ("Depth (mm)  Dose (cGy)"): try splitting on two or more spaces
    if (header && delim === ' ' && first.length !== ncol) { const alt = lines[0].trim().split(/\s{2,}|\t/); if (alt.length === ncol) hdrCells = alt; }
    const columns = [];
    for (let i = 0; i < ncol; i++) {
      if (header && hdrCells[i] !== undefined && hdrCells[i].trim() !== '') { const u = headerUnit(hdrCells[i]); columns.push({ name: u.name, unit: u.unit }); }
      else columns.push({ name: 'Column ' + (i + 1), unit: '' });
    }
    const rows = [];
    for (const r of rowsRaw) {
      const row = [];
      for (let i = 0; i < ncol; i++) row.push(r[i] === undefined ? NaN : cellValue(r[i], decComma));
      if (row.every(v => typeof v === 'number' && isNaN(v))) continue;
      rows.push(row);
    }
    if (!rows.length) throw fail('No data rows were found.');
    return { kind: 'table', name: name || 'pasted table', columns: columns, rows: rows, meta: { format: 'text', delimiter: single ? 'none' : delim === '\t' ? 'tab' : delim === ' ' ? 'spaces' : delim, header: header, decimalComma: decComma && rowsRaw.some(r => r.some(c => NUMC.test(String(c).trim()))), commentLines: skipped } };
  };
  // a 2D table as an image or dose plane. Two layouts are read: three numeric columns (x, y, value) on a regular grid, or a matrix
  // of values with one row of the table for each row of the plane.
  imp.gridFromTable = function (t, kind, o) {
    o = o || {};
    const nc = t.columns.length, num = t.rows.every(r => r.every(v => typeof v === 'number'));
    if (!num) throw fail('The table has text in it where numbers are needed.');
    let nx, ny, data, sp = o.spacing ? o.spacing.slice() : null, org = [0, 0, 0], layout;
    if (nc === 3 && t.rows.length >= 4 && !o.matrix) {
      const xs = [...new Set(t.rows.map(r => r[0]))].sort((a, b) => a - b), ys = [...new Set(t.rows.map(r => r[1]))].sort((a, b) => a - b);
      if (xs.length * ys.length === t.rows.length && xs.length > 1 && ys.length > 1) {
        nx = xs.length; ny = ys.length; data = new Float32Array(nx * ny);
        const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
        for (const r of t.rows) data[yi.get(r[1]) * nx + xi.get(r[0])] = r[2];
        const dx = (xs[nx - 1] - xs[0]) / (nx - 1), dy = (ys[ny - 1] - ys[0]) / (ny - 1);
        sp = [dx, dy]; org = [xs[0], ys[0], 0]; layout = 'xyz';
      }
    }
    if (!data) {
      nx = nc; ny = t.rows.length; data = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) data[j * nx + i] = t.rows[j][i];
      layout = 'matrix';
    }
    const scale = o.scale || 1;
    if (scale !== 1) for (let i = 0; i < data.length; i++) data[i] *= scale;
    if (kind === 'dose') return { kind: 'dose', name: t.name, nx: nx, ny: ny, nz: 1, spacing: [sp ? sp[0] : 1, sp ? sp[1] : 1, 1], origin: org, data: data, meta: { format: 'table', layout: layout, spacingGiven: !!sp, fromTable: true } };
    return { kind: 'image', name: t.name, width: nx, height: ny, data: data, spacing: sp, meta: { format: 'table', layout: layout, fromTable: true } };
  };

  // ---------- DICOM (public standard, PS3.5 and PS3.10) ----------
  // The few elements this program uses, with their value representation for files without explicit VR.
  const WANT = {
    '0002,0010': 'UI', '0008,0016': 'UI', '0008,0060': 'CS', '0018,1164': 'DS', '0018,1110': 'DS', '0018,1111': 'DS', '0020,0032': 'DS', '0020,0037': 'DS',
    '0028,0002': 'US', '0028,0004': 'CS', '0028,0006': 'US', '0028,0008': 'IS', '0028,0010': 'US', '0028,0011': 'US', '0028,0030': 'DS', '0028,0100': 'US', '0028,0101': 'US', '0028,0103': 'US',
    '0028,1050': 'DS', '0028,1051': 'DS', '0028,1052': 'DS', '0028,1053': 'DS', '0028,0120': 'US',
    '3002,000C': 'CS', '3002,000E': 'DS', '3002,0011': 'DS', '3002,0012': 'DS', '3002,0022': 'DS', '3002,0026': 'DS',
    '300A,011E': 'DS', '300A,0120': 'DS', '300A,0122': 'DS', '3004,0002': 'CS', '3004,0004': 'CS', '3004,000C': 'DS', '3004,000E': 'DS',
  };
  // Tags that identify a person or a place. Group 0010 (patient) is treated as identifying in full.
  const IDENT = new Set(['0008,0050', '0008,0080', '0008,0081', '0008,0082', '0008,0090', '0008,0092', '0008,0094', '0008,1040', '0008,1048', '0008,1049', '0008,1050', '0008,1052', '0008,1060', '0008,1070', '0008,1072', '0008,0096',
    '0020,0010', '0032,1032', '0032,1033', '0032,1060', '0038,0300', '0038,0400', '0040,0006', '0040,1001', '0040,2008', '0040,2009', '3006,0002']);
  const LONGVR = new Set(['OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'UC', 'UR', 'UT', 'UN']);
  const TS_NAMES = { '1.2.840.10008.1.2.4.50': 'JPEG baseline', '1.2.840.10008.1.2.4.51': 'JPEG extended', '1.2.840.10008.1.2.4.57': 'JPEG lossless', '1.2.840.10008.1.2.4.70': 'JPEG lossless', '1.2.840.10008.1.2.4.80': 'JPEG-LS', '1.2.840.10008.1.2.4.81': 'JPEG-LS',
    '1.2.840.10008.1.2.4.90': 'JPEG 2000', '1.2.840.10008.1.2.4.91': 'JPEG 2000', '1.2.840.10008.1.2.5': 'RLE', '1.2.840.10008.1.2.1.99': 'deflated' };
  const hex4 = n => ('0000' + n.toString(16).toUpperCase()).slice(-4);
  const str = (u8, p, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u8[p + i]); return s; };
  const blank = (u8, p, n) => { for (let i = 0; i < n; i++) { const c = u8[p + i]; if (c !== 0x20 && c !== 0) return false; } return true; };
  const nums = s => s.split('\\').map(x => parseFloat(x)).filter(x => !isNaN(x));

  function parseDicom(buf, name, o) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), N = u8.length;
    let pos = 0, hasPre = false;
    if (N > 132 && u8[128] === 0x44 && u8[129] === 0x49 && u8[130] === 0x43 && u8[131] === 0x4D) { pos = 132; hasPre = true; }
    const ctx = { vals: {}, ident: 0, pix: null, le: true, explicit: true, N: N };
    // file meta group (always explicit VR little endian)
    let ts = null;
    while (pos + 8 <= N && dv.getUint16(pos, true) === 0x0002) {
      const el = elementAt(dv, u8, pos, N, true, true);
      if (!el) break;
      if (el.elem === 0x0010) ts = str(u8, el.vpos, el.len).replace(/[\0 ]+$/, '');
      if (el.len >= N) break;
      pos = el.vpos + el.len;
    }
    let explicit = true, le = true;
    if (ts === '1.2.840.10008.1.2') explicit = false;
    else if (ts === '1.2.840.10008.1.2.1' || ts === null) {
      if (ts === null) {                                           // no file meta: guess from the first element
        const c1 = u8[pos + 4], c2 = u8[pos + 5];
        explicit = c1 >= 65 && c1 <= 90 && c2 >= 65 && c2 <= 90;
      }
    } else if (ts === '1.2.840.10008.1.2.2') le = false;
    else if (TS_NAMES[ts]) {
      const nm = TS_NAMES[ts];
      throw fail('This DICOM file stores its pixels compressed (' + nm + '). Only uncompressed files can be read here. Export or convert it as uncompressed (explicit VR little endian), or save the image as an uncompressed TIFF.');
    } else if (/^1\.2\.840\.10008\.1\.2\.4\./.test(ts)) throw fail('This DICOM file stores its pixels compressed. Only uncompressed files can be read here.');
    ctx.le = le; ctx.explicit = explicit;
    walk(dv, u8, pos, N, explicit, le, 0, ctx, true);
    if (!hasPre && !ctx.vals['0028,0010'] && !ctx.vals['0028,0011'] && !ctx.pix) throw fail('This does not look like a DICOM file.');
    const v = ctx.vals, first = k => (v[k] && v[k].length ? v[k][0] : undefined);
    const privacy = { identifiers: ctx.ident > 0, count: ctx.ident };
    const rows = first('0028,0010'), cols = first('0028,0011');
    if (!ctx.pix) throw fail('This DICOM file has no uncompressed pixel data' + (ctx.encap ? ' (the pixels are compressed)' : '') + '.');
    if (!(rows > 0 && cols > 0)) throw fail('This DICOM file has no image size (rows and columns).');
    const nF = Math.max(1, Math.round(first('0028,0008') || 1)), spp = first('0028,0002') || 1, bits = first('0028,0100') || 16, signed = first('0028,0103') === 1;
    if (![8, 16, 32].includes(bits)) throw fail('Pixels of ' + bits + ' bits are not supported (8, 16 or 32).');
    const per = rows * cols * spp, need = per * nF * (bits / 8);
    if (ctx.pix.len < need) throw fail('The pixel data in this file is shorter than its size says. The file may be cut short.');
    const slope = first('0028,1053') !== undefined ? first('0028,1053') : 1, icpt = first('0028,1052') !== undefined ? first('0028,1052') : 0;
    const plane = first('0028,0006') || 0, pi = (v['0028,0004'] || [''])[0];
    const frames = [], chans = spp >= 3 ? { red: [], green: [], blue: [] } : null;
    let p = ctx.pix.pos;
    const rd = bits === 8 ? (q => (signed ? dv.getInt8(q) : u8[q])) : bits === 16 ? (q => (signed ? dv.getInt16(q, le) : dv.getUint16(q, le))) : (q => (signed ? dv.getInt32(q, le) : dv.getUint32(q, le)));
    const bw = bits / 8;
    for (let f = 0; f < nF; f++) {
      if (spp === 1) {
        const a = new Float32Array(rows * cols);
        for (let i = 0; i < a.length; i++) a[i] = rd(p + i * bw) * slope + icpt;
        frames.push(a);
      } else {
        const names = ['red', 'green', 'blue'];
        for (let c = 0; c < 3; c++) {
          const a = new Float32Array(rows * cols);
          for (let i = 0; i < a.length; i++) a[i] = rd(p + (plane === 1 ? c * rows * cols + i : i * spp + c) * bw);
          chans[names[c]].push(a);
        }
        frames.push(chans.red[f]);
      }
      p += per * bw;
    }
    // spacing in mm, as [dx, dy]: DICOM lists the spacing between rows first, then between columns
    const modality = (v['0008,0060'] || [''])[0], sop = (v['0008,0016'] || [''])[0], isDose = modality === 'RTDOSE' || sop === '1.2.840.10008.5.1.4.1.1.481.2' || v['3004,000E'] !== undefined;
    const sid = first('3002,0026'), sad = first('3002,0022');
    const sp = (k, scaleKey) => (v[k] && v[k].length >= 2 ? [v[k][1], v[k][0]] : null);
    let spacing = null, spacingSource = null, plane2 = null, scaled = false;
    if (sp('3002,0011')) { spacing = sp('3002,0011'); spacingSource = 'ImagePlanePixelSpacing'; plane2 = 'image plane'; }
    else if (sp('0018,1164')) { spacing = sp('0018,1164'); spacingSource = 'ImagerPixelSpacing'; plane2 = 'detector'; }
    else if (sp('0028,0030')) { spacing = sp('0028,0030'); spacingSource = 'PixelSpacing'; plane2 = 'patient or plane'; }
    // an EPID pixel size is given at the detector: scale it to the plane through the isocentre
    if (spacing && sid > 0 && sad > 0 && (spacingSource === 'ImagePlanePixelSpacing' || spacingSource === 'ImagerPixelSpacing')) { spacing = [spacing[0] * sad / sid, spacing[1] * sad / sid]; scaled = true; plane2 = 'isocentre plane'; }
    const shown = privacy.identifiers ? (isDose ? 'dicom dose' : 'dicom image') : (name || 'dicom');
    const meta = { format: 'DICOM', modality: modality || null, bitsAllocated: bits, bitsStored: first('0028,0101') || bits, signed: signed, photometric: pi || null, rescaleSlope: slope, rescaleIntercept: icpt,
      sid: sid === undefined ? null : sid, sad: sad === undefined ? null : sad, spacingSource: spacingSource, spacingPlane: plane2, scaledToIsocentre: scaled,
      gantry: first('300A,011E') === undefined ? null : first('300A,011E'), collimator: first('300A,0120') === undefined ? null : first('300A,0120'), couch: first('300A,0122') === undefined ? null : first('300A,0122'),
      monochrome1: pi === 'MONOCHROME1', window: v['0028,1050'] && v['0028,1051'] ? [v['0028,1050'][0], v['0028,1051'][0]] : null, nFrames: nF, nameHidden: privacy.identifiers };
    if (isDose) {
      if (spp !== 1) throw fail('This DICOM file looks like a dose grid but has colour pixels.');
      const scaling = first('3004,000E');
      if (!(scaling > 0)) throw fail('This dose grid has no dose grid scaling, so its values cannot be turned into dose.');
      const units = (v['3004,0002'] || ['GY'])[0], gfo = v['3004,000C'] || null, ipp = v['0020,0032'] || [0, 0, 0];
      const data = new Float32Array(rows * cols * nF);
      for (let f = 0; f < nF; f++) for (let i = 0; i < rows * cols; i++) data[f * rows * cols + i] = (frames[f][i] - icpt) / slope * scaling;   // the raw integer times the scaling
      let dz = 1;
      if (gfo && gfo.length > 1) dz = (gfo[gfo.length - 1] - gfo[0]) / (gfo.length - 1);
      meta.doseUnits = units; meta.doseType = (v['3004,0004'] || [''])[0] || null; meta.relative = units === 'RELATIVE'; meta.doseGridScaling = scaling; meta.gridFrameOffsets = gfo && gfo.length ? gfo.slice(0, 2000) : null;
      meta.spacingKnown = !!spacing;
      return { kind: 'dose', name: shown, nx: cols, ny: rows, nz: nF, spacing: [spacing ? spacing[0] : 1, spacing ? spacing[1] : 1, Math.abs(dz) || 1], origin: ipp.slice(0, 3), data: data, meta: meta, privacy: privacy };
    }
    const res = { kind: 'image', name: shown, width: cols, height: rows, data: frames[0], spacing: spacing, meta: meta, privacy: privacy };
    if (nF > 1) { res.frames = frames; res.nFrames = nF; }
    if (chans) { res.channels = { red: chans.red[0], green: chans.green[0], blue: chans.blue[0] }; res.channel = 'red'; }
    return res;
  }
  // The header of one data element at pos. Returns null when it runs past the end.
  function elementAt(dv, u8, pos, N, explicit, le) {
    if (pos + 8 > N) return null;
    const group = dv.getUint16(pos, le), elem = dv.getUint16(pos + 2, le);
    if (group === 0xFFFE) return { group: group, elem: elem, vr: null, len: dv.getUint32(pos + 4, le), vpos: pos + 8, undef: dv.getUint32(pos + 4, le) === 0xFFFFFFFF };
    if (explicit) {
      const vr = String.fromCharCode(u8[pos + 4], u8[pos + 5]);
      if (LONGVR.has(vr)) { if (pos + 12 > N) return null; const len = dv.getUint32(pos + 8, le); return { group: group, elem: elem, vr: vr, len: len, vpos: pos + 12, undef: len === 0xFFFFFFFF }; }
      return { group: group, elem: elem, vr: vr, len: dv.getUint16(pos + 6, le), vpos: pos + 8, undef: false };
    }
    const len = dv.getUint32(pos + 4, le);
    return { group: group, elem: elem, vr: null, len: len, vpos: pos + 8, undef: len === 0xFFFFFFFF };
  }
  // Walk a data set from pos to end. Identifiers are counted, wanted elements are decoded at the top level, everything else is skipped.
  // Sequences (defined or undefined length) are entered only to count identifiers. Returns the position after the data set.
  function walk(dv, u8, pos, end, explicit, le, depth, ctx, top) {
    if (depth > 24) return end;
    while (pos + 8 <= end) {
      const el = elementAt(dv, u8, pos, end, explicit, le);
      if (!el) return end;
      if (el.group === 0xFFFE) {                                   // delimiters
        if (el.elem === 0xE00D || el.elem === 0xE0DD) return pos + 8;
        if (el.elem === 0xE000) { pos = el.undef ? walk(dv, u8, pos + 8, end, explicit, le, depth + 1, ctx, false) : walk(dv, u8, pos + 8, Math.min(end, pos + 8 + el.len), explicit, le, depth + 1, ctx, false) && Math.min(end, pos + 8 + el.len); continue; }
        pos += 8; continue;
      }
      const key = hex4(el.group) + ',' + hex4(el.elem), odd = (el.group & 1) === 1;
      let vr = el.vr;
      if (!vr && !odd) vr = WANT[key] || null;
      const isPixel = el.group === 0x7FE0 && (el.elem === 0x0010 || el.elem === 0x0008 || el.elem === 0x0009);
      const looksSeq = vr === 'SQ' || (el.undef && !isPixel) || (!explicit && !el.undef && el.len >= 8 && el.vpos + 8 <= end && el.group !== 0x7FE0 && dv.getUint16(el.vpos, le) === 0xFFFE && dv.getUint16(el.vpos + 2, le) === 0xE000);
      if (!odd && (el.group === 0x0010 || IDENT.has(key))) {
        // only whether a value is there is looked at; the value itself is never decoded
        const empty = !el.undef && (el.len === 0 || (!looksSeq && el.vpos + el.len <= end && blank(u8, el.vpos, el.len)));
        if (!empty) ctx.ident++;
      }
      if (isPixel) {
        if (el.undef) { ctx.encap = true; return end; }
        if (top && el.elem === 0x0010) ctx.pix = { pos: el.vpos, len: Math.min(el.len, end - el.vpos) };
        else if (top) ctx.unsupportedPix = true;
        pos = el.vpos + el.len; continue;
      }
      if (looksSeq) {
        // a sequence: the items are walked only to look for identifiers
        const innerExplicit = explicit && vr !== 'UN';
        if (el.undef) pos = walk(dv, u8, el.vpos, end, innerExplicit, le, depth + 1, ctx, false);
        else { const e2 = Math.min(end, el.vpos + el.len); walk(dv, u8, el.vpos, e2, innerExplicit, le, depth + 1, ctx, false); pos = e2; }
        continue;
      }
      if (top && depth === 0 && WANT[key] && el.len > 0 && el.vpos + el.len <= end) {
        const t = vr || WANT[key]; let val;
        if (t === 'US') { val = []; for (let i = 0; i + 2 <= el.len; i += 2) val.push(dv.getUint16(el.vpos + i, le)); }
        else if (t === 'DS' || t === 'IS') val = nums(str(u8, el.vpos, el.len));
        else val = [str(u8, el.vpos, el.len).replace(/[\0 ]+$/, '').trim()];
        ctx.vals[key] = val;
      }
      if (el.vpos + el.len > end) return end;
      pos = el.vpos + el.len;
    }
    return pos;
  }

  // ---------- TIFF (baseline, uncompressed, one image) ----------
  function parseTiff(buf, name, o) {
    const u8 = new Uint8Array(buf), N = u8.length, dv = new DataView(buf);
    const le = u8[0] === 0x49;
    if (dv.getUint16(2, le) === 43) throw fail('BigTIFF files are not supported. Save the scan as an ordinary TIFF.');
    if (dv.getUint16(2, le) !== 42) throw fail('This is not a TIFF file.');
    let ifd = dv.getUint32(4, le);
    if (ifd + 2 > N) throw fail('This TIFF file is damaged (its directory is missing).');
    const n = dv.getUint16(ifd, le), T = {}, SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
    for (let i = 0; i < n; i++) {
      const p = ifd + 2 + 12 * i; if (p + 12 > N) throw fail('This TIFF file is damaged.');
      const tag = dv.getUint16(p, le), type = dv.getUint16(p + 2, le), count = dv.getUint32(p + 4, le), sz = (SIZE[type] || 1) * count;
      const at = sz <= 4 ? p + 8 : dv.getUint32(p + 8, le);
      if (at + sz > N || count > 1e7) continue;
      const vals = [];
      for (let k = 0; k < Math.min(count, 100000); k++) {
        if (type === 3 || type === 8) vals.push(dv.getUint16(at + 2 * k, le));
        else if (type === 4 || type === 9) vals.push(dv.getUint32(at + 4 * k, le));
        else if (type === 1 || type === 7 || type === 6) vals.push(u8[at + k]);
        else if (type === 5) vals.push(dv.getUint32(at + 8 * k, le) / (dv.getUint32(at + 8 * k + 4, le) || 1));
        else if (type === 2) { vals.push(String.fromCharCode(u8[at + k])); }
      }
      T[tag] = vals;
    }
    const g = (t, d) => (T[t] && T[t].length ? T[t][0] : d);
    const W = g(256), H = g(257), comp = g(259, 1), photo = g(262, 1), spp = g(277, 1), planar = g(284, 1);
    const bps = T[258] || [1], fmtSample = g(339, 1);
    if (!(W > 0 && H > 0)) throw fail('This TIFF file has no image size.');
    if (comp !== 1) throw fail('This TIFF is compressed (' + ({ 5: 'LZW', 7: 'JPEG', 8: 'deflate', 32946: 'deflate', 32773: 'PackBits', 3: 'CCITT', 4: 'CCITT' }[comp] || 'code ' + comp) + '). Only uncompressed TIFF can be read here. Save the scan again with compression turned off.');
    if (T[322] || T[324]) throw fail('This TIFF is tiled. Only TIFF stored in strips can be read here. Save the scan again as a plain (strip) TIFF.');
    const bits = bps[0];
    if (![8, 16, 32].includes(bits) || bps.some(b => b !== bits)) throw fail('TIFF samples of ' + bps.join(', ') + ' bits are not supported (8, 16 or 32 bits per channel).');
    if (photo === 3) throw fail('Palette-colour TIFF is not supported. Save the scan as grey or RGB.');
    if (spp !== 1 && spp < 3) throw fail('This TIFF has ' + spp + ' samples per pixel; only grey (1) and RGB (3 or 4) are supported.');
    const offs = T[273] || [], cnts = T[279] || [], rps = g(278, H);
    if (!offs.length) throw fail('This TIFF has no image strips.');
    const bw = bits / 8, need = W * H * spp * bw, cat = new Uint8Array(need); let at = 0;
    for (let s = 0; s < offs.length && at < need; s++) {
      const c = cnts[s] !== undefined ? cnts[s] : Math.min(rps * W * (planar === 1 ? spp : 1) * bw, need - at), take = Math.min(c, need - at);
      if (offs[s] + take > N) throw fail('This TIFF file is cut short.');
      cat.set(u8.subarray(offs[s], offs[s] + take), at); at += take;
    }
    if (at < need) throw fail('This TIFF file has less image data than its size says.');
    const cdv = new DataView(cat.buffer), signed = fmtSample === 2, flt = fmtSample === 3;
    const rd = bits === 8 ? (q => (signed ? cdv.getInt8(q) : cat[q])) : bits === 16 ? (q => (signed ? cdv.getInt16(q, le) : cdv.getUint16(q, le))) : (flt ? (q => cdv.getFloat32(q, le)) : (q => (signed ? cdv.getInt32(q, le) : cdv.getUint32(q, le))));
    const P = W * H, maxv = bits === 32 ? 4294967295 : Math.pow(2, bits) - 1;
    const res = { kind: 'image', name: name || 'tiff', width: W, height: H, data: null, spacing: null, meta: { format: 'TIFF', bits: bits, byteOrder: le ? 'little endian' : 'big endian', samples: spp, whiteIsZero: photo === 0, signed: signed, float: flt } };
    if (spp === 1) {
      const a = new Float32Array(P);
      for (let i = 0; i < P; i++) a[i] = rd(i * bw);
      if (photo === 0 && !flt) for (let i = 0; i < P; i++) a[i] = maxv - a[i];
      res.data = a;
    } else {
      const ch = { red: new Float32Array(P), green: new Float32Array(P), blue: new Float32Array(P) }, names = ['red', 'green', 'blue'];
      for (let c = 0; c < 3; c++) for (let i = 0; i < P; i++) ch[names[c]][i] = rd((planar === 2 ? c * P + i : i * spp + c) * bw);
      res.channels = ch; res.channel = 'red'; res.data = ch.red;
    }
    // pixel size from the resolution tags
    const xr = g(282), yr = g(283), ru = g(296, 2);
    if (xr > 0 && yr > 0 && (ru === 2 || ru === 3)) { const f = ru === 2 ? 25.4 : 10; res.spacing = [f / xr, f / yr]; res.meta.dpi = ru === 2 ? [xr, yr] : [xr * 2.54, yr * 2.54]; res.meta.spacingSource = 'TIFF resolution tags'; }
    return res;
  }

  // ---------- PNG and JPEG (8 bit, through the browser's own decoder) ----------
  imp.decoders.bitmap = async function (blob) {
    const bmp = await createImageBitmap(blob), w = bmp.width, hh = bmp.height;
    const can = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, hh) : Object.assign(document.createElement('canvas'), { width: w, height: hh });
    const c = can.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0);
    const d = c.getImageData(0, 0, w, hh); if (bmp.close) bmp.close();
    return { width: w, height: hh, rgba: d.data };
  };
  async function parseBitmap(buf, name, o, mime) {
    const u8 = new Uint8Array(buf);
    let dec;
    try { dec = await imp.decoders.bitmap(new Blob([buf], { type: mime })); } catch (e) { throw fail('The browser could not open this ' + (mime === 'image/png' ? 'PNG' : 'JPEG') + ' file.'); }
    const w = dec.width, hh = dec.height, P = w * hh;
    if (!(P > 0) || P > 80e6) throw fail('This image is too large to open here.');
    const R = new Float32Array(P), G = new Float32Array(P), B = new Float32Array(P); let grey = true;
    for (let i = 0; i < P; i++) { R[i] = dec.rgba[4 * i]; G[i] = dec.rgba[4 * i + 1]; B[i] = dec.rgba[4 * i + 2]; if (grey && (R[i] !== G[i] || R[i] !== B[i])) grey = false; }
    const res = { kind: 'image', name: name || 'image', width: w, height: hh, data: R, spacing: null, meta: { format: mime === 'image/png' ? 'PNG' : 'JPEG', bits: 8, note: 'Read through the browser at 8 bits per channel; a 16-bit PNG loses precision. Use TIFF for film scans.' } };
    if (!grey) { res.channels = { red: R, green: G, blue: B }; res.channel = 'red'; }
    // pixel size, where the file states one
    try {
      if (mime === 'image/png') {
        let p = 8; while (p + 12 <= u8.length) { const len = (u8[p] << 24 | u8[p + 1] << 16 | u8[p + 2] << 8 | u8[p + 3]) >>> 0, t = str(u8, p + 4, 4); if (t === 'pHYs') { const dvv = new DataView(buf, p + 8, 9), px = dvv.getUint32(0), py = dvv.getUint32(4); if (dvv.getUint8(8) === 1 && px > 0 && py > 0) { res.spacing = [1000 / px, 1000 / py]; res.meta.spacingSource = 'PNG pHYs'; } break; } if (t === 'IDAT') break; p += 12 + len; }
      } else if (u8[2] === 0xFF && u8[3] === 0xE0 && str(u8, 6, 4) === 'JFIF') {
        const unit = u8[13], dx = (u8[14] << 8) | u8[15], dy = (u8[16] << 8) | u8[17];
        if ((unit === 1 || unit === 2) && dx > 1 && dy > 1) { const f = unit === 1 ? 25.4 : 10; res.spacing = [f / dx, f / dy]; res.meta.spacingSource = 'JPEG density'; }
      }
    } catch (e) { /* no pixel size */ }
    return res;
  }

  // ---------- the front door ----------
  async function readBuffer(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(fail('The file could not be read.')); r.readAsArrayBuffer(file); });
  }
  function sniff(u8) {
    if (u8.length > 132 && u8[128] === 0x44 && u8[129] === 0x49 && u8[130] === 0x43 && u8[131] === 0x4D) return 'dicom';
    if (u8.length > 8 && ((u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 42 && u8[3] === 0) || (u8[0] === 0x4D && u8[1] === 0x4D && u8[2] === 0 && u8[3] === 42) || (u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 43) || (u8[0] === 0x4D && u8[1] === 0x4D && u8[3] === 43))) return 'tiff';
    if (u8.length > 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'png';
    if (u8.length > 4 && u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'jpeg';
    // a DICOM data set with no preamble starts with group 0008 (or 0002), little endian
    if (u8.length > 16 && (u8[0] === 0x08 || u8[0] === 0x02) && u8[1] === 0 && (u8[3] === 0 || (u8[4] >= 65 && u8[4] <= 90 && u8[5] >= 65 && u8[5] <= 90))) return 'dicom';
    let bin = 0; const n = Math.min(u8.length, 4000);
    for (let i = 0; i < n; i++) { const c = u8[i]; if (c === 0 || (c < 9) || (c > 13 && c < 32 && c !== 27)) bin++; }
    return bin > n * 0.02 ? 'binary' : 'text';
  }
  const acceptOf = a => (Array.isArray(a) && a.length ? a : ['table', 'image', 'dose']);
  const KINDS = { table: 'a table of numbers', image: 'an image', dose: 'a dose grid' };
  function checkKind(res, acc) {
    if (acc.indexOf(res.kind) >= 0) return res;
    if (res.kind === 'dose' && acc.indexOf('image') >= 0 && res.nz === 1) return { kind: 'image', name: res.name, width: res.nx, height: res.ny, data: res.data, spacing: [res.spacing[0], res.spacing[1]], meta: Object.assign({}, res.meta, { fromDose: true }), privacy: res.privacy };
    if (res.kind === 'table' && acc.indexOf('dose') >= 0) { try { return imp.gridFromTable(res, 'dose'); } catch (e) { /* fall through */ } }
    if (res.kind === 'table' && acc.indexOf('image') >= 0) { try { return imp.gridFromTable(res, 'image'); } catch (e) { /* fall through */ } }
    throw fail('This file is ' + KINDS[res.kind] + ', but this page needs ' + acc.map(k => KINDS[k]).join(' or ') + '.');
  }
  // fileOrText: a File or Blob, an ArrayBuffer or typed array, or a string (a table). Returns a Promise of a result.
  imp.parse = async function (src, accept, o) {
    o = o || {}; const acc = acceptOf(accept);
    let res;
    if (typeof src === 'string') {
      if (src.length > imp.MAX_BYTES) throw fail('That is larger than the 50 MB limit.');
      res = imp.parseTable(src, o.name || 'pasted table', o);
      res.fromText = true;
      if (acc.indexOf('table') < 0) { res = checkKind(res, acc); }
      return res;
    }
    let buf, name = o.name || (src && src.name) || 'file';
    if (src instanceof ArrayBuffer) buf = src;
    else if (ArrayBuffer.isView(src)) buf = src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength);
    else if (src && (src.arrayBuffer || typeof Blob !== 'undefined' && src instanceof Blob)) {
      if (src.size > imp.MAX_BYTES) throw fail('This file is ' + (src.size / 1048576).toFixed(0) + ' MB. The limit is 50 MB. Crop or reduce the image, or save a smaller copy.');
      buf = await readBuffer(src);
    } else throw fail('Nothing to read.');
    if (buf.byteLength > imp.MAX_BYTES) throw fail('This file is larger than the 50 MB limit.');
    if (!buf.byteLength) throw fail('This file is empty.');
    const u8 = new Uint8Array(buf), kind = sniff(u8);
    if (kind === 'dicom') res = parseDicom(buf, name, o);
    else if (kind === 'tiff') res = parseTiff(buf, name, o);
    else if (kind === 'png') res = await parseBitmap(buf, name, o, 'image/png');
    else if (kind === 'jpeg') res = await parseBitmap(buf, name, o, 'image/jpeg');
    else if (kind === 'text') {
      let text; try { text = new TextDecoder('utf-8').decode(u8); } catch (e) { text = str(u8, 0, u8.length); }
      res = imp.parseTable(text, name, o);
    } else throw fail('This file type is not recognised. Supported: text tables (CSV, TSV and similar), DICOM, TIFF, PNG and JPEG.');
    return checkKind(res, acc);
  };

  // ---------- helpers for callers ----------
  // The image with one colour channel chosen (red, green, blue or mean). A grey image comes back unchanged.
  imp.channel = function (r, name) {
    if (!r || !r.channels) return r;
    const c = r.channels;
    const data = name === 'mean' ? Float32Array.from(c.red, (v, i) => (v + c.green[i] + c.blue[i]) / 3) : (c[name] || c.red);
    return Object.assign({}, r, { data: data, channel: c[name] || name === 'mean' ? name : 'red' });
  };
  // Paints an image result on a canvas between lo and hi, scaled down to fit maxW by maxH. Returns the scale used.
  imp.toCanvas = function (r, can, o) {
    o = o || {};
    const W = r.width || r.nx, H = r.height || r.ny, d = r.data, off = r.nz > 1 ? (o.slice || 0) * W * H : 0;
    const k = Math.min(1, (o.maxW || 320) / W, (o.maxH || 240) / H), w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k));
    can.width = w; can.height = hh;
    let lo = o.lo, hi = o.hi;
    if (lo === undefined || hi === undefined) { const l = imp.levels(r); lo = lo === undefined ? l.lo : lo; hi = hi === undefined ? l.hi : hi; }
    const c = can.getContext('2d'); if (!c) return k;
    const id = c.createImageData(w, hh), px = id.data, span = hi - lo || 1;
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
      const sx = Math.min(W - 1, Math.floor(i / k)), sy = Math.min(H - 1, Math.floor(j / k));
      let t = (d[off + sy * W + sx] - lo) / span; t = t < 0 ? 0 : t > 1 ? 1 : t; if (o.invert) t = 1 - t;
      const g = Math.round(255 * t), q = 4 * (j * w + i); px[q] = g; px[q + 1] = g; px[q + 2] = g; px[q + 3] = 255;
    }
    c.putImageData(id, 0, 0);
    return k;
  };
  imp.levels = function (r) {
    const d = r.data, step = Math.max(1, Math.floor(d.length / 8000)), s = [];
    for (let i = 0; i < d.length; i += step) if (isFinite(d[i])) s.push(d[i]);
    s.sort((a, b) => a - b);
    if (!s.length) return { lo: 0, hi: 1, min: 0, max: 1 };
    return { lo: s[Math.floor(0.01 * (s.length - 1))], hi: s[Math.floor(0.99 * (s.length - 1))], min: s[0], max: s[s.length - 1] };
  };
  // The tools take images in mm at one plane. This returns { w, h, px, data } for the QA functions, or null when the pixel size is unknown.
  imp.asSquare = function (r, px) {
    const sp = r.spacing; let p = px || (sp ? (sp[0] + sp[1]) / 2 : 0);
    if (!(p > 0)) return null;
    if (sp && Math.abs(sp[0] - sp[1]) > 0.02 * p && !px) {
      // non-square pixels: resample to square ones by bilinear interpolation
      const dx = sp[0], dy = sp[1], q = Math.min(dx, dy), w = Math.round(r.width * dx / q), hh = Math.round(r.height * dy / q), out = new Float32Array(w * hh);
      for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
        const fx = Math.min(r.width - 1.001, Math.max(0, (i + 0.5) * q / dx - 0.5)), fy = Math.min(r.height - 1.001, Math.max(0, (j + 0.5) * q / dy - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), a = fx - x0, b = fy - y0, k = y0 * r.width + x0, D = r.data;
        out[j * w + i] = (1 - b) * ((1 - a) * D[k] + a * D[k + 1]) + b * ((1 - a) * D[k + r.width] + a * D[k + r.width + 1]);
      }
      return { w: w, h: hh, px: q, data: out };
    }
    return { w: r.width, h: r.height, px: p, data: r.data };
  };

  // ---------- keeping the trainee's data for a view ----------
  const KEEP = 'owndata', MAXKEEP = 600000;
  function pack(r) { return JSON.stringify(r, (k, v) => (v && v.buffer instanceof ArrayBuffer && !Array.isArray(v) && typeof v.length === 'number' ? { __f32: Array.from(v, x => +x.toPrecision(7)) } : v)); }
  function unpack(s) { return JSON.parse(s, (k, v) => (v && v.__f32 ? Float32Array.from(v.__f32) : v)); }
  imp.remember = function (key, res, keep) {
    imp.mem[key] = res;
    if (keep === undefined) return true;
    const all = Object.assign({}, BL.store.get(KEEP, {}));
    if (!keep) { delete all[key]; BL.store.set(KEEP, all); return true; }
    const size = (res.data ? res.data.length : 0) + (res.rows ? res.rows.length * (res.columns || []).length : 0);
    if (size > MAXKEEP) { BL.toast('That is too large to keep on this device. It stays until you leave the page.'); return false; }
    try { all[key] = pack(res); BL.store.set(KEEP, all); } catch (e) { return false; }
    return true;
  };
  imp.recall = function (key) {
    if (imp.mem[key]) return imp.mem[key];
    const all = BL.store.get(KEEP, {});
    if (all[key]) { try { imp.mem[key] = unpack(all[key]); return imp.mem[key]; } catch (e) { return null; } }
    return null;
  };
  imp.has = key => !!imp.recall(key);
  imp.forget = function (key) {
    delete imp.mem[key];
    const all = Object.assign({}, BL.store.get(KEEP, {})); if (key in all) { delete all[key]; BL.store.set(KEEP, all); }
  };
  imp.forgetAll = function () { imp.mem = {}; BL.store.set(KEEP, {}); };
  // what is kept on this device: [{ key, chars }]. The progress file leaves it out unless the trainee asks for it (about.js, OWN_PARTS).
  imp.kept = function () { const all = BL.store.get(KEEP, {}) || {}; return Object.keys(all).map(k => ({ key: k, chars: String(all[k] || '').length })); };
  imp.clearButton = (key, onClear) => h('button', { class: 'btn small quiet', type: 'button', id: 'imp-clear-' + key, text: 'Clear my data', title: 'Remove the data you loaded here from this page and from this device', on: { click: () => { imp.forget(key); if (onClear) onClear(); BL.toast('Your data was cleared.'); } } });

  // ---------- dialog and drop zone ----------
  BL.addStyle('imp', '.imp-overlay{position:fixed;inset:0;z-index:60;background:var(--overlay,rgba(10,14,20,.55));display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:4vh 12px}' +
    '.imp-dlg{background:var(--surface);color:var(--ink);border:1px solid var(--line-2);border-radius:var(--r-l,var(--r));max-width:760px;width:100%;box-shadow:var(--e3,0 12px 40px rgba(0,0,0,.35))}' +
    '.imp-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line)}.imp-head h3{margin:0}' +
    '.imp-body{padding:14px 16px;display:flex;flex-direction:column;gap:12px}.imp-foot{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid var(--line)}' +
    '.imp-drop{border:2px dashed var(--line-2);border-radius:var(--r);padding:18px 14px;text-align:center;cursor:pointer;background:var(--well);color:var(--ink-2)}' +
    '.imp-drop:hover,.imp-drop.over,.imp-drop:focus-visible{border-color:var(--accent);background:var(--tint);outline:none}' +
    '.imp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.imp-prev canvas{max-width:100%;border:1px solid var(--line-2);background:#000;image-rendering:pixelated}' +
    '.imp-map{display:grid;grid-template-columns:minmax(90px,1fr) 2fr 1fr;gap:8px;align-items:center}.imp-err{color:var(--bad)}');
  const acceptWords = acc => acc.map(k => ({ table: 'a table (CSV, TSV, pasted text)', image: 'an image (DICOM, TIFF, PNG, JPEG)', dose: 'a dose plane (DICOM RT Dose, or a table)' }[k])).join('; ');

  function sizeText(r) {
    if (r.kind === 'table') return r.rows.length + ' rows × ' + r.columns.length + ' columns';
    if (r.kind === 'image') return r.width + ' × ' + r.height + ' pixels' + (r.nFrames > 1 ? ', ' + r.nFrames + ' frames' : '');
    return r.nx + ' × ' + r.ny + (r.nz > 1 ? ' × ' + r.nz : '') + ' points';
  }
  const num3 = x => (isFinite(x) ? Number(x).toPrecision(4).replace(/\.?0+$/, '') : '–');

  // The preview and the settings for one result. Returns { el, finish() -> result | throws }
  function previewFor(res, o, onChange) {
    const box = h('div', { class: 'stack imp-prev' }), st = { res: res, o: o };
    const info = h('p', { class: 'small', id: 'imp-info' });
    box.appendChild(info);
    if (res.kind === 'table') {
      const head = h('tr', null, res.columns.map(c => h('th', { text: c.name + (c.unit ? ' (' + c.unit + ')' : '') })));
      const rows = res.rows.slice(0, 8).map(r => h('tr', null, r.map(v => h('td', { class: typeof v === 'number' ? 'n' : null, text: typeof v === 'number' ? (isNaN(v) ? '' : num3(v)) : String(v) }))));
      info.textContent = sizeText(res) + '; delimiter: ' + res.meta.delimiter + '; ' + (res.meta.header ? 'first row used as the column names' : 'no header row found') + (res.meta.decimalComma ? '; decimal commas read as points' : '') + '.';
      box.appendChild(h('div', { class: 'scroll-x' }, h('table', { class: 'tbl', id: 'imp-table' }, h('thead', null, head), h('tbody', null, rows))));
      const hdr = h('input', { type: 'checkbox', id: 'imp-header' }); hdr.checked = !!res.meta.header;
      hdr.addEventListener('change', () => onChange({ header: hdr.checked }));
      box.appendChild(h('label', { class: 'check' }, hdr, 'The first row holds the column names'));
      // column mapping
      st.map = {};
      if (o.columns && o.columns.length) {
        const g = h('div', { class: 'stack', id: 'imp-mapping' });
        g.appendChild(h('p', { class: 'small muted', text: 'Say which column is which, and in what unit it is. The program converts to the unit it uses.' }));
        for (const role of o.columns) {
          const sel = h('select', { class: 'input', id: 'imp-map-' + role.id, 'aria-label': role.label + ' column' }, h('option', { value: '-1', text: role.required === false ? '(none)' : '(choose)' }), res.columns.map((c, i) => h('option', { value: String(i), text: c.name + (c.unit ? ' (' + c.unit + ')' : '') })));
          let guess = -1;
          const rx = role.match ? role.match : new RegExp(role.label.split(' ')[0].replace(/[^a-z0-9]/gi, ''), 'i');
          res.columns.forEach((c, i) => { if (guess < 0 && rx.test(c.name)) guess = i; });
          if (guess < 0 && role.index !== undefined && role.index < res.columns.length) guess = role.index;
          sel.value = String(guess);
          const row = h('div', { class: 'imp-map' }, h('label', { for: 'imp-map-' + role.id, text: role.label }), sel);
          let usel = null;
          if (role.units && role.units.length) {
            usel = h('select', { class: 'input', id: 'imp-unit-' + role.id, 'aria-label': role.label + ' unit' }, role.units.map(u => h('option', { value: u[0], text: u[0] })));
            const setUnit = () => { const ci = +sel.value, hu = ci >= 0 ? res.columns[ci].unit.toLowerCase() : ''; const m = role.units.find(u => u[0].toLowerCase() === hu); usel.value = m ? m[0] : role.units[0][0]; };
            setUnit(); sel.addEventListener('change', setUnit); row.appendChild(usel);
          } else row.appendChild(h('span'));
          g.appendChild(row); st.map[role.id] = { sel: sel, usel: usel, role: role };
        }
        box.appendChild(g);
      }
      st.finish = () => {
        const out = Object.assign({}, res); out.map = {};
        for (const id of Object.keys(st.map)) {
          const m = st.map[id], ci = +m.sel.value;
          if (ci < 0) { if (m.role.required !== false) throw fail('Choose the ' + m.role.label.toLowerCase() + ' column.'); continue; }
          const unit = m.usel ? m.usel.value : '', factor = m.role.units && m.usel ? (m.role.units.find(u => u[0] === unit) || [0, 1])[1] : 1;
          const values = res.rows.map(r => (typeof r[ci] === 'number' ? r[ci] * factor : r[ci]));
          out.map[id] = { index: ci, name: res.columns[ci].name, unit: m.role.units ? m.role.units[0][0] : res.columns[ci].unit, from: unit, values: values };
        }
        return out;
      };
    } else {
      const is = res.kind === 'image', W = is ? res.width : res.nx, H = is ? res.height : res.ny;
      const can = h('canvas', { id: 'imp-canvas', role: 'img', 'aria-label': 'Preview of the loaded ' + (is ? 'image' : 'dose plane') });
      const lv = imp.levels(res), win = { lo: lv.lo, hi: lv.hi };
      const redraw = () => imp.toCanvas(res, can, { lo: win.lo, hi: win.hi, maxW: 360, maxH: 280, invert: st.invert, slice: st.slice || 0 });
      st.invert = !!(res.meta && res.meta.monochrome1);
      const ctl = h('div', { class: 'imp-grid' });
      const rng = (id, label, v0, k) => {
        const span = (lv.max - lv.min) || 1, el = h('input', { type: 'range', id: id, min: String(lv.min), max: String(lv.max), step: String(span / 500), value: String(v0), 'aria-label': label });
        el.value = String(v0); el.addEventListener('input', () => { win[k] = +el.value; redraw(); });
        return BL.field(label, el, id);
      };
      ctl.appendChild(rng('imp-lo', 'Window: black level', win.lo, 'lo')); ctl.appendChild(rng('imp-hi', 'Window: white level', win.hi, 'hi'));
      const inv = h('input', { type: 'checkbox', id: 'imp-invert' }); inv.checked = st.invert; inv.addEventListener('change', () => { st.invert = inv.checked; redraw(); });
      ctl.appendChild(h('label', { class: 'check' }, inv, 'Show inverted'));
      if (res.nz > 1) {
        const sl = h('input', { type: 'range', id: 'imp-slice', min: '0', max: String(res.nz - 1), step: '1', value: String(Math.floor(res.nz / 2)), 'aria-label': 'Slice' }); st.slice = Math.floor(res.nz / 2);
        sl.addEventListener('input', () => { st.slice = +sl.value; redraw(); }); ctl.appendChild(BL.field('Slice (of ' + res.nz + ')', sl, 'imp-slice'));
      }
      let chSel = null;
      if (res.channels) {
        chSel = h('select', { class: 'input', id: 'imp-channel', 'aria-label': 'Colour channel' }, ['red', 'green', 'blue', 'mean'].map(c => h('option', { value: c, text: c })));
        chSel.value = res.channel || 'red';
        chSel.addEventListener('change', () => { const r2 = imp.channel(res, chSel.value); res.data = r2.data; res.channel = chSel.value; const l = imp.levels(res); win.lo = l.lo; win.hi = l.hi; redraw(); });
        ctl.appendChild(BL.field('Colour channel (radiochromic film usually uses red)', chSel, 'imp-channel'));
      }
      box.appendChild(can);
      let edited = false;
      const pxi = h('input', { class: 'input num', id: 'imp-px', type: 'number', min: '0.001', step: 'any', placeholder: 'mm' });
      if (res.spacing) pxi.value = num3((res.spacing[0] + res.spacing[1]) / 2);
      const dpi = h('input', { class: 'input num', id: 'imp-dpi', type: 'number', min: '1', step: 'any', placeholder: 'dpi' });
      if (res.meta && res.meta.dpi) dpi.value = num3(res.meta.dpi[0]);
      pxi.addEventListener('input', () => { edited = true; });
      dpi.addEventListener('change', () => { const v = parseFloat(dpi.value); if (v > 0) { pxi.value = num3(25.4 / v); edited = true; } });
      const spRow = h('div', { class: 'imp-grid' }, BL.field('Pixel size (mm)' + (res.meta && res.meta.fromTable ? '' : ''), pxi, 'imp-px'), res.meta && res.meta.format !== 'DICOM' ? BL.field('or dots per inch', dpi, 'imp-dpi') : null);
      let unitSel = null;
      if (!is && res.meta && res.meta.fromTable) { unitSel = h('select', { class: 'input', id: 'imp-dunit', 'aria-label': 'Dose unit' }, [['Gy', 'Gy'], ['cGy', 'cGy'], ['mGy', 'mGy'], ['rel', 'relative (as given)']].map(u => h('option', { value: u[0], text: u[1] }))); spRow.appendChild(BL.field('Dose unit in the table', unitSel, 'imp-dunit')); }
      box.appendChild(ctl); box.appendChild(spRow);
      const m = res.meta || {}, bits = [];
      bits.push(sizeText(res)); if (m.format) bits.push(m.format); if (m.modality) bits.push('modality ' + m.modality);
      if (res.spacing) bits.push('pixel size ' + num3(res.spacing[0]) + ' × ' + num3(res.spacing[1]) + ' mm' + (m.spacingPlane ? ' (' + m.spacingPlane + ')' : '') + (m.spacingSource ? ', from ' + m.spacingSource : '')); else bits.push('no pixel size in the file: enter one');
      if (m.gantry !== null && m.gantry !== undefined) bits.push('gantry ' + num3(m.gantry) + '°, collimator ' + num3(m.collimator) + '°, couch ' + num3(m.couch) + '°');
      if (m.monochrome1) bits.push('MONOCHROME1 (shown inverted)');
      if (m.relative) bits.push('relative dose'); else if (res.kind === 'dose') bits.push('maximum ' + num3(lv.max) + ' ' + (m.fromTable ? '(table units)' : 'Gy'));
      if (m.note) bits.push(m.note);
      info.textContent = bits.join('; ') + '.';
      st.finish = () => {
        const out = Object.assign({}, res); out.meta = Object.assign({}, res.meta); const v = parseFloat(pxi.value);
        if (edited && v > 0) { out.spacing = is ? [v, v] : [v, v, res.spacing[2] || 1]; out.meta.spacingSource = 'entered'; }
        if (res.channels) { const c = imp.channel(res, chSel.value); out.data = c.data; out.channel = chSel.value; }
        if (st.invert && m.monochrome1) out.meta.invertedOnLoad = false;
        if (unitSel && !is) { const f = { Gy: 1, cGy: 0.01, mGy: 0.001, rel: 1 }[unitSel.value]; out.data = Float32Array.from(res.data, x => x * f); out.meta.doseUnitGiven = unitSel.value; if (unitSel.value === 'rel') out.meta.relative = true; }
        if (!is && !(out.spacing[0] > 0)) throw fail('Enter the grid spacing in millimetres.');
        return out;
      };
      redraw();
    }
    st.el = box;
    return st;
  }

  // open(opts): the dialog
  imp.open = function (opts) {
    opts = opts || {};
    const acc = acceptOf(opts.accept), prevFocus = document.activeElement;
    const state = { res: null, prev: null, name: null, src: null, busy: false };
    // the error and the identifier notice are said through the one announcer (BL.ui.announce), not live regions of their own
    const err = h('p', { class: 'imp-err small', id: 'imp-error', hidden: true }), notice = h('div', { class: 'callout warn', id: 'imp-notice', hidden: true });
    const say = t => { try { if (t && BL.ui && BL.ui.announce) BL.ui.announce(t); } catch (e) { /* the text is on the page */ } };
    const previewBox = h('div', { id: 'imp-preview' });
    const fileIn = h('input', { type: 'file', id: 'imp-file', hidden: true, tabindex: '-1', accept: (acc.indexOf('table') >= 0 ? '.csv,.tsv,.txt,.dat,.asc,.prn,text/*,' : '') + '.dcm,.tif,.tiff,.png,.jpg,.jpeg,image/*,application/dicom' });
    const drop = h('div', { class: 'imp-drop', id: 'imp-drop', role: 'button', tabindex: '0', 'aria-label': 'Choose a file, or drop one here' }, h('b', { text: 'Drop a file here, or press Enter to choose one' }), h('div', { class: 'small', text: 'Accepts ' + acceptWords(acc) + '. Up to 50 MB.' }));
    const paste = acc.indexOf('table') >= 0 || acc.indexOf('dose') >= 0 || acc.indexOf('image') >= 0 ? h('textarea', { class: 'input', id: 'imp-paste', rows: '5', placeholder: 'Or paste a table here: columns separated by commas, tabs, semicolons or spaces. Header and decimal commas are fine.', 'aria-label': 'Paste a table' }) : null;
    // Use stays a Tab stop with its name while there is nothing to use (aria-disabled, never disabled), so the focus is not lost
    const useBtn = h('button', { class: 'btn primary', type: 'button', id: 'imp-use', text: 'Use this data', 'aria-disabled': 'true', 'aria-describedby': 'imp-error' });
    const setUse = on => useBtn.setAttribute('aria-disabled', on ? 'false' : 'true');
    const keep = h('input', { type: 'checkbox', id: 'imp-keep' });
    const dlg = h('div', { class: 'imp-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'imp-title', id: 'imp-dialog' });
    const overlay = h('div', { class: 'imp-overlay' }, dlg);
    let offLayer = null;
    function close() { document.removeEventListener('keydown', onKey, true); if (offLayer) { offLayer(); offLayer = null; } if (overlay.parentNode) overlay.parentNode.removeChild(overlay); if (imp.current && imp.current.overlay === overlay) imp.current = null; try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (e) { /* ok */ } }
    function onKey(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
      if (ev.key === 'Tab') {                                               // keep the focus inside the dialog
        const items = Array.prototype.slice.call(dlg.querySelectorAll('button, input, select, textarea, [tabindex]')).filter(e => !e.disabled && !e.hidden && e.getAttribute('tabindex') !== '-1' && e.getAttribute('type') !== 'file');
        if (!items.length) return;
        const a = items[0], z = items[items.length - 1];
        if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); }
      }
    }
    const setErr = m => { err.textContent = m || ''; err.hidden = !m; if (m) say(m); };
    function show(res, popts) {
      state.res = res; BL.clear(previewBox); setErr('');
      const priv = res.privacy && res.privacy.identifiers;
      notice.hidden = !priv; notice.textContent = priv ? imp.IDENTIFIER_NOTICE : '';
      if (priv) say(imp.IDENTIFIER_NOTICE);
      state.prev = previewFor(res, Object.assign({}, opts, popts || {}), o2 => { if (state.src) load(state.src, state.name, o2); });
      previewBox.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Preview: ' + res.name }), state.prev.el));
      setUse(true);
      if (!priv) say('Preview ready: ' + res.name + '. Use this data is at the foot of the window.');
    }
    async function load(src, name, popts) {
      setErr(''); setUse(false); state.busy = true;
      try {
        const res = await imp.parse(src, acc, Object.assign({ name: name }, popts || {}));
        state.src = src; state.name = name;
        show(res, popts);
      } catch (e) { BL.clear(previewBox); notice.hidden = true; state.res = null; setErr(e && e.message ? e.message : 'This file could not be read.'); }
      state.busy = false;
    }
    state.load = load;
    function takeFiles(list) {
      const f = list && list[0]; if (!f) return Promise.resolve();
      return load(f, f.name);
    }
    drop.addEventListener('click', () => fileIn.click());
    drop.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fileIn.click(); } });
    drop.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', ev => { ev.preventDefault(); drop.classList.remove('over'); state.last = takeFiles(ev.dataTransfer && ev.dataTransfer.files); });
    fileIn.addEventListener('change', () => { state.last = takeFiles(fileIn.files); });
    const pasteGo = h('button', { class: 'btn small', type: 'button', id: 'imp-paste-go', text: 'Read the pasted table', on: { click: () => { const t = paste.value; if (!t.trim()) { setErr('Paste some numbers first.'); return; } state.last = load(t, 'pasted table'); } } });
    const sampleBtn = typeof opts.sample === 'function' ? h('button', { class: 'btn small', type: 'button', id: 'imp-sample', text: 'Load a sample', on: { click: () => {
      let s; try { s = opts.sample(); } catch (e) { setErr('The sample could not be made.'); return; }
      if (s && s.kind) { if (acc.indexOf(s.kind) < 0 && !(s.kind === 'dose' && acc.indexOf('image') >= 0)) { setErr('The sample is not a kind this page takes.'); return; } state.src = null; show(s, { sample: true }); } else if (typeof s === 'string') state.last = load(s, 'sample table'); else setErr('The sample could not be made.');
    } } }) : null;
    useBtn.addEventListener('click', () => {
      if (useBtn.getAttribute('aria-disabled') === 'true' || !state.prev) { setErr(state.busy ? 'Still reading the data. Use it once the preview shows.' : 'Choose a file, paste a table or load a sample first.'); return; }
      let out; try { out = state.prev.finish(); } catch (e) { setErr(e.message); return; }
      out.keep = keep.checked; out.fromSample = !!(state.res && state.res.fromSample);
      const cb = opts.onData; close();
      if (cb) { try { cb(out); } catch (e) { console.error(e); BL.toast('Something went wrong using that data: ' + e.message, { kind: 'problem' }); } }
    });
    dlg.appendChild(h('div', { class: 'imp-head' }, h('h3', { id: 'imp-title', text: opts.title || 'Use your own data' }), h('button', { class: 'btn small quiet', type: 'button', id: 'imp-close', text: 'Close', 'aria-label': 'Close this window', on: { click: close } })));
    dlg.appendChild(h('div', { class: 'imp-body' },
      opts.help ? h('p', { class: 'prose small', id: 'imp-help', text: opts.help }) : null,
      drop, fileIn, paste, paste ? h('div', { class: 'row' }, pasteGo, sampleBtn) : (sampleBtn ? h('div', { class: 'row' }, sampleBtn) : null),
      err, notice, previewBox, h('label', { class: 'check' }, keep, 'Keep this data on this device (otherwise it is forgotten when you leave the page). Kept data is not put into a progress file unless you tick the box for it on the progress file page.'), imp.privacyNote()));
    dlg.appendChild(h('div', { class: 'imp-foot' }, h('button', { class: 'btn quiet', type: 'button', id: 'imp-cancel', text: 'Cancel', on: { click: close } }), useBtn));
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey, true);
    // the window belongs to the page that opened it: a change of page (a link, Back, a key) closes it, like every other layer
    if (BL.ui && BL.ui.layers) offLayer = BL.ui.layers.push(overlay, { kind: 'dialog', close: close });
    try { drop.focus(); } catch (e) { /* ok */ }
    imp.current = { overlay: overlay, state: state, close: close, drop: drop, file: fileIn, paste: paste, use: useBtn, load: load };
    return imp.current;
  };

  // an inline drop target
  imp.dropZone = function (el, opts) {
    opts = opts || {}; const acc = acceptOf(opts.accept);
    el.classList.add('imp-drop'); el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', opts.label || 'Choose a file, or drop one here');
    if (!el.firstChild) { el.appendChild(h('b', { text: opts.hint || 'Drop a file here, or press Enter to choose one' })); el.appendChild(h('div', { class: 'small', text: 'Accepts ' + acceptWords(acc) + '. It stays in your browser.' })); }
    const fileIn = h('input', { type: 'file', hidden: true, tabindex: '-1', multiple: opts.multiple !== false && acc.indexOf('image') >= 0, accept: '.csv,.tsv,.txt,.dcm,.tif,.tiff,.png,.jpg,.jpeg,image/*,text/*' });
    el.appendChild(fileIn);
    const take = async list => {
      const files = Array.prototype.slice.call(list || []);
      for (const f of files) {
        try { const res = await imp.parse(f, acc, { name: f.name }); if (opts.onData) opts.onData(res); }
        catch (e) { if (opts.onError) opts.onError(e); else BL.toast(e && e.message ? e : 'That file could not be read.', { kind: 'problem' }); }
      }
    };
    el.addEventListener('click', ev => { if (ev.target !== fileIn) fileIn.click(); });
    el.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fileIn.click(); } });
    el.addEventListener('dragover', ev => { ev.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', ev => { ev.preventDefault(); el.classList.remove('over'); el._last = take(ev.dataTransfer && ev.dataTransfer.files); });
    fileIn.addEventListener('change', () => { el._last = take(fileIn.files); });
    return { input: fileIn };
  };
})();
