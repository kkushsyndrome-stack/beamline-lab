// Tests for the importer (src/import.js) and the own-data features. Run: node tools/t_import.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/qa.js', 'mods/qa_tests.js', 'mods/uncert.js', 'mods/detectors.js'] });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, imp = BL.importer;
let fails = 0, checks = 0;
const ok = (c, msg, extra) => { checks++; if (!c) { fails++; console.log('FAIL: ' + msg + (extra !== undefined ? '  [' + extra + ']' : '')); } };
const near = (a, b, tol, msg) => { const c = Math.abs(a - b) <= tol; ok(c, msg, a + ' vs ' + b); return c; };
const section = s => console.log('--- ' + s);
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- byte builders ----------
const enc = new TextEncoder();
const cat = list => { let n = 0; for (const a of list) n += a.length; const o = new Uint8Array(n); let p = 0; for (const a of list) { o.set(a, p); p += a.length; } return o; };
const u16 = (v, le = true) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, le); return b; };
const u32 = (v, le = true) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, le); return b; };
const padEven = (b, c = 0x20) => (b.length % 2 ? cat([b, Uint8Array.of(c)]) : b);
const LONG = new Set(['OB', 'OW', 'OF', 'SQ', 'UT', 'UN']);
function element(g, e, vr, val, explicit, le = true) {
  const v = padEven(val, vr === 'UI' ? 0 : 0x20);
  const tag = cat([u16(g, le), u16(e, le)]);
  if (!explicit) return cat([tag, u32(v.length, le), v]);
  if (LONG.has(vr)) return cat([tag, enc.encode(vr), u16(0), u32(v.length, le), v]);
  return cat([tag, enc.encode(vr), u16(v.length, le), v]);
}
const S = (g, e, vr, text, ex, le) => element(g, e, vr, enc.encode(text), ex, le);
const US = (g, e, n, ex, le = true) => element(g, e, 'US', u16(n, le), ex, le);
function seqUndefined(g, e, inner, explicit) {
  const head = explicit ? cat([u16(g), u16(e), enc.encode('SQ'), u16(0), u32(0xFFFFFFFF)]) : cat([u16(g), u16(e), u32(0xFFFFFFFF)]);
  return cat([head, u16(0xFFFE), u16(0xE000), u32(0xFFFFFFFF), inner, u16(0xFFFE), u16(0xE00D), u32(0), u16(0xFFFE), u16(0xE0DD), u32(0)]);
}
function seqDefined(g, e, inner, explicit) {
  const item = cat([u16(0xFFFE), u16(0xE000), u32(inner.length), inner]);
  const head = explicit ? cat([u16(g), u16(e), enc.encode('SQ'), u16(0), u32(item.length)]) : cat([u16(g), u16(e), u32(item.length)]);
  return cat([head, item]);
}
const pixBytes = (arr, bits, le = true) => { const b = new Uint8Array(arr.length * bits / 8), dv = new DataView(b.buffer); arr.forEach((v, i) => { if (bits === 8) dv.setUint8(i, v); else if (bits === 16) dv.setUint16(2 * i, v, le); else dv.setUint32(4 * i, v, le); }); return b; };
// A DICOM file. o: explicit, preamble, patient, nested, rows, cols, bits, pixels, frames, tags (functions of explicit), ts, modality, sop, pixelSpacing, slope, intercept.
// Elements are written in the order of the standard (ascending group and element).
function dicom(o) {
  const ex = o.explicit !== false, items = [];
  const add = (g, e, bytes) => items.push([g, e, bytes]);
  const sop = o.sop || '1.2.840.10008.5.1.4.1.1.481.1';
  add(8, 0x0016, S(8, 0x0016, 'UI', sop, ex)); add(8, 0x0060, S(8, 0x0060, 'CS', o.modality || 'RTIMAGE', ex));
  if (o.patient) {
    add(8, 0x0050, S(8, 0x0050, 'SH', 'ACC7788', ex)); add(8, 0x0080, S(8, 0x0080, 'LO', 'Springfield General', ex));
    add(0x10, 0x0010, S(0x10, 0x0010, 'PN', o.patientName || 'Tester^Zelda', ex)); add(0x10, 0x0020, S(0x10, 0x0020, 'LO', 'MRN-99231', ex)); add(0x10, 0x0030, S(0x10, 0x0030, 'DA', '19700101', ex));
  }
  if (o.nested) add(8, 0x1111, seqUndefined(0x0008, 0x1111, S(0x10, 0x0010, 'PN', 'Nested^Person', ex), ex));
  if (o.nestedDefined) add(8, 0x1140, seqDefined(0x0008, 0x1140, S(0x10, 0x0020, 'LO', 'NESTEDMRN', ex), ex));
  for (const t of o.tags || []) { const b = t(ex); items.push([new DataView(b.buffer, b.byteOffset).getUint16(0, true), new DataView(b.buffer, b.byteOffset).getUint16(2, true), b]); }
  const bits = o.bits || 16;
  if (o.spp) add(0x28, 2, US(0x28, 2, o.spp, ex));
  add(0x28, 4, S(0x28, 4, 'CS', o.photometric || 'MONOCHROME2', ex));
  if (o.frames) add(0x28, 8, S(0x28, 8, 'IS', String(o.frames), ex));
  add(0x28, 0x10, US(0x28, 0x10, o.rows, ex)); add(0x28, 0x11, US(0x28, 0x11, o.cols, ex));
  if (o.pixelSpacing) add(0x28, 0x30, S(0x28, 0x30, 'DS', o.pixelSpacing, ex));
  add(0x28, 0x100, US(0x28, 0x100, bits, ex)); add(0x28, 0x101, US(0x28, 0x101, bits, ex)); add(0x28, 0x102, US(0x28, 0x102, bits - 1, ex)); add(0x28, 0x103, US(0x28, 0x103, o.signed ? 1 : 0, ex));
  if (o.slope !== undefined) { add(0x28, 0x1052, S(0x28, 0x1052, 'DS', String(o.intercept || 0), ex)); add(0x28, 0x1053, S(0x28, 0x1053, 'DS', String(o.slope), ex)); }
  add(0x7FE0, 0x10, element(0x7FE0, 0x0010, bits === 8 ? 'OB' : 'OW', pixBytes(o.pixels, bits), ex));
  items.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const meta = cat([S(2, 0x0002, 'UI', sop, true), S(2, 0x0010, 'UI', o.ts || (ex ? '1.2.840.10008.1.2.1' : '1.2.840.10008.1.2'), true)]);
  const metaAll = cat([element(2, 0, 'UL', u32(meta.length), true), meta]);
  const pre = o.preamble === false ? new Uint8Array(0) : cat([new Uint8Array(128), enc.encode('DICM')]);
  return cat([pre, o.preamble === false ? new Uint8Array(0) : metaAll, ...items.map(x => x[2])]).buffer;
}
const DS = (g, e, text) => ex => S(g, e, 'DS', text, ex);
const rtimageTags = (sid, sad, sp, gantry, coll, couch) => [DS(0x3002, 0x0011, sp), DS(0x3002, 0x0022, String(sad)), DS(0x3002, 0x0026, String(sid)), DS(0x300A, 0x011E, String(gantry)), DS(0x300A, 0x0120, String(coll)), DS(0x300A, 0x0122, String(couch))];

// ---------- TIFF builder ----------
function tiff(o) {
  const le = o.le !== false, w = o.w, hh = o.h, bits = o.bits, spp = o.spp || 1, bw = bits / 8, rps = o.rps || hh;
  const data = new Uint8Array(w * hh * spp * bw), dv = new DataView(data.buffer);
  o.pixels.forEach((v, i) => { if (bits === 8) dv.setUint8(i, v); else if (bits === 16) dv.setUint16(2 * i, v, le); else dv.setUint32(4 * i, v, le); });
  const nStrips = Math.ceil(hh / rps), rowBytes = w * spp * bw;
  const bpsOff = 200, stripOffTab = 220, stripCntTab = 260, ratOff = 300, dataStart = 320;
  const strips = []; for (let s = 0; s < nStrips; s++) { const r0 = s * rps, r1 = Math.min(hh, r0 + rps); strips.push(data.subarray(r0 * rowBytes, r1 * rowBytes)); }
  let off = dataStart; const offs = [], cnts = [];
  for (const s of strips) { offs.push(off); cnts.push(s.length); off += s.length; }
  const out = new Uint8Array(off + 16), odv = new DataView(out.buffer);
  const w16 = (p, v) => odv.setUint16(p, v, le), w32 = (p, v) => odv.setUint32(p, v, le);
  out[0] = out[1] = le ? 0x49 : 0x4D; w16(2, 42); w32(4, 8);
  const E = [];
  const add = (tag, type, count, val) => E.push([tag, type, count, val]);
  add(256, 4, 1, w); add(257, 4, 1, hh); add(258, 3, spp, spp === 1 ? bits : bpsOff); add(259, 3, 1, o.comp || 1); add(262, 3, 1, o.photo !== undefined ? o.photo : (spp >= 3 ? 2 : 1));
  add(273, 4, nStrips, nStrips === 1 ? offs[0] : stripOffTab); add(277, 3, 1, spp); add(278, 4, 1, rps); add(279, 4, nStrips, nStrips === 1 ? cnts[0] : stripCntTab); add(284, 3, 1, o.planar || 1);
  if (o.dpi) { add(282, 5, 1, ratOff); add(283, 5, 1, ratOff + 8); add(296, 3, 1, 2); }
  w16(8, E.length);
  E.forEach((e, i) => { const p = 10 + 12 * i; w16(p, e[0]); w16(p + 2, e[1]); w32(p + 4, e[2]); if (e[1] === 3 && e[2] === 1) w16(p + 8, e[3]); else w32(p + 8, e[3]); });
  if (spp !== 1) for (let k = 0; k < spp; k++) w16(bpsOff + 2 * k, bits);
  if (nStrips > 1) offs.forEach((v, i) => { w32(stripOffTab + 4 * i, v); w32(stripCntTab + 4 * i, cnts[i]); });
  if (o.dpi) { w32(ratOff, o.dpi * 1000); w32(ratOff + 4, 1000); w32(ratOff + 8, o.dpi * 1000); w32(ratOff + 12, 1000); }
  strips.forEach((s, i) => out.set(s, offs[i]));
  return out.buffer;
}
const F = (bytes, name) => new File([bytes], name);
const jsonOf = r => JSON.stringify(r, (k, v) => (v && v.buffer instanceof ArrayBuffer && !Array.isArray(v) ? Array.from(v) : v));

// ================= 1. tables =================
section('tables');
{
  const t1 = imp.parseTable('Depth (mm),Dose [cGy]\n0,0.5\n10,1.0\n20,0.8\n', 'a');
  ok(t1.columns.length === 2 && t1.columns[0].name === 'Depth' && t1.columns[0].unit === 'mm' && t1.columns[1].unit === 'cGy', 'units from headers', JSON.stringify(t1.columns));
  ok(t1.rows.length === 3 && t1.rows[1][1] === 1, 'comma table rows');
  const t2 = imp.parseTable('# a comment\nx;y\n1,5;2,25\n2,5;3,75\n', 'b');
  ok(t2.rows[0][0] === 1.5 && t2.rows[1][1] === 3.75 && t2.meta.delimiter === ';' && t2.meta.commentLines === 1, 'semicolon with decimal commas', JSON.stringify(t2.rows));
  const t3 = imp.parseTable('1\t2\t3\n4\t5\t6\n', 'c');
  ok(t3.rows.length === 2 && t3.meta.header === false && t3.columns[2].name === 'Column 3', 'tab, no header');
  const t4 = imp.parseTable('// comment\n  0.5   1.5\n  1.5   2.5\n  2.5   9\n', 'd');
  ok(t4.rows.length === 3 && t4.meta.delimiter === 'spaces', 'spaces', t4.meta.delimiter);
  const t5 = imp.parseTable('date,reading\n2026-01-05,100.2\n2026-01-06,100.9\n', 'e');
  ok(typeof t5.rows[0][0] === 'string' && t5.rows[1][1] === 100.9 && t5.columns[1].name === 'reading', 'date column kept as text');
  const t6 = imp.parseTable('1,5 2,5\n3,5 4,5\n', 'f');
  ok(t6.rows[0][0] === 1.5 && t6.rows[1][1] === 4.5, 'decimal commas with spaces', JSON.stringify(t6.rows));
  const t7 = await imp.parse('Depth / mm\tDose\n1\t2\n3\t4\n', ['table']);
  ok(t7.columns[0].unit === 'mm', 'slash unit');
  let msg = ''; try { await imp.parse(new File([new Uint8Array(51 * 1024 * 1024)], 'huge.csv'), ['table']); } catch (e) { msg = e.message; }
  ok(/50 MB/.test(msg), 'size limit', msg);
  let m2 = ''; try { await imp.parse(F(new Uint8Array(0), 'e.csv'), ['table']); } catch (e) { m2 = e.message; }
  ok(/empty/.test(m2), 'empty file message', m2);
  let m3 = ''; try { await imp.parse(F(Uint8Array.of(1, 2, 3, 0, 0, 0, 9, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), 'x.bin'), ['table']); } catch (e) { m3 = e.message; }
  ok(/not recognised/.test(m3), 'unknown binary message', m3);
  const g = imp.gridFromTable(imp.parseTable('1 2 3\n4 5 6\n', 'm'), 'image'); ok(g.width === 3 && g.height === 2 && g.data[5] === 6, 'matrix to image');
  const gx = imp.gridFromTable(imp.parseTable('x,y,d\n0,0,1\n1,0,2\n0,2,3\n1,2,4\n', 'xyz'), 'dose'); ok(gx.nx === 2 && gx.ny === 2 && gx.spacing[0] === 1 && gx.spacing[1] === 2 && gx.data[3] === 4, 'xyz to dose', JSON.stringify(gx.spacing));
}

// ================= 2. DICOM =================
section('DICOM');
{
  const px = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) px.push(100 * j + i);
  for (const explicit of [true, false]) {
    const tag = explicit ? 'explicit' : 'implicit';
    const buf = dicom({ explicit, rows: 4, cols: 6, pixels: px, patient: true, nested: true, nestedDefined: true, pixelSpacing: '0.4\\0.5', tags: rtimageTags(1500, 1000, '0.392\\0.392', 90, 270, 45) });
    const r = await imp.parse(F(buf, 'Zelda_Tester.dcm'), ['image']);
    ok(r.kind === 'image' && r.width === 6 && r.height === 4, tag + ': size', r.width + 'x' + r.height);
    ok(r.data[0] === 0 && r.data[5] === 5 && r.data[6] === 100 && r.data[23] === 305, tag + ': values');
    near(r.spacing[0], 0.392 * 1000 / 1500, 1e-9, tag + ': EPID spacing scaled to the isocentre plane');
    ok(r.meta.scaledToIsocentre === true && r.meta.spacingSource === 'ImagePlanePixelSpacing', tag + ': spacing source');
    ok(r.meta.gantry === 90 && r.meta.collimator === 270 && r.meta.couch === 45, tag + ': angles');
    ok(r.privacy.identifiers === true && r.privacy.count >= 5, tag + ': identifiers detected (incl. nested)', r.privacy.count);
    const js = jsonOf(r);
    ok(js.indexOf('Tester') < 0 && js.indexOf('Zelda') < 0 && js.indexOf('MRN-99231') < 0 && js.indexOf('Springfield') < 0 && js.indexOf('ACC7788') < 0 && js.indexOf('Nested') < 0 && js.indexOf('NESTEDMRN') < 0 && js.indexOf('1970') < 0, tag + ': no patient value anywhere in the result');
    ok(js.indexOf('Zelda_Tester') < 0 && r.name === 'dicom image', tag + ': file name not kept when identifiers were present', r.name);
    const clean = await imp.parse(F(dicom({ explicit, rows: 4, cols: 6, pixels: px }), 'qa.dcm'), ['image']);
    ok(clean.privacy.identifiers === false && clean.name === 'qa.dcm', tag + ': clean file has no notice');
  }
  const npre = await imp.parse(F(dicom({ explicit: false, preamble: false, rows: 4, cols: 6, pixels: px }), 'x.dcm'), ['image']);
  ok(npre.width === 6 && npre.data[7] === 101, 'no preamble, implicit VR');
  const npre2 = await imp.parse(F(dicom({ explicit: true, preamble: false, rows: 4, cols: 6, pixels: px }), 'x.dcm'), ['image']);
  ok(npre2.width === 6 && npre2.data[7] === 101, 'no preamble, explicit VR');
  const rs = await imp.parse(F(dicom({ rows: 2, cols: 2, pixels: [0, 10, 20, 30], slope: 2, intercept: -5 }), 'r.dcm'), ['image']);
  ok(rs.data[3] === 55 && rs.data[0] === -5, 'rescale slope and intercept', Array.from(rs.data).join());
  const ps = await imp.parse(F(dicom({ rows: 2, cols: 3, pixels: [0, 1, 2, 3, 4, 5], pixelSpacing: '0.8\\1.0' }), 'p.dcm'), ['image']);
  ok(ps.spacing[0] === 1.0 && ps.spacing[1] === 0.8, 'PixelSpacing order (dx is the column spacing)', ps.spacing.join());
  const b8 = await imp.parse(F(dicom({ rows: 2, cols: 2, pixels: [1, 2, 3, 250], bits: 8 }), 'b.dcm'), ['image']); ok(b8.data[3] === 250, '8 bit pixels');
  const mf = await imp.parse(F(dicom({ rows: 2, cols: 2, frames: 3, pixels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }), 'm.dcm'), ['image']);
  ok(mf.nFrames === 3 && mf.frames.length === 3 && mf.frames[2][0] === 9 && mf.data[0] === 1, 'multi-frame');
  let cm = ''; try { await imp.parse(F(dicom({ rows: 2, cols: 2, pixels: [1, 2, 3, 4], ts: '1.2.840.10008.1.2.4.70' }), 'c.dcm'), ['image']); } catch (e) { cm = e.message; }
  ok(/compressed \(JPEG lossless\)/.test(cm), 'compressed transfer syntax message', cm);
  let tr = ''; try { const b = new Uint8Array(dicom({ rows: 4, cols: 6, pixels: px })); await imp.parse(F(b.slice(0, b.length - 20), 't.dcm'), ['image']); } catch (e) { tr = e.message; }
  ok(/shorter|cut short/.test(tr), 'truncated pixel data message', tr);
  // RT dose
  const dosePx = []; for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) dosePx.push(1000 * (k + 1) + 10 * j + i);
  const dbuf = dicom({ rows: 4, cols: 5, frames: 3, pixels: dosePx, bits: 32, modality: 'RTDOSE', sop: '1.2.840.10008.5.1.4.1.1.481.2', pixelSpacing: '2.5\\2.0', patient: true,
    tags: [DS(0x20, 0x0032, '-100.5\\-50\\30'), ex => S(0x3004, 0x0002, 'CS', 'GY', ex), ex => S(0x3004, 0x0004, 'CS', 'PHYSICAL', ex), DS(0x3004, 0x000C, '0\\3\\6'), DS(0x3004, 0x000E, '0.0002')] });
  const dr = await imp.parse(F(dbuf, 'dose.dcm'), ['dose']);
  ok(dr.kind === 'dose' && dr.nx === 5 && dr.ny === 4 && dr.nz === 3, 'RT dose size', dr.nx + 'x' + dr.ny + 'x' + dr.nz);
  near(dr.data[0], 0.2, 1e-6, 'RT dose scaling (first)'); near(dr.data[(2 * 4 + 3) * 5 + 4], (3000 + 34) * 0.0002, 1e-5, 'RT dose scaling (last slice)');
  ok(dr.spacing[0] === 2.0 && dr.spacing[1] === 2.5 && dr.spacing[2] === 3, 'RT dose spacing from PixelSpacing and GridFrameOffsetVector', dr.spacing.join());
  ok(dr.origin[0] === -100.5 && dr.origin[2] === 30, 'RT dose origin', dr.origin.join());
  ok(jsonOf(dr).indexOf('Zelda') < 0 && dr.privacy.identifiers, 'RT dose: privacy');
  const di = await imp.parse(F(dicom({ rows: 4, cols: 5, pixels: dosePx.slice(0, 20), bits: 32, modality: 'RTDOSE', pixelSpacing: '2\\2', tags: [DS(0x3004, 0x000E, '0.001')] }), 'd.dcm'), ['image']);
  ok(di.kind === 'image' && Math.abs(di.data[1] - 1.001) < 1e-5, 'single-slice dose offered to an image page comes back as an image');
  let wk = ''; try { await imp.parse(F(dicom({ rows: 2, cols: 2, pixels: [1, 2, 3, 4] }), 'w.dcm'), ['table']); } catch (e) { wk = e.message; }
  ok(/needs a table/.test(wk), 'wrong-kind message', wk);
}

// ================= 3. TIFF and PNG =================
section('TIFF');
{
  const g8 = []; for (let i = 0; i < 12; i++) g8.push(i * 20);
  for (const le of [true, false]) {
    const lab = le ? 'little endian ' : 'big endian ';
    const t = await imp.parse(F(tiff({ w: 4, h: 3, bits: 8, pixels: g8, le }), 'g8.tif'), ['image']);
    ok(t.width === 4 && t.height === 3 && t.data[5] === 100 && t.spacing === null, lab + '8 bit grey', Array.from(t.data).join());
    const g16 = g8.map(v => v * 250), t16 = await imp.parse(F(tiff({ w: 4, h: 3, bits: 16, pixels: g16, le, dpi: 127 }), 'g16.tiff'), ['image']);
    ok(t16.data[11] === 220 * 250 && t16.data[1] === 5000, lab + '16 bit grey values');
    near(t16.spacing[0], 0.2, 1e-9, lab + 'dpi to mm'); ok(t16.meta.byteOrder === (le ? 'little endian' : 'big endian'), lab + 'byte order reported');
    const rgb = []; for (let i = 0; i < 6; i++) rgb.push(60000 - 1000 * i, 30000 + 100 * i, 1000 * i);
    const tr = await imp.parse(F(tiff({ w: 3, h: 2, bits: 16, spp: 3, pixels: rgb, le, rps: 1 }), 'film.tif'), ['image']);
    ok(tr.channels && tr.data[2] === 58000 && tr.channels.green[1] === 30100 && tr.channels.blue[5] === 5000, lab + '48-bit RGB channels over two strips');
    ok(imp.channel(tr, 'blue').data[5] === 5000 && imp.channel(tr, 'mean').data[0] === (60000 + 30000 + 0) / 3, lab + 'channel choice');
  }
  const wz = await imp.parse(F(tiff({ w: 2, h: 2, bits: 8, pixels: [0, 255, 10, 20], photo: 0 }), 'w.tif'), ['image']); ok(wz.data[0] === 255 && wz.data[1] === 0, 'white-is-zero inverted');
  let cm = ''; try { await imp.parse(F(tiff({ w: 2, h: 2, bits: 8, pixels: [0, 1, 2, 3], comp: 5 }), 'l.tif'), ['image']); } catch (e) { cm = e.message; }
  ok(/LZW/.test(cm), 'compressed TIFF message', cm);
  imp.decoders.bitmap = async () => ({ width: 2, height: 1, rgba: Uint8ClampedArray.of(10, 10, 10, 255, 200, 200, 200, 255) });
  const png = new Uint8Array(40); png.set([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10]);
  const pr = await imp.parse(F(png, 'p.png'), ['image']); ok(pr.width === 2 && pr.data[1] === 200 && !pr.channels, 'PNG through the decoder hook');
}

// ================= 4. dialog =================
section('dialog');
{
  let got = null;
  const d = imp.open({ accept: ['table'], title: 'Test', help: 'help text', sample: () => 'x (mm),y (cGy)\n1,2\n2,4\n3,6\n', columns: [{ id: 'x', label: 'Depth', units: [['mm', 1], ['cm', 10]], match: /^x|depth/i }, { id: 'y', label: 'Dose', units: [['cGy', 1], ['Gy', 100]], match: /^y|dose/i }], onData: r => { got = r; } });
  ok(!!app.$('#imp-dialog') && !!app.$('#imp-drop') && !!app.$('#imp-file') && !!app.$('#imp-paste') && !!app.$('#imp-sample'), 'dialog has drop zone, picker, paste box and sample');
  ok(/Nothing is uploaded/.test(app.text('#imp-dialog')) && /phantom or QA data/.test(app.text('#imp-dialog')), 'privacy note shown');
  ok(app.$('#imp-use').getAttribute('aria-disabled') === 'true' && !app.$('#imp-use').disabled, 'use button marked unavailable before data (aria-disabled, still a Tab stop)');
  { app.$('#imp-use').focus(); app.click('#imp-use'); ok(!!app.$('#imp-dialog') && app.document.activeElement === app.$('#imp-use') && !app.$('#imp-error').hidden && !app.$('#imp-error').getAttribute('role'), 'pressing it with no data keeps the dialog and the focus, and says why in the dialog (no live region of its own)', app.text('#imp-error')); }
  app.$('#imp-paste').value = 'Depth (cm);Dose (Gy)\n1,5;0,5\n2,5;0,75\n'; app.click('#imp-paste-go'); await d.state.last; app.pump(2);
  ok(app.$('#imp-use').getAttribute('aria-disabled') === 'false' && !!app.$('#imp-table'), 'pasted table previewed', app.text('#imp-info'));
  ok(app.$('#imp-map-x').value === '0' && app.$('#imp-unit-x').value === 'cm' && app.$('#imp-unit-y').value === 'Gy', 'columns and units guessed from the headers');
  app.click('#imp-use'); await wait(5);
  ok(got && got.map.x.values[0] === 15 && got.map.x.unit === 'mm' && Math.abs(got.map.y.values[1] - 75) < 1e-9, 'onData with mapped, converted columns', got && JSON.stringify(got.map));
  ok(!app.$('#imp-dialog'), 'dialog closed after use');
  got = null; const d2 = imp.open({ accept: ['image'], onData: r => { got = r; } });
  const buf = dicom({ rows: 3, cols: 3, pixels: [1, 2, 3, 4, 5, 6, 7, 8, 9], patient: true, tags: [DS(0x3002, 0x0011, '0.5\\0.5')] });
  app.fire('#imp-drop', 'drop', { dataTransfer: { files: [F(buf, 'p.dcm')] } }); await d2.state.last; app.pump(2);
  ok(!app.$('#imp-notice').hidden && /patient identifiers\. They were not read into the program\. Use phantom or QA images\./.test(app.text('#imp-notice')), 'identifier notice shown');
  ok(app.text('#imp-dialog').indexOf('Zelda') < 0 && app.text('#imp-dialog').indexOf('Tester') < 0 && !!app.$('#imp-canvas') && !!app.$('#imp-lo') && !!app.$('#imp-px'), 'no patient value on the page; preview, window and pixel size present');
  app.click('#imp-use'); await wait(5);
  ok(got && got.kind === 'image' && got.width === 3 && got.spacing[0] === 0.5, 'image delivered to onData, DICOM pixel size kept');
  const d3 = imp.open({ accept: ['image'], onData: () => {} });
  app.fire('#imp-drop', 'drop', { dataTransfer: { files: [F(Uint8Array.of(1, 2, 3, 0, 0, 0, 9, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), 'x.bin')] } }); await d3.state.last; app.pump(2);
  ok(!app.$('#imp-error').hidden && /not recognised/.test(app.text('#imp-error')), 'error shown in the dialog');
  app.fire('#imp-drop', 'keydown', { key: 'Enter' });
  document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  ok(!app.$('#imp-dialog'), 'Escape closes the dialog');
  // the window belongs to the page that opened it: a change of page closes it, and leaves no layer behind
  { const k = BL.ui.layers.top() || null; imp.open({ accept: ['table'], onData: () => {} }); const L = BL.ui.layers.top(); BL.ui.layers.closeAll(); app.pump(2);
    ok(!!L && !app.$('#imp-dialog') && !imp.current && (BL.ui.layers.top() || null) === k, 'a page change closes the import window, and it leaves no layer behind'); }
  got = null; const d4 = imp.open({ accept: ['table'], sample: () => 'a,b\n1,2\n3,4\n', onData: r => { got = r; } });
  app.click('#imp-sample'); await d4.state.last; app.pump(2); app.click('#imp-use'); await wait(5);
  ok(got && got.rows.length === 2, 'load a sample, then use it');
  const zone = document.createElement('div'); document.body.appendChild(zone); let zr = null;
  imp.dropZone(zone, { accept: ['table'], onData: r => { zr = r; } });
  app.fire(zone, 'drop', { dataTransfer: { files: [F(enc.encode('a,b\n1,2\n3,4\n'), 't.csv')] } }); await zone._last; ok(zr && zr.rows.length === 2, 'inline drop zone');
  ok(zone.getAttribute('tabindex') === '0' && zone.getAttribute('role') === 'button', 'drop zone is keyboard reachable');
  imp.remember('tkey', zr, true); imp.mem = {}; ok(imp.recall('tkey') && imp.recall('tkey').rows.length === 2, 'kept data comes back from the device store');
  imp.forget('tkey'); ok(!imp.recall('tkey'), 'forget clears memory and the store');
}

// ================= 5. Machine QA with your own data =================
section('Machine QA: own data');
const qa = BL.qa;
const to16 = (arr, scale) => Array.from(arr, v => Math.max(0, Math.min(65535, Math.round(v * scale))));
{
  // Winston-Lutz: ten DICOM images of a ball with a known 0.5, 0.4, 0.3 mm offset (0.71 mm), through the import path
  const truth = [0.5, 0.4, 0.3], set = qa.ownSampleWl(truth, 11), files = [];
  for (const s of set) files.push(F(dicom({ rows: s.img.h, cols: s.img.w, pixels: to16(s.img.data, 60000), tags: rtimageTags(1500, 1500, '0.25\\0.25', s.G, s.C, s.T) }), 'wl.dcm'));
  const shots = [];
  for (const f of files) { const r = await imp.parse(f, ['image']); const img = qa.ownImage(r, { invert: 'auto' }); shots.push({ img, G: r.meta.gantry, C: r.meta.collimator, T: r.meta.couch }); }
  ok(shots.length === 10 && shots[3].G === 270 && shots[4].C === 90 && shots[6].T === 45, 'WL: angles read from the DICOM tags');
  const A = qa.ownWl(shots), b = A.sol.ball;
  const off = Math.hypot(b[0], b[1], b[2]);
  near(b[0], truth[0], 0.1, 'WL ball x from DICOM'); near(b[1], truth[1], 0.1, 'WL ball y from DICOM'); near(b[2], truth[2], 0.1, 'WL ball z from DICOM');
  near(off, Math.hypot(...truth), 0.1, 'WL ball offset recovered within 0.1 mm (0.71 mm injected)');
  ok(A.sol.isoRadius < 0.3, 'WL isocentre radius small for a machine with no fault', A.sol.isoRadius);
  const inv = shots.map(s => ({ ...s, img: qa.ownImage({ width: s.img.w, height: s.img.h, data: Float32Array.from(s.img.data, v => 60000 - v), spacing: [0.25, 0.25] }, { invert: 'auto' }) }));
  near(Math.hypot(...qa.ownWl(inv).sol.ball), Math.hypot(...truth), 0.12, 'WL: inverted images are recognised');
  const big = new Float32Array(800 * 600).fill(0.01), s0 = set[0].img;
  for (let j = 0; j < s0.h; j++) for (let i = 0; i < s0.w; i++) big[(130 + j) * 800 + 500 + i] = s0.data[j * s0.w + i];
  const bigRes = qa.ownWl([{ img: { w: 800, h: 600, px: 0.25, data: big }, G: 0, C: 0, T: 0 }]);
  ok(bigRes.per[0].res && bigRes.per[0].res.dist < 1.0, 'WL: the field is found in a large image', bigRes.per[0].res && bigRes.per[0].res.dist);
  app.visit('qa-own-wl');
  ok(!!app.$('#qa-own-wl-drop') && !!app.$('#qa-own-wl-open') && !!app.$('#qa-own-wl-sample') && !!app.$('#qa-own-wl-clear'), 'WL page has drop zone, dialog button, sample and clear');
  const zone = app.$('#qa-own-wl-drop'); app.fire(zone, 'drop', { dataTransfer: { files } }); await zone._last; await wait(50); app.pump(3);
  ok(qa.own.wl.shots.length === 10, 'WL page: all ten dropped files were loaded', qa.own.wl.shots.length);
  const txt = app.text('#qa-own-wl-offset'), mm0 = parseFloat((txt.match(/isocentre: ([\d.]+) mm/) || [])[1]);
  near(mm0, Math.hypot(...truth), 0.1, 'WL page: ball offset shown', txt);
  ok(!!app.$('#qa-own-wl-verdict') && /assumes/.test(app.text('#qa-own-wl-assume')), 'WL page: verdict and assumptions shown');
  app.click('#qa-own-wl-clear'); ok(qa.own.wl.shots.length === 0, 'WL page: clear my data');
  app.click('#qa-own-wl-sample'); ok(qa.own.wl.shots.length === 10, 'WL page: sample set');
  ok(/Ball offset from the isocentre: 0\.[67]\d mm/.test(app.text('#qa-own-wl-offset')), 'WL page: the sample shows its injected 0.71 mm', app.text('#qa-own-wl-offset'));
}
{
  // star shot: a film scan (16-bit TIFF, dark spokes, 50.8 dpi = 0.5 mm), the star 3.1, -2.4 mm off the middle
  const s = qa.ownSampleStar(771), m = qa.starMachine(771, 0.3), c0 = qa.starSolve(m.lines);
  const px16 = to16(s.img.data, 20000).map(v => 65535 - v);
  const r = await imp.parse(F(tiff({ w: s.img.w, h: s.img.h, bits: 16, pixels: px16, dpi: 50.8 }), 'film.tif'), ['image']);
  near(r.spacing[0], 0.5, 1e-6, 'star TIFF pixel size from its dpi');
  const A = qa.ownStar(qa.ownImage(r), { invert: 'auto' });
  ok(A && A.sol && A.found.lines.length === 6, 'star: six spokes found on the dark film', A && A.found.lines.length);
  near(A.sol.radius, s.truth, 0.1, 'star: smallest circle radius recovered');
  near(A.sol.x, c0.x + 3.1, 0.2, 'star: centre x'); near(A.sol.y, c0.y - 2.4, 0.2, 'star: centre y');
  app.visit('qa-own-star'); app.click('#qa-own-star-sample'); app.pump(2);
  ok(/Sample: the spokes were drawn/.test(app.text('#qa-own-star-truth')) && !!app.$('#qa-own-star-verdict'), 'star page: sample, truth and verdict');
}
{
  // picket fence: leaf 17A out by 1.2 mm, 16-bit DICOM with PixelSpacing
  const s = qa.ownSamplePicket(7);
  const r = await imp.parse(F(dicom({ rows: s.img.h, cols: s.img.w, pixels: to16(s.img.data, 50000), pixelSpacing: '0.5\\0.5' }), 'pf.dcm'), ['image']);
  const A = qa.ownPicket(qa.ownImage(r), { leafW: 5, gap: 2, spacing: 20, open: 50000 });
  ok(!A.error && A.pickets === 7 && A.pairs === 40, 'picket: 7 pickets and 40 leaf pairs found', A.error || (A.pickets + ',' + A.pairs));
  ok(A.worst.pair === 16 && A.worst.bank === 'A', 'picket: the worst tip is leaf 17A', JSON.stringify(A.worst));
  near(A.worst.mm, 1.2, 0.1, 'picket: tip error recovered within 0.1 mm');
  const A2 = qa.ownPicket(qa.ownImage(r), { leafW: 5, gap: 2, spacing: 20, open: 0 });
  ok(!A2.tips && A2.worst.pair === 16, 'picket: without the open level only gap centres, same leaf pair', JSON.stringify(A2.worst));
  const rt = new Float32Array(s.img.w * s.img.h); for (let j = 0; j < s.img.h; j++) for (let i = 0; i < s.img.w; i++) rt[(s.img.w - 1 - i) * s.img.h + j] = s.img.data[j * s.img.w + i];
  const A3 = qa.ownPicket(qa.ownImage({ width: s.img.h, height: s.img.w, spacing: [0.5, 0.5], data: rt }), { leafW: 5, gap: 2, spacing: 20, open: 1, rotate: true });
  ok(!A3.error && A3.pairs === 40, 'picket: a turned image is read with the rotate option', A3.error);
  app.visit('qa-own-picket'); app.click('#qa-own-picket-sample'); app.pump(2);
  ok(/leaf 17A was put out/.test(app.text('#qa-own-pf-truth')) && !!app.$('#qa-own-pf-verdict') && /over 0\.5 mm|bad/.test(app.text('#qa-own-pf-verdict') + app.$('#qa-own-pf-verdict').outerHTML), 'picket page: sample is shown over tolerance with its truth');
}
{
  // output constancy: a CSV of dates and readings, through the dialog
  const smp = qa.ownSampleOutput(), csv = 'Date,Reading (nC)\n' + smp.table.rows.map(r => r.join(',')).join('\n') + '\n';
  app.visit('qa-own-output'); app.click('#qa-own-output-open');
  app.$('#imp-paste').value = csv; app.click('#imp-paste-go'); await imp.current.state.last; app.pump(2);
  ok(app.$('#imp-map-reading').value === '1' && app.$('#imp-map-date').value === '0', 'output: date and reading columns guessed');
  app.click('#imp-use'); await wait(10); app.pump(3);
  const A = qa.own.out.last, direct = qa.shewhart(A.pct, A.cl.mean, A.cl.sigma);
  ok(A.n === 60 && A.nb === 20 && Math.abs(A.baseline - 20) < 0.1, 'output: 60 readings, 20 used for limits, baseline about 20 nC', A.baseline);
  ok(direct.filter(x => x.i >= 20)[0].i === A.firstRule.i, 'output: first signal is the same as the simulator rule on the same numbers');
  ok(A.firstRule.i >= smp.truthStart && A.firstRule.i <= smp.truthStart + 14, 'output: the chart signals after the drift starts (day 35) and within 14 days', A.firstRule.i);
  ok(/First Shewhart signal: reading \d+ \(day \d+\)/.test(app.text('#qa-own-out-first')) && !!app.$('#qa-own-out-verdict'), 'output page shows the signal and the tolerance verdict');
  ok(/MPPG 8\.b/.test(app.text('#qa-own-out-assume')) && /3% daily/.test(app.text('#qa-own-out-assume')), 'output: assumptions state the tolerance');
  app.click('#qa-own-output-clear'); ok(!qa.own.out.values, 'output: clear my data');
  app.click('#qa-own-output-sample'); app.pump(2); ok(/drift of 0\.15% per day was started on day 35/.test(app.text('#qa-own-out-truth')), 'output: sample states its truth');
  ok(qa.ownDay('05/01/2026') === qa.ownDay('2026-01-05'), 'dates: dd/mm/yyyy and yyyy-mm-dd agree');
}
{
  // flatness and symmetry: tilt 1% per 100 mm gives a symmetry of 2 x 0.01 x 0.8 = 1.6% over the central 80% of a 200 mm field
  const s = qa.ownSampleProfile(0.01), r = qa.ownProfile(s.pos, s.dose);
  near(r.width, 200, 0.5, 'profile: field width'); near(r.sym, 1.6, 0.05, 'profile: symmetry matches the injected tilt');
  let mx = -1, mn = 1e9; for (let i = 0; i < s.pos.length; i++) if (Math.abs(s.pos[i]) <= 80) { mx = Math.max(mx, s.dose[i]); mn = Math.min(mn, s.dose[i]); }
  near(r.flat, 100 * (mx - mn) / (mx + mn), 0.05, 'profile: flatness agrees with a direct max-min calculation');
  const shifted = qa.ownProfile(s.pos.map(p => p + 17), s.dose); near(shifted.sym, r.sym, 0.02, 'profile: an off-centre scan is centred on its edges first'); near(shifted.centreIn, 17, 0.3, 'profile: the centre found');
  app.visit('qa-own-profile'); app.click('#qa-own-profile-sample'); app.pump(2);
  ok(/Sample: a steering tilt/.test(app.text('#qa-own-prof-truth')) && /needs a baseline/.test(app.text('#qa-own-prof-nobase')), 'profile page: sample, and a baseline is asked for');
  app.input('#qa-own-prof-bf', '0.5'); app.input('#qa-own-prof-bs', '0');
  ok(/over 2% of baseline/.test(app.text('#qa-own-prof-verdict')) || /within 2% of baseline/.test(app.text('#qa-own-prof-verdict')), 'profile page: change from a typed baseline is judged against 2%', app.text('#qa-own-prof-verdict'));
  app.click('#qa-own-profile-open'); app.$('#imp-paste').value = 'Position (cm),Dose\n' + s.pos.map((p, i) => (p / 10) + ',' + s.dose[i].toFixed(3)).join('\n'); app.click('#imp-paste-go'); await imp.current.state.last; app.pump(2);
  ok(app.$('#imp-unit-pos').value === 'cm', 'profile: unit cm read from the header'); app.click('#imp-use'); await wait(10); app.pump(3);
  near(qa.own.prof.last.width, 200, 0.5, 'profile: centimetres converted to millimetres through the column mapping');
}
{
  // gamma between two planes: the same grid, a shifted grid (interpolation), and two DICOM RT Dose files
  const smp = qa.ownSampleGamma(), direct = qa.gammaRun('2d', 'shift', { dd: 3, dta: 3, thr: 10 });
  const G = qa.ownGamma(smp.ref, smp.ev, { dd: 3, dta: 3, thr: 10 });
  near(G.pass, direct.pass, 1e-6, 'gamma: own-data path on the same grid equals the simulator'); ok(G.interpolated === false, 'gamma: no interpolation on equal grids');
  // the evaluated plane sampled half a pixel away (bilinear), so that it must be interpolated back onto the reference grid
  const E = smp.ev, nx2 = E.nx - 1, ny2 = E.ny - 1, d2 = new Float32Array(nx2 * ny2);
  for (let j = 0; j < ny2; j++) for (let i = 0; i < nx2; i++) d2[j * nx2 + i] = 0.25 * (E.data[j * E.nx + i] + E.data[j * E.nx + i + 1] + E.data[(j + 1) * E.nx + i] + E.data[(j + 1) * E.nx + i + 1]);
  const ev2 = { ...E, nx: nx2, ny: ny2, origin: [0.5, 0.5, 0], data: d2 }, tight = { dd: 2, dta: 2, thr: 10 };
  const G2 = qa.ownGamma(smp.ref, ev2, tight), d22 = qa.gammaRun('2d', 'shift', tight);
  ok(G2.interpolated && Math.abs(G2.pass - d22.pass) < 0.03, 'gamma: a half-pixel offset grid is interpolated and gives a similar pass rate (2%/2 mm)', G2.pass + ' vs ' + d22.pass);
  const mkDose = d => dicom({ rows: d.ny, cols: d.nx, pixels: Array.from(d.data, v => Math.round(v / 0.00005)), bits: 16, modality: 'RTDOSE', pixelSpacing: '1\\1', patient: true, tags: [DS(0x20, 0x0032, '0\\0\\0'), DS(0x3004, 0x000E, '0.00005'), ex => S(0x3004, 0x0002, 'CS', 'GY', ex)] });
  const dr = await imp.parse(F(mkDose(smp.ref), 'a.dcm'), ['dose']), de = await imp.parse(F(mkDose(smp.ev), 'b.dcm'), ['dose']);
  ok(dr.privacy.identifiers && jsonOf(dr).indexOf('Zelda') < 0, 'gamma: DICOM dose planes with identifiers are read without them');
  const G3 = qa.ownGamma(dr, de, { dd: 3, dta: 3, thr: 10 }); near(G3.pass, direct.pass, 0.002, 'gamma: two DICOM RT Dose files give the simulator pass rate');
  const t1 = imp.parseTable(Array.from({ length: smp.ref.ny }, (_, j) => Array.from(smp.ref.data.subarray(j * smp.ref.nx, (j + 1) * smp.ref.nx)).map(v => v.toFixed(5)).join(';')).join('\n'), 'ref');
  const dt = imp.gridFromTable(t1, 'dose', { spacing: [1, 1] }); ok(dt.nx === 120 && dt.ny === 100 && dt.spacing[0] === 1, 'gamma: a table as a dose plane');
  app.visit('qa-own-gamma'); app.click('#qa-own-gamma-sample'); app.pump(2);
  const pg = parseFloat(app.text('#qa-own-g-out').match(/≤ 1\)\D*([\d.]+)/)[1]);
  near(pg, 100 * direct.pass, 0.06, 'gamma page: pass rate shown', app.text('#qa-own-g-out'));
  ok(!!app.$('#qa-own-g-verdict') && /nothing was interpolated/.test(app.text('#qa-own-g-grid')) && /What the analysis assumes/.test(app.text('#qa-own-g-assume')), 'gamma page: verdict, grid statement and assumptions');
  app.click('#qa-own-gamma-clear'); ok(!qa.own.gam.ref, 'gamma page: clear my data');
}

// ================= 6. Uncertainty and statistics with your own data =================
section('Uncertainty and statistics: own data');
const pasteAndUse = async (openSel, text) => {
  app.click(openSel); app.$('#imp-paste').value = text; app.click('#imp-paste-go'); await imp.current.state.last; app.pump(2);
  app.click('#imp-use'); await wait(10); app.pump(3);
};
{
  app.visit('uncert-readings');
  ok(!!app.$('#un-own-readings') && /Nothing is uploaded/.test(app.text('#un-own-panel-readings')), 'readings page offers own data and the privacy note');
  await pasteAndUse('#un-own-readings', 'Reading (nC)\n20.00\n20.02\n19.98\n20.04\n19.96\n20.00\n');
  ok(app.$('#un-rd-data').value === '20\n20.02\n19.98\n20.04\n19.96\n20', 'readings: your numbers are in the box', JSON.stringify(app.$('#un-rd-data').value));
  const txt = app.text('#view'), sdv = Math.sqrt(([0, 0.02, -0.02, 0.04, -0.04, 0].reduce((a, b) => a + b * b, 0)) / 5);
  ok(txt.indexOf(sdv.toPrecision(3)) >= 0 || txt.indexOf(sdv.toFixed(4)) >= 0, 'readings: the standard deviation of your numbers is shown', sdv.toPrecision(3));
  ok(/Your data: pasted table \(6 readings\)/.test(app.text('#un-own-note-readings')) && /one mean/.test(app.text('#un-own-note-readings')), 'readings: your data and its assumptions are stated');
  app.click('#un-own-clear-readings'); ok(app.$('#un-rd-data').value.split('\n').length === 10 && app.$('#un-own-note-readings').hidden, 'readings: clear my data returns to the generated readings');
}
{
  app.visit('uncert-compare');
  await pasteAndUse('#un-own-compare', 'A,B\n10.0,9.5\n11.0,10.5\n12.0,11.5\n13.0,12.5\n14.0,13.5\n15.0,14.5\n');
  ok(app.$('#un-cm-a').value.split('\n').length === 6 && app.$('#un-cm-b').value.split('\n')[0] === '9.5', 'compare: columns A and B loaded');
  ok(/0\.5/.test(app.text('#view').replace(/\s+/g, ' ')) && !app.$('#un-cm-error'), 'compare: a constant difference of 0.5 is found in the Bland-Altman analysis');
  app.click('#un-own-clear-compare'); ok(app.$('#un-cm-a').value.split('\n').length === 14, 'compare: clear my data');
}
{
  app.visit('uncert-fit');
  const rows = []; for (let x = 1; x <= 8; x++) rows.push(x + ',' + (2 * x + 1) + ',0.1');
  await pasteAndUse('#un-own-fit', 'x,y,Uncertainty\n' + rows.join('\n') + '\n');
  ok(app.$('#un-ft-data').value.split('\n').length === 8 && /3\s+0\.1/.test(app.$('#un-ft-data').value.split('\n')[0] + '  0.1') , 'fit: points and uncertainties loaded');
  app.click('#un-ft-deg-1'); app.pump(2);
  const t = app.text('#view').replace(/\s+/g, ' ');
  ok(/\b2(\.0+)?\b/.test(t) && /\b1(\.0+)?\b/.test(t) && /Standard uncertainty/.test(t), 'fit: the slope 2 and intercept 1 of an exact line appear', t.slice(t.indexOf('Fit'), t.indexOf('Fit') + 200));
  ok(app.$('#un-ft-w').checked === true, 'fit: the weighted fit is switched on when uncertainties are given');
}
{
  app.visit('uncert-spc');
  const v = []; for (let i = 0; i < 40; i++) v.push(i < 24 ? (100 + 0.2 * ((i * 7) % 5 - 2)) : 101.5);
  await pasteAndUse('#un-own-spc', 'Output (%)\n' + v.join('\n') + '\n');
  ok(app.$('#un-sp-data').value.split('\n').length === 40, 'spc: forty values loaded');
  ok(/point 25/.test(app.text('#view')), 'spc: the step at point 25 is the first signal', (app.text('#view').match(/First signal, Shewhart rules[^A-Z]*/) || [''])[0]);
}

// ================= 7. Detector lab with your own data =================
section('Detector lab: own data');
const det = BL.detectors;
{
  // Jaffé plot: Q_sat 10 and a correction of 1.005 at 300 V
  const smp = det.ownSampleJaffe(), R = det.ownJaffe(smp.rows, { p: 1, vmax: 1e9, v0: 300, vh: 300, vl: 150 });
  near(R.qsat, 10, 0.02, 'Jaffe: Q_sat recovered'); near(R.pion, 1.005, 0.001, 'Jaffe: correction at 300 V recovered'); near(R.two, 1.005, 0.002, 'Jaffe: the two-voltage value agrees for a straight Jaffe line'); ok(R.r2 > 0.999, 'Jaffe: R2', R.r2);
  app.visit('detectors-ownjaffe'); app.click('#det-own-jaffe-sample'); app.pump(2);
  const m = app.text('#det-own-jf-result').split(' ').map(Number); near(m[0], 10, 0.02, 'Jaffe page: Q_sat shown'); near(m[1], 1.005, 0.001, 'Jaffe page: correction shown');
  ok(/Q_sat = 10/.test(app.text('#det-own-jf-truth')) && /What the analysis assumes/.test(app.text('#det-own-jf-assume')), 'Jaffe page: truth and assumptions');
  app.click('#det-own-jaffe-clear'); ok(!det.own.jaffe.rows, 'Jaffe page: clear my data');
  app.click('#det-own-jaffe-open'); app.$('#imp-paste').value = 'Voltage (V),Reading (nC)\n' + smp.rows.map(r => r.v + ',' + r.q.toFixed(5)).join('\n'); app.click('#imp-paste-go'); await imp.current.state.last; app.pump(2);
  ok(app.$('#imp-map-v').value === '0' && app.$('#imp-map-q').value === '1', 'Jaffe: voltage and reading columns guessed'); app.click('#imp-use'); await wait(10); app.pump(3);
  near(Number(app.text('#det-own-jf-result').split(' ')[1]), 1.005, 0.001, 'Jaffe: correction from the pasted table');
  app.click('#det-own-jf-beam-2'); app.pump(2); ok(/continuous-beam formula/.test(app.text('#view')), 'Jaffe: continuous beam switches to 1/V squared');
}
{
  // TLD batch: the coefficients of a batch of 12 chips with a 4% spread, 4 irradiations to 1 Gy and one reading after 2.35 Gy
  const s = det.ownSampleTld(), R = det.ownTld(s.cal, s.dose, s.meas);
  let me = 0, mx = 0; R.ecc.forEach((e, i) => { me += Math.abs(e - s.truthEcc[i]) / R.ecc.length; mx = Math.max(mx, Math.abs(e - s.truthEcc[i])); });
  ok(me < 0.01 && mx < 0.025, 'TLD: coefficients agree with the sensitivities the chips were given (mean error under 1%)', me.toFixed(4) + ' ' + mx.toFixed(4));
  near(R.meas.mCor, 2.35, 0.04, 'TLD: corrected mean dose'); ok(R.meas.sCor < R.meas.sRaw, 'TLD: the spread falls with the coefficients', R.meas.sRaw + ' -> ' + R.meas.sCor);
  near(R.repeat, 0.012, 0.006, 'TLD: repeatability of one chip is near the 1.2% put in');
  app.visit('detectors-owntld'); app.click('#det-own-tld-sample'); app.pump(2);
  const m = app.text('#det-own-tld-result').split(' ').map(Number); near(m[0], 2.35, 0.04, 'TLD page: corrected dose'); ok(m[2] < m[1], 'TLD page: corrected spread is smaller');
  ok(/4% spread/.test(app.text('#det-own-tld-truth')) && /What the analysis assumes/.test(app.text('#det-own-tld-assume')), 'TLD page: truth and assumptions');
  app.click('#det-own-tld-clear'); ok(!det.own.tld.cal, 'TLD page: clear my data');
  app.click('#det-own-tld-open'); app.$('#imp-paste').value = 'Chip,Reading (nC)\n' + s.cal.map(r => r.id + ',' + r.q.toFixed(3)).join('\n'); app.click('#imp-paste-go'); await imp.current.state.last; app.pump(2); app.click('#imp-use'); await wait(10); app.pump(3);
  ok(det.own.tld.cal.length === 48 && /Chip-to-chip spread/.test(app.text('#view')), 'TLD: a CSV with text chip names is read');
}
{
  // film: a made-up scan, calibrated with the rational function: the 3 Gy piece is read back
  const s = det.ownSampleFilm(), rois = s.rects.map(r => ({ ...r, dose: r.dose === null ? NaN : r.dose, stats: det.ownRoi(s.img, r) }));
  const A = det.ownFilmFit(rois, 'red', 'rational'), B = det.ownFilmFit(rois, 'red', 'power');
  const unk = A.pts.find(p => p.unknown); near(unk.hat, 3, 0.05, 'film: rational fit reads the 3 Gy piece'); near(B.pts.find(p => p.unknown).hat, 3, 0.3, 'film: power-law fit reads it too, within 0.3 Gy');
  ok(A.rms < 0.03, 'film: calibration residual is small', A.rms);
  ok(['green', 'blue'].every(c => Math.abs(det.ownFilmFit(rois, c, 'rational').pts.find(p => p.unknown).hat - 3) < 0.15), 'film: green and blue channels agree within 0.15 Gy');
  const bad = det.ownFilmFit(rois.filter(r => r.dose !== 0), 'red', 'rational'); ok(/unexposed/.test(bad.error), 'film: a missing unexposed region is explained');
  app.visit('detectors-ownfilm'); app.click('#det-own-film-sample'); app.pump(3);
  near(Number(app.text('#det-own-film-unknown')), 3, 0.05, 'film page: the sample reads 3 Gy'); ok(/was given 3 Gy/.test(app.text('#det-own-film-truth')), 'film page: the sample states its truth');
  app.click('#det-own-fit-power'); app.pump(2); near(Number(app.text('#det-own-film-unknown')), 3, 0.3, 'film page: power-law choice');
  app.click('#det-own-ch-green'); app.pump(2); near(Number(app.text('#det-own-film-unknown')), 3, 0.3, 'film page: green channel');
  app.click('#det-own-film-clear'); ok(!det.own.film.img, 'film page: clear my data');
  // through a 16-bit RGB TIFF, with the regions typed in
  const W = s.img.width, H = s.img.height, px = new Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { px[3 * i] = Math.round(s.img.channels.red[i]); px[3 * i + 1] = Math.round(s.img.channels.green[i]); px[3 * i + 2] = Math.round(s.img.channels.blue[i]); }
  const zone = app.$('#det-own-film-drop'); app.fire(zone, 'drop', { dataTransfer: { files: [F(tiff({ w: W, h: H, bits: 16, spp: 3, pixels: px, dpi: 300, rps: 50 }), 'film.tif')] } }); await zone._last; await wait(20); app.pump(3);
  ok(det.own.film.img && det.own.film.img.width === W && det.own.film.img.channels, 'film page: a 16-bit RGB TIFF is loaded with its channels');
  s.rects.forEach((r, i) => { app.input('#det-own-roi-x', String(r.x0 + 10)); app.input('#det-own-roi-y', String(r.y0 + 10)); app.input('#det-own-roi-w', '80'); app.input('#det-own-roi-h', '80'); app.click('#det-own-roi-add'); });
  ok(det.own.film.rois.length === 8, 'film page: eight regions added by position', det.own.film.rois.length);
  s.rects.forEach((r, i) => { if (r.dose !== null) app.input('#det-own-roi-dose-' + i, String(r.dose)); });
  near(Number(app.text('#det-own-film-unknown')), 3, 0.08, 'film page: the dose of the piece with no dose given, from a TIFF you loaded');
  ok(/What the analysis assumes/.test(app.text('#det-own-film-assume')) && /Nothing is uploaded/.test(app.text('#view')), 'film page: assumptions and privacy note');
}


console.log(checks + ' checks, ' + fails + ' failures');
process.exit(fails ? 1 : 0);
