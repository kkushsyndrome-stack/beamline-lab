// A small stand-in for the browser, so the whole program can be loaded and exercised in Node.
//   import { boot } from './dom.mjs';
//   const app = boot({ mods: ['mods/tank.js'] });      // base files + the named plug-in files + app.js
//   app.visit('tank'); app.click('#tank-run'); app.pump(10); console.log(app.text('#tank-out'));
// It is not a real browser: innerHTML is stored, not parsed; canvases draw nothing but count their drawing calls
// (app.paintCount, app.nonBlank, app.canvasReport); layout sizes are fixed.
// Options beyond the file lists: storage: { key: text } fills localStorage before the program loads; workers: true gives
// the program a Worker made from Node's worker_threads, so the simulation runner's threaded path runs as in a browser;
// observers: true makes a ResizeObserver or IntersectionObserver report once after observe(), as a browser does (the stage
// kit and charts draw for the first time from that report); storageFails: 'property' makes reading the localStorage property
// throw (as a browser does when site data is blocked), storageFails: 'methods' (or true) makes getItem, setItem and removeItem
// throw (as a full or locked store does), storageFails: 'lossy' makes storage accept a save and not keep it (setItem is silent, getItem returns null); all from the start, until app.unblockStorage() is called.
// bootPage(html) loads a built page's own scripts in order, with a browser's rule for an error while a script loads.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { Worker as NodeWorker } from 'node:worker_threads';
import { resolveObjectURL } from 'node:buffer';
import { lab, src, sources, BASE } from './files.mjs';

const G = globalThis;
let installed = false, rafQ = [], rafId = 0, clock = 0, observersOn = false;
const winListeners = {}, docListeners = {};
// storage: one working store, and (boot({ storageFails })) a guard in front of it that throws until it is lifted
const makeStore = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] || null, get length() { return m.size; } }; };
let realLS = null, guarded = false, failMode = null;
const storageError = () => { const e = new Error('The operation is insecure.'); e.name = 'SecurityError'; return e; };
function guardStorage(mode) {
  failMode = mode === 'property' ? 'property' : mode === 'lossy' ? 'lossy' : 'methods'; guarded = true;
  const g = f => (...a) => { if (failMode === 'methods') throw storageError(); if (failMode === 'lossy') return null; return f(...a); };
  const front = { getItem: g(k => realLS.getItem(k)), setItem: g((k, v) => realLS.setItem(k, v)), removeItem: g(k => realLS.removeItem(k)), clear: g(() => realLS.clear()), key: g(i => realLS.key(i)), get length() { if (failMode === 'methods') throw storageError(); return failMode === 'lossy' ? 0 : realLS.length; } };
  Object.defineProperty(G, 'localStorage', { configurable: true, get() { if (failMode === 'property') throw storageError(); return front; }, set() {} });
}
function unguardStorage() { if (!guarded) return; guarded = false; failMode = null; Object.defineProperty(G, 'localStorage', { value: realLS, writable: true, configurable: true }); }

class Style { constructor() { this.cssText = ''; } setProperty(k, v) { this[k] = v; } getPropertyValue(k) { return this[k] || ''; } removeProperty(k) { delete this[k]; } }
const img = (w, h) => ({ width: w | 0, height: h | 0, data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)) });
// Calls that put something on a canvas. Each is counted on the canvas (canvas._paint); putImageData also keeps the last
// image (canvas._img) so a test can ask how much of it is not blank.
const PAINT = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData']);
function ctx2d(canvas) {
  const store = { canvas, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, font: '10px sans-serif', globalAlpha: 1, textAlign: 'start', textBaseline: 'alphabetic',
    lineCap: 'butt', lineJoin: 'miter', imageSmoothingEnabled: true, globalCompositeOperation: 'source-over', shadowBlur: 0, shadowColor: '', lineDashOffset: 0, filter: 'none', direction: 'ltr' };
  const special = {
    measureText: t => ({ width: 6.5 * String(t).length, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createImageData: (w, h) => (typeof w === 'object' ? img(w.width, w.height) : img(w, h)), getImageData: (x, y, w, h) => img(w, h),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createConicGradient: () => ({ addColorStop() {} }), createPattern: () => ({ setTransform() {} }),
    getLineDash: () => [], isPointInPath: () => false, isPointInStroke: () => false, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  special.putImageData = d => { canvas._paint = (canvas._paint || 0) + 1; canvas._img = d || null; };
  const paint = () => { canvas._paint = (canvas._paint || 0) + 1; }, none = () => {};
  return new Proxy(store, { get(o, k) { if (k in special) return special[k]; if (k in o) return o[k]; return PAINT.has(k) ? paint : none; }, set(o, k, v) { o[k] = v; return true; } });
}
// Share of the pixels of the last putImageData that are neither transparent nor black; null when there was none.
function nonBlankOf(canvas) {
  const d = canvas && canvas._img && canvas._img.data;
  if (!d || !d.length) return null;
  let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && (d[i] | d[i + 1] | d[i + 2]) > 0) n++;
  return n / (d.length / 4);
}

// A Worker for the simulation runner (boot({ workers: true })): the page's worker source (a blob: URL) runs in a Node
// worker thread with self, postMessage and onmessage as in a browser worker.
const WORKER_PRELUDE = "const { parentPort } = require('node:worker_threads'); globalThis.self = globalThis;" +
  " self.postMessage = (d, t) => parentPort.postMessage(d, t); parentPort.on('message', d => { if (typeof self.onmessage === 'function') self.onmessage({ data: d }); });\n";
class StandInWorker {
  constructor(url) {
    const blob = resolveObjectURL(String(url));
    if (!blob) throw new Error('dom.mjs: a Worker needs a blob: URL made by URL.createObjectURL');
    this.onmessage = null; this.onerror = null; this._q = []; this._w = null; this._dead = false;
    StandInWorker.all.push(this);
    blob.text().then(code => {
      if (this._dead) return;
      const w = this._w = new NodeWorker(WORKER_PRELUDE + code, { eval: true });
      w.unref();
      w.on('message', d => { if (typeof this.onmessage === 'function') this.onmessage({ data: d }); });
      w.on('error', e => { if (typeof this.onerror === 'function') this.onerror(e); });
      for (const m of this._q) w.postMessage(m);
      this._q = null;
    });
  }
  postMessage(m) { if (this._dead) return; if (this._q) this._q.push(m); else this._w.postMessage(m); }
  terminate() { this._dead = true; if (this._w) this._w.terminate(); }
}
StandInWorker.all = [];

class FNode {
  constructor(type, name) { this.nodeType = type; this.nodeName = name; this.childNodes = []; this.parentNode = null; this._text = ''; }
  appendChild(k) {
    if (k === null || k === undefined) throw new TypeError('appendChild: not a node');
    if (k.nodeType === 11) { for (const c of k.childNodes.slice()) this.appendChild(c); return k; }
    if (!(k instanceof FNode)) throw new TypeError('appendChild: parameter 1 is not of type Node');
    if (k.parentNode) k.parentNode.removeChild(k);
    k.parentNode = this; this.childNodes.push(k); return k;
  }
  insertBefore(k, ref) {
    if (!ref) return this.appendChild(k);
    if (k.nodeType === 11) { for (const c of k.childNodes.slice()) this.insertBefore(c, ref); return k; }
    if (k.parentNode) k.parentNode.removeChild(k);
    const i = this.childNodes.indexOf(ref); if (i < 0) throw new Error('insertBefore: the reference node is not a child');
    k.parentNode = this; this.childNodes.splice(i, 0, k); return k;
  }
  removeChild(k) { const i = this.childNodes.indexOf(k); if (i < 0) throw new Error('removeChild: not a child'); this.childNodes.splice(i, 1); k.parentNode = null; return k; }
  replaceChild(n, o) { this.insertBefore(n, o); this.removeChild(o); return o; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null; }
  get previousSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) - 1] || null; }
  get children() { return this.childNodes.filter(c => c.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
  get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
  get previousElementSibling() { let n = this.previousSibling; while (n && n.nodeType !== 1) n = n.previousSibling; return n; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get textContent() { if (this.nodeType === 3 || this.nodeType === 8) return this._text; let s = this._html && !this.childNodes.length ? this._html.replace(/<[^>]*>/g, '') : ''; for (const c of this.childNodes) if (c.nodeType !== 8) s += c.textContent; return s; }
  set textContent(v) { if (this.nodeType === 3 || this.nodeType === 8) { this._text = String(v); return; } for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._html = null; const s = v === null || v === undefined ? '' : String(v); if (s) this.appendChild(new FText(s)); }
  get nodeValue() { return this.nodeType === 3 ? this._text : null; }
  set nodeValue(v) { if (this.nodeType === 3) this._text = String(v); }
  get data() { return this._text; } set data(v) { this._text = String(v); }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get isConnected() { for (let x = this; x; x = x.parentNode) if (x === G.document.documentElement) return true; return false; }
  get ownerDocument() { return G.document; }
  hasChildNodes() { return this.childNodes.length > 0; }
  append(...a) { for (const k of a) this.appendChild(k instanceof FNode ? k : new FText(String(k))); }
  prepend(...a) { const f = this.firstChild; for (const k of a) this.insertBefore(k instanceof FNode ? k : new FText(String(k)), f); }
  replaceChildren(...a) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._html = null; this.append(...a); }
  before(...a) { for (const k of a) this.parentNode.insertBefore(k instanceof FNode ? k : new FText(String(k)), this); }
  after(...a) { const n = this.nextSibling; for (const k of a) this.parentNode.insertBefore(k instanceof FNode ? k : new FText(String(k)), n); }
  replaceWith(...a) { const p = this.parentNode; if (!p) return; this.before(...a); p.removeChild(this); }
  cloneNode(deep) { const c = this.nodeType === 3 ? new FText(this._text) : new FElement(this.localName, this._ns); if (this.nodeType === 1) { Object.assign(c.attrs, this.attrs); c._html = this._html; c.style.cssText = this.style.cssText; } if (deep) for (const k of this.childNodes) c.appendChild(k.cloneNode(true)); return c; }
}
class FText extends FNode { constructor(s) { super(3, '#text'); this._text = s; } }
class FFragment extends FNode { constructor() { super(11, '#document-fragment'); } querySelector(s) { return find(this, s, true)[0] || null; } querySelectorAll(s) { return find(this, s, false); } }

// ---------- selectors: tag, #id, .class, [attr], [attr=value], :checked, :disabled, descendant and child combinators, comma lists ----------
function parseCompound(s) {
  const c = { tag: null, id: null, cls: [], attrs: [], pseudo: [] };
  const re = /^([a-zA-Z*][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([~^$*|]?=)["']?([^"'\]]*)["']?)?\]|:([\w-]+)(?:\(([^)]*)\))?/;
  let rest = s;
  while (rest) { const m = rest.match(re); if (!m) throw new Error('dom.mjs cannot read the selector "' + s + '"'); if (m[1]) c.tag = m[1].toLowerCase(); else if (m[2]) c.id = m[2]; else if (m[3]) c.cls.push(m[3]); else if (m[4]) c.attrs.push([m[4], m[5], m[6]]); else if (m[7]) c.pseudo.push([m[7], m[8]]); rest = rest.slice(m[0].length); }
  return c;
}
function matchCompound(e, c) {
  if (e.nodeType !== 1) return false;
  if (c.tag && c.tag !== '*' && e.localName !== c.tag) return false;
  if (c.id && e.attrs.id !== c.id) return false;
  for (const k of c.cls) if (!e.classList.contains(k)) return false;
  for (const a of c.attrs) {
    const v = e.getAttribute(a[0]); if (v === null) return false;
    if (a[1] === '=' && v !== a[2]) return false; if (a[1] === '^=' && !v.startsWith(a[2])) return false; if (a[1] === '$=' && !v.endsWith(a[2])) return false; if (a[1] === '*=' && v.indexOf(a[2]) < 0) return false; if (a[1] === '~=' && v.split(/\s+/).indexOf(a[2]) < 0) return false;
  }
  for (const p of c.pseudo) {
    if (p[0] === 'checked' && !e.checked) return false; if (p[0] === 'disabled' && !e.disabled) return false; if (p[0] === 'enabled' && e.disabled) return false;
    if (p[0] === 'first-child' && e.parentNode && e.parentNode.children[0] !== e) return false; if (p[0] === 'last-child' && e.parentNode && e.parentNode.lastElementChild !== e) return false;
    if (p[0] === 'not' && matchCompound(e, parseCompound(p[1]))) return false;
  }
  return true;
}
function parseSel(sel) { return sel.split(',').map(s => { const parts = []; for (const t of s.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/)) { if (t === '>') parts[parts.length - 1].child = true; else parts.push({ c: parseCompound(t), child: false }); } return parts; }); }
function matchChain(e, parts, i) {
  if (!matchCompound(e, parts[i].c)) return false;
  if (i === 0) return true;
  if (parts[i - 1].child) return e.parentNode && e.parentNode.nodeType === 1 ? matchChain(e.parentNode, parts, i - 1) : false;
  for (let p = e.parentNode; p && p.nodeType === 1; p = p.parentNode) if (matchChain(p, parts, i - 1)) return true;
  return false;
}
const matches = (e, sel) => parseSel(sel).some(parts => matchChain(e, parts, parts.length - 1));
function find(root, sel, first) {
  const chains = parseSel(sel), out = [];
  (function walk(n) { for (const c of n.childNodes) { if (c.nodeType !== 1) continue; if (chains.some(p => matchChain(c, p, p.length - 1))) { out.push(c); if (first) return true; } if (walk(c)) return true; } return false; })(root);
  return out;
}

// ---------- events ----------
function makeEvent(type, init) {
  const ev = { type, bubbles: true, cancelable: true, defaultPrevented: false, target: null, currentTarget: null, key: '', code: '', clientX: 0, clientY: 0, pageX: 0, pageY: 0, offsetX: 0, offsetY: 0, button: 0, buttons: 0, pointerId: 1, pointerType: 'mouse', deltaY: 0, deltaX: 0,
    ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, isPrimary: true, detail: null, timeStamp: G.performance.now(),
    // events made by code are not the trainee's (isTrusted false, as in a browser); element.click(), app.input and app.fire
    // stand for the trainee and make trusted ones
    isTrusted: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this._stop = true; }, stopImmediatePropagation() { this._stop = true; this._stopNow = true; }, composedPath() { return []; } };
  return Object.assign(ev, init || {});
}
function callListeners(map, node, ev) {
  const list = map[ev.type]; if (!list) return;
  for (const l of list.slice()) { if (ev._stopNow) break; ev.currentTarget = node; if (typeof l.fn === 'function') l.fn.call(node, ev); else if (l.fn && l.fn.handleEvent) l.fn.handleEvent(ev); if (l.once) { const i = list.indexOf(l); if (i >= 0) list.splice(i, 1); } }
}
const addL = (map, t, fn, o) => { if (!fn) return; (map[t] = map[t] || []).push({ fn, once: !!(o && o.once), capture: o === true || !!(o && o.capture) }); };
const remL = (map, t, fn) => { const l = map[t]; if (!l) return; const i = l.findIndex(x => x.fn === fn); if (i >= 0) l.splice(i, 1); };

class FElement extends FNode {
  constructor(tag, ns) {
    super(1, ns ? tag : String(tag).toUpperCase());
    this.tagName = this.nodeName; this.localName = String(tag).toLowerCase(); this._ns = ns || null; this.namespaceURI = ns || 'http://www.w3.org/1999/xhtml';
    this.attrs = {}; this.style = new Style(); this.listeners = {}; this._html = null; this._value = undefined; this.checked = false; this.selected = false; this.files = [];
    this.scrollTop = 0; this.scrollLeft = 0; this.width = 300; this.height = 150; this.open = false; this.indeterminate = false;
    const self = this;
    this.classList = { add(...c) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); c.forEach(x => s.add(x)); self.attrs.class = [...s].join(' '); }, remove(...c) { self.attrs.class = self.className.split(/\s+/).filter(x => x && c.indexOf(x) < 0).join(' '); },
      contains(c) { return self.className.split(/\s+/).indexOf(c) >= 0; }, toggle(c, on) { const has = this.contains(c), want = on === undefined ? !has : !!on; if (want) this.add(c); else this.remove(c); return want; } };
    this.dataset = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? self.attrs['data-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())] : undefined), set: (o, k, v) => { self.attrs['data-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())] = String(v); return true; }, has: (o, k) => ('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase())) in self.attrs });
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'value') this._value = String(v); if (k === 'checked') this.checked = true; if (k === 'selected') this.selected = true; if (k === 'width' || k === 'height') this[k] = Number(v) || 0; }
  setAttributeNS(ns, k, v) { this.setAttribute(k, v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  getAttributeNS(ns, k) { return this.getAttribute(k); }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, on) { const want = on === undefined ? !(k in this.attrs) : !!on; if (want) this.attrs[k] = ''; else delete this.attrs[k]; return want; }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = String(v); }
  get hidden() { return 'hidden' in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get disabled() { return 'disabled' in this.attrs; } set disabled(v) { if (v) this.attrs.disabled = ''; else delete this.attrs.disabled; }
  get href() { return this.attrs.href || ''; } set href(v) { this.attrs.href = String(v); }
  get title() { return this.attrs.title || ''; } set title(v) { this.attrs.title = String(v); }
  get type() { return this.attrs.type || (this.localName === 'input' ? 'text' : this.localName === 'button' ? 'submit' : ''); } set type(v) { this.attrs.type = String(v); }
  get name() { return this.attrs.name || ''; } set name(v) { this.attrs.name = String(v); }
  get htmlFor() { return this.attrs['for'] || ''; } set htmlFor(v) { this.attrs['for'] = String(v); }
  get tabIndex() { return Number(this.attrs.tabindex || 0); } set tabIndex(v) { this.attrs.tabindex = String(v); }
  get placeholder() { return this.attrs.placeholder || ''; } set placeholder(v) { this.attrs.placeholder = String(v); }
  get options() { return find(this, 'option', false); }
  get selectedIndex() { const o = this.options, v = this.value; const i = o.findIndex(x => x.value === v); return i; }
  set selectedIndex(i) { const o = this.options[i]; if (o) this._value = o.value; }
  get selectedOptions() { const v = this.value; return this.options.filter(o => o.value === v); }
  get value() {
    if (this.localName === 'option') return 'value' in this.attrs ? this.attrs.value : this.textContent;
    if (this.localName === 'select') { const o = this.options; if (this._value !== undefined && o.some(x => x.value === this._value)) return this._value; const s = o.find(x => x.selected) || o[0]; return s ? s.value : ''; }
    return this._value === undefined ? '' : this._value;
  }
  set value(v) { this._value = v === null || v === undefined ? '' : String(v); }
  get valueAsNumber() { return parseFloat(this.value); } set valueAsNumber(v) { this._value = String(v); }
  get innerHTML() { return this._html !== null ? this._html : this.childNodes.map(c => (c.nodeType === 3 ? c._text : c.outerHTML)).join(''); }
  set innerHTML(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._html = String(v); }
  get outerHTML() { return '<' + this.localName + Object.keys(this.attrs).map(k => ' ' + k + '="' + this.attrs[k] + '"').join('') + '>' + this.innerHTML + '</' + this.localName + '>'; }
  get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
  insertAdjacentHTML(pos, html) { this._html = (this._html || '') + html; }
  insertAdjacentElement(pos, el) { if (pos === 'beforeend') this.appendChild(el); else if (pos === 'afterbegin') this.insertBefore(el, this.firstChild); else if (pos === 'beforebegin') this.parentNode.insertBefore(el, this); else this.parentNode.insertBefore(el, this.nextSibling); return el; }
  insertAdjacentText(pos, t) { this.insertAdjacentElement(pos, new FText(String(t))); }
  addEventListener(t, fn, o) { addL(this.listeners, t, fn, o); }
  removeEventListener(t, fn) { remL(this.listeners, t, fn); }
  dispatchEvent(ev) {
    if (!ev.target) ev.target = this;
    // an event that does not bubble (close, toggle, focus) still reaches a capturing listener on the document first, as in a browser
    if (ev.bubbles === false && this.isConnected && docListeners[ev.type]) callListeners({ [ev.type]: docListeners[ev.type].filter(l => l.capture) }, G.document, ev);
    const outer = G.event; G.event = ev;                  // window.event: the event being dispatched, as in a browser
    try {
      for (let n = this; n && n.nodeType === 1; n = n.parentNode) { callListeners(n.listeners, n, ev); const on = n['on' + ev.type]; if (typeof on === 'function') on.call(n, ev); if (ev._stop || ev.bubbles === false) return !ev.defaultPrevented; }
      if (this.isConnected) { callListeners(docListeners, G.document, ev); if (!ev._stop) callListeners(winListeners, G, ev); }
      return !ev.defaultPrevented;
    } finally { G.event = outer; }
  }
  click() {
    if (this.disabled) return;
    if (this.localName === 'input' && (this.type === 'checkbox' || this.type === 'radio')) { this.checked = this.type === 'radio' ? true : !this.checked; }
    const ev = makeEvent('click', { isTrusted: true }); this.dispatchEvent(ev);
    if (this.localName === 'input' && (this.type === 'checkbox' || this.type === 'radio')) { this.dispatchEvent(makeEvent('input', { isTrusted: true })); this.dispatchEvent(makeEvent('change', { isTrusted: true })); }
    if (!ev.defaultPrevented) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (n.localName === 'a' && (n.attrs.href || '').charAt(0) === '#') { G.location.hash = n.attrs.href; break; } }
    if (this.localName === 'summary' && this.parentNode) { this.parentNode.open = !this.parentNode.open; this.parentNode.dispatchEvent(makeEvent('toggle', { bubbles: false })); }
  }
  focus() { G.document.activeElement = this; this.dispatchEvent(makeEvent('focus', { bubbles: false })); } blur() { this.dispatchEvent(makeEvent('blur', { bubbles: false })); } select() {} scrollIntoView() {} scrollTo() {} scrollBy() {}
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; } requestFullscreen() { return Promise.resolve(); }
  animate() { return { cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null }; }
  get clientWidth() { return this.localName === 'canvas' ? this.width : 960; } get clientHeight() { return this.localName === 'canvas' ? this.height : 540; }
  get offsetWidth() { return this.clientWidth; } get offsetHeight() { return this.clientHeight; } get scrollWidth() { return this.clientWidth; } get scrollHeight() { return this.clientHeight; }
  get offsetTop() { return 0; } get offsetLeft() { return 0; } get offsetParent() { return this.parentNode; }
  getBoundingClientRect() { const w = this.clientWidth, h = this.clientHeight; return { left: 0, top: 0, x: 0, y: 0, width: w, height: h, right: w, bottom: h }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
  querySelector(s) { return find(this, s, true)[0] || null; } querySelectorAll(s) { return find(this, s, false); }
  getElementsByTagName(t) { return find(this, t, false); } getElementsByClassName(c) { return find(this, '.' + c, false); }
  matches(s) { return matches(this, s); } closest(s) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, s)) return n; return null; }
  getContext(kind) { (this._kinds || (this._kinds = new Set())).add(String(kind)); if (kind !== '2d') return null; return this._ctx || (this._ctx = ctx2d(this)); }
  toDataURL() { return 'data:image/png;base64,'; } toBlob(cb) { cb(new Blob([])); } transferControlToOffscreen() { throw new Error('not supported in dom.mjs'); }
  getBBox() { return { x: 0, y: 0, width: 100, height: 20 }; } getTotalLength() { return 100; } getPointAtLength() { return { x: 0, y: 0 }; } getComputedTextLength() { return 6.5 * this.textContent.length; } getScreenCTM() { return null; } createSVGPoint() { return { x: 0, y: 0, matrixTransform() { return { x: 0, y: 0 }; } }; }
  insertRow() { return this.appendChild(new FElement('tr')); } insertCell() { return this.appendChild(new FElement('td')); }
  showModal() { this.open = true; } show() { this.open = true; } close() { this.open = false; this.dispatchEvent(makeEvent('close', { bubbles: false })); }
  reset() {} submit() {} play() { return Promise.resolve(); } pause() {} load() {} checkValidity() { return true; } reportValidity() { return true; } setCustomValidity() {} setSelectionRange() {}
}

function install() {
  if (installed) return; installed = true;
  const html = new FElement('html'), head = new FElement('head'), body = new FElement('body');
  html.appendChild(head); html.appendChild(body);
  const document = {
    documentElement: html, head, body, activeElement: body, visibilityState: 'visible', hidden: false, title: '', cookie: '', readyState: 'complete', fonts: { ready: Promise.resolve(), load: async () => [], check: () => true },
    createElement: t => new FElement(t), createElementNS: (ns, t) => new FElement(t, ns), createTextNode: s => new FText(String(s)), createDocumentFragment: () => new FFragment(), createComment: s => { const n = new FNode(8, '#comment'); n._text = s; return n; },
    getElementById: id => find(html, '#' + id, true)[0] || null, querySelector: s => find(html, s, true)[0] || null, querySelectorAll: s => find(html, s, false),
    getElementsByTagName: t => find(html, t, false), getElementsByClassName: c => find(html, '.' + c, false),
    addEventListener: (t, fn, o) => addL(docListeners, t, fn, o), removeEventListener: (t, fn) => remL(docListeners, t, fn), dispatchEvent: ev => { callListeners(docListeners, document, ev); return true; },
    execCommand: () => false, getSelection: () => ({ removeAllRanges() {}, addRange() {}, toString: () => '' }), createRange: () => ({ selectNodeContents() {}, setStart() {}, setEnd() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }), elementFromPoint: () => null, exitFullscreen: () => Promise.resolve(),
  };
  const location = { href: 'http://localhost/', origin: 'http://localhost', protocol: 'http:', host: 'localhost', hostname: 'localhost', pathname: '/', search: '', _hash: '', reload() {}, assign() {}, replace() {},
    get hash() { return this._hash; }, set hash(v) { const n = v ? (String(v).charAt(0) === '#' ? String(v) : '#' + v) : ''; if (n === this._hash) return; const old = this._hash; this._hash = n; callListeners(winListeners, G, makeEvent('hashchange', { oldURL: old, newURL: n })); } };
  const obs = class { constructor(cb) { this.cb = cb; } observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  // boot({ observers: true }): a ResizeObserver or IntersectionObserver reports once, on the next frame after observe(), as a
  // browser does (the element's first size; in view). Off by default, so tests written without it see what they always saw.
  const first = class extends obs {
    constructor(cb) { super(cb); this.els = new Set(); }
    observe(el) {
      if (!observersOn || !el) return;
      this.els.add(el);
      rafQ.push({ id: ++rafId, fn: () => {
        if (!this.els.has(el)) return;
        const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 };
        const size = [{ inlineSize: r.width, blockSize: r.height }];
        try { this.cb([{ target: el, contentRect: r, borderBoxSize: size, contentBoxSize: size, boundingClientRect: r, isIntersecting: true, intersectionRatio: 1 }], this); }
        catch (e) { console.error(e); }
      } });
    }
    unobserve(el) { this.els.delete(el); } disconnect() { this.els.clear(); }
  };
  const def = (k, v) => { try { Object.defineProperty(G, k, { value: v, writable: true, configurable: true }); } catch (e) { G[k] = v; } };
  def('window', G); def('self', G); def('document', document); def('location', location);
  def('navigator', { hardwareConcurrency: 4, userAgent: 'node-dom-stand-in', language: 'en-AU', maxTouchPoints: 0, clipboard: { writeText: async () => {}, readText: async () => '' }, onLine: true });
  realLS = makeStore(); def('localStorage', realLS); def('sessionStorage', makeStore());
  def('requestAnimationFrame', fn => { rafQ.push({ id: ++rafId, fn }); return rafId; }); def('cancelAnimationFrame', id => { rafQ = rafQ.filter(r => r.id !== id); });
  def('getComputedStyle', () => ({ getPropertyValue: n => (/font/.test(n) ? 'sans-serif' : '#808080'), color: '#808080', backgroundColor: '#ffffff', fontSize: '14px', fontFamily: 'sans-serif', display: 'block' }));
  def('matchMedia', q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  def('MutationObserver', obs); def('ResizeObserver', first); def('IntersectionObserver', first);
  def('Node', FNode); def('Element', FElement); def('HTMLElement', FElement); def('HTMLCanvasElement', FElement); def('SVGElement', FElement); def('HTMLInputElement', FElement); def('Text', FText); def('DocumentFragment', FFragment);
  const Ev = function (type, init) { return makeEvent(type, init); };
  for (const k of ['Event', 'CustomEvent', 'MouseEvent', 'KeyboardEvent', 'PointerEvent', 'InputEvent', 'WheelEvent', 'TouchEvent']) def(k, Ev);
  def('Image', class { constructor() { this.width = 0; this.height = 0; this.complete = false; } set src(v) { this._src = v; } get src() { return this._src; } addEventListener() {} decode() { return Promise.resolve(); } });
  def('FileReader', class { readAsText(f) { Promise.resolve(f && f.text ? f.text() : '').then(t => { this.result = t; if (this.onload) this.onload({ target: this }); }); } readAsArrayBuffer(f) { Promise.resolve(f && f.arrayBuffer ? f.arrayBuffer() : new ArrayBuffer(0)).then(t => { this.result = t; if (this.onload) this.onload({ target: this }); }); } readAsDataURL() { this.result = 'data:,'; if (this.onload) this.onload({ target: this }); } addEventListener(t, fn) { this['on' + t] = fn; } });
  def('innerWidth', 1280); def('innerHeight', 800); def('devicePixelRatio', 1); def('scrollX', 0); def('scrollY', 0); def('pageYOffset', 0);
  def('scrollTo', () => {}); def('scrollBy', () => {}); def('alert', () => {}); def('confirm', () => true); def('prompt', () => null); def('open', () => null); def('print', () => {});
  def('getSelection', document.getSelection); def('history', { pushState() {}, replaceState() {}, back() {}, forward() {}, state: null, length: 1 }); def('screen', { width: 1280, height: 800, availWidth: 1280, availHeight: 800 });
  def('CSS', { supports: () => false, escape: s => String(s) });
  const P2 = class {}; for (const k of ['moveTo', 'lineTo', 'rect', 'arc', 'arcTo', 'closePath', 'addPath', 'bezierCurveTo', 'quadraticCurveTo', 'ellipse', 'roundRect']) P2.prototype[k] = function () {};
  def('Path2D', P2);
  def('OffscreenCanvas', class { constructor(w, h) { this.width = w; this.height = h; } getContext(k) { return k === '2d' ? (this._c || (this._c = ctx2d(this))) : null; } transferToImageBitmap() { return {}; } });
  def('ImageData', class { constructor(a, b, c) { if (typeof a === 'number') { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); } else { this.data = a; this.width = b; this.height = c || a.length / 4 / b; } } });
  def('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  def('addEventListener', (t, fn, o) => addL(winListeners, t, fn, o)); def('removeEventListener', (t, fn) => remL(winListeners, t, fn)); def('dispatchEvent', ev => { callListeners(winListeners, G, ev); return true; });
  if (!G.URL.createObjectURL) G.URL.createObjectURL = () => 'blob:stand-in'; if (!G.URL.revokeObjectURL) G.URL.revokeObjectURL = () => {};
}

// the page skeleton of src/page.html: a sidebar (brand, #nav, #side-foot), its backdrop, and the content column (top bar, #view)
function skeleton(o) {
  install();
  const document = G.document, body = document.body;
  const mk = (tag, id, parent, cls) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; (parent || body).appendChild(e); return e; };
  const appEl = mk('div', 'app', null, 'app');
  const skip = mk('a', 'skip-link', appEl, 'skip-link'); skip.setAttribute('href', '#view'); skip.textContent = 'Skip to main content';
  const side = mk('aside', 'side', appEl, 'side'), sideHead = mk('div', null, side, 'side-head');
  mk('a', null, sideHead, 'brand').setAttribute('href', '#home'); mk('button', 'side-close', sideHead, 'top-btn side-close').setAttribute('type', 'button');
  mk('nav', 'nav', side, 'side-nav'); mk('div', 'side-foot', side, 'side-foot');
  mk('div', 'side-scrim', appEl, 'side-scrim').hidden = true;
  const shell = mk('div', 'shell', appEl, 'shell'), top = mk('header', null, shell, 'top'), topIn = mk('div', null, top, 'top-in');
  mk('button', 'top-menu', topIn, 'top-btn top-menu').setAttribute('type', 'button'); mk('nav', 'crumbs', topIn, 'crumbs');
  mk('div', 'top-tools', topIn, 'top-tools'); mk('div', 'top-meta', topIn, 'top-meta');
  mk('main', 'view', shell).setAttribute('tabindex', '-1'); mk('div', 'toasts', appEl);
  { const an = mk('div', 'announcer', appEl, 'sr'); an.setAttribute('role', 'status'); an.setAttribute('aria-live', 'polite'); an.setAttribute('aria-atomic', 'true'); }      // the shell's status region
  unguardStorage();                                       // a guard from an earlier boot in this process is lifted first
  if (o.storage) for (const k of Object.keys(o.storage)) G.localStorage.setItem(k, o.storage[k]);
  if (o.storageFails) guardStorage(o.storageFails);       // after the fill, so a stored state can exist that then cannot be read
  if (o.workers) G.Worker = StandInWorker; else delete G.Worker;
  observersOn = !!o.observers;
  return { document, mk };
}
function makeApp(document, errors, consoleErrors, files) {
  const el = t => (typeof t === 'string' ? (document.querySelector(t) || (() => { throw new Error('nothing matches ' + t); })()) : t);
  const app = {
    BL: G.BL, window: G, document, errors, consoleErrors, files,
    pump(n, dt) { for (let i = 0; i < (n || 1); i++) { clock += dt || 16; const q = rafQ; rafQ = []; for (const r of q) r.fn(G.performance.now() + clock); } },
    visit(hash) { G.location.hash = ''; G.location.hash = hash; app.pump(2); return document.getElementById('view'); },
    $: s => document.querySelector(s), $$: s => document.querySelectorAll(s), text: t => String(el(t).textContent).replace(/\u00a0/g, ' '),      // the program puts a no-break space between a number and its unit; a test reads the words
   
    click(t) { el(t).click(); app.pump(1); },
    input(t, v) { const e = el(t); e.value = v; e.dispatchEvent(makeEvent('input', { isTrusted: true })); e.dispatchEvent(makeEvent('change', { isTrusted: true })); app.pump(1); },
    fire(t, type, init) { const e = el(t); e.dispatchEvent(makeEvent(type, Object.assign({ isTrusted: true }, init))); app.pump(1); },
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    // run frames until fn() is true or the time is up; for simulations that finish over many frames
    async until(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 20000)) { app.pump(1); if (fn()) return true; await new Promise(r => setTimeout(r, 2)); } return false; },
    // drawing: how many drawing calls a canvas has had, and the share of its last putImageData that is not blank (or null)
    paintCount: t => el(t)._paint || 0,
    nonBlank: t => nonBlankOf(el(t)),
    // every canvas under root (default #view): { el, id, paint, nonBlank, kinds (contexts asked for), hidden (inside [hidden]) }
    canvasReport(root) {
      const r = root ? el(root) : document.getElementById('view');
      return (r ? r.querySelectorAll('canvas') : []).map(c => ({ el: c, id: c.id || '', paint: c._paint || 0, nonBlank: nonBlankOf(c), kinds: c._kinds ? [...c._kinds] : [], hidden: !!c.closest('[hidden]') }));
    },
    // the Workers made for the simulation runner (boot({ workers: true })); stop() ends their threads
    workers: StandInWorker.all, stopWorkers() { for (const w of StandInWorker.all) w.terminate(); },
    // storage that boot({ storageFails }) made fail starts to work (the browser lets the page store again)
    unblockStorage() { unguardStorage(); },
  };
  return app;
}

// boot({ mods: 'all' | 'none' | ['mods/tank.js', ...], content: 'all' | 'none' | [...], bank: true, strict: false, start: true,
//        storage: { key: text }, workers: false })
export function boot(o) {
  o = o || {};
  const { document, mk } = skeleton(o);
  const engineFile = o.engine || 'engine.js', engineSrc = readFileSync(join(src, engineFile), 'utf8');
  mk('script', 'src-engine').textContent = engineSrc;
  const errors = [], consoleErrors = [];
  const realError = console.error;
  console.error = (...a) => { consoleErrors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); if (!o.quiet) realError('[console.error]', ...a); };
  // a file that fails to load is recorded as the built page records it (BL.loadErrors), and the next file still runs
  G.BL_LOAD_ERRORS = [];
  const run = f => { try { vm.runInThisContext(readFileSync(join(src, f), 'utf8'), { filename: f }); return true; } catch (e) { errors.push({ file: f, error: e }); G.BL_LOAD_ERRORS.push({ file: f, message: String(e && e.message ? e.message : e) }); if (o.strict) throw e; return false; } };
  run(engineFile); run('levels.js');
  const pick = (list, want, def) => { const w = want === undefined ? def : want; return w === 'all' ? list : w === 'none' ? [] : list.filter(f => w.indexOf(f) >= 0); };
  const all = sources(), mods = pick(all.filter(f => f.startsWith('mods/')), o.mods, 'none'), content = pick(all.filter(f => f.startsWith('content/')), o.content, 'none');
  const files = BASE.filter(f => existsSync(join(src, f))).concat(mods, content, o.start === false ? [] : ['app.js']);
  for (const f of files) {
    run(f);
    if (f === 'core.js') {
      let bank = [];
      const bd = join(lab, 'bank');
      if (o.bank !== false && existsSync(bd)) for (const b of readdirSync(bd).filter(x => x.endsWith('.json')).sort()) { try { bank = bank.concat(JSON.parse(readFileSync(join(bd, b), 'utf8'))); } catch (e) { errors.push({ file: 'bank/' + b, error: e }); } }
      G.BL.BANK = bank;
      const bf = join(lab, 'validation', 'benchmarks.json');
      if (existsSync(bf)) { try { G.BL.BENCHMARKS = JSON.parse(readFileSync(bf, 'utf8')); } catch (e) { errors.push({ file: 'validation/benchmarks.json', error: e }); } }
      G.BL.onViewError = (name, e) => errors.push({ file: 'view:' + name, error: e });
    }
  }
  return makeApp(document, errors, consoleErrors, files);
}

// bootPage(html, { storage, workers, quiet }): runs the <script> elements of a built page (build.mjs output) in order. As in a
// browser, an error that escapes one script is reported to the window's error listeners and the next script still runs.
export function bootPage(html, o) {
  o = o || {};
  const { document, mk } = skeleton(o);
  const errors = [], consoleErrors = [];
  const realError = console.error;
  console.error = (...a) => { consoleErrors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); if (!o.quiet) realError('[console.error]', ...a); };
  const scripts = [...String(html).matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
  scripts.forEach((m, i) => {
    const attrs = m[1] || '', idm = /\sid\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const type = (/\stype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1] || '').toLowerCase();
    if (idm) {
      const script = mk('script', idm[1]);
      if (type) script.setAttribute('type', type);
      script.textContent = m[2];
    }
    // The offline bundle and notices are data blocks. Keep their source text
    // available to the page without executing it as a classic script.
    if (type === 'application/octet-stream' || type === 'text/plain') return;
    try { vm.runInThisContext(m[2], { filename: 'page-script-' + (idm ? idm[1] : i) }); }
    catch (e) { errors.push({ file: 'page-script-' + i, error: e }); G.dispatchEvent(makeEvent('error', { error: e, message: String(e && e.message ? e.message : e), bubbles: false })); }
  });
  return makeApp(document, errors, consoleErrors, scripts.map((m, i) => 'page-script-' + i));
}
export { makeEvent };
