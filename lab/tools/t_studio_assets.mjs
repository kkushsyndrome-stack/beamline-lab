// Node-only product checks. Run after build.mjs; --dir selects an isolated BL_OUT.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash, webcrypto } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { lab, sources } from './files.mjs';
const i = process.argv.indexOf('--dir'),
  dir = i < 0 ? lab : resolve(process.argv[i + 1]);
const vendor = n => readFileSync(join(lab, 'vendor/studio', n));
const hash = b => createHash('sha256').update(b).digest('hex');
let failed = 0,
  passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log('ok    ' + name);
  } catch (e) {
    failed++;
    console.error('FAIL  ' + name + '  ' + e.message);
  }
}
const bundle = vendor('babylon.min.js'),
  digest = vendor('babylon.sha256').toString();
await check('pinned vendor package, lock and bundle checksum', () => {
  const pkg = JSON.parse(vendor('package.json')),
    lock = JSON.parse(vendor('package-lock.json'));
  assert.deepEqual(pkg.devDependencies, { '@babylonjs/core': '9.40.0', esbuild: '0.28.2' });
  assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0);
  for (const [name, version] of Object.entries(pkg.devDependencies)) {
    const p = lock.packages['node_modules/' + name];
    assert.equal(p.version, version);
    assert.equal(new URL(p.resolved).hostname, 'registry.npmjs.org');
    assert.match(p.integrity, /^sha512-/);
  }
  assert.match(digest, /^[a-f0-9]{64}\n$/);
  assert.equal(hash(bundle) + '\n', digest);
  assert.equal(sources().filter(f => f === 'studio.js').length, 1);
});
const licence = ['NOTICE.babylon.txt', 'LICENSE.babylon.txt', 'LICENSE.esbuild.txt'].map(n => vendor(n).toString()).join('\n\n');
function scripts(html) {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].map(m => ({
    attributes: Object.fromEntries([...m[1].matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(a => [a[1].toLowerCase(), a[2] ?? a[3]])),
    code: m[2]
  }));
}
function loaderContext(code, payload) {
  const calls = { scripts: 0, external: [], reads: [] },
    data = { textContent: payload };
  const blocked =
    name =>
    (...args) => {
      calls.external.push(name);
      throw Error('Unexpected external operation: ' + name);
    };
  const context = vm.createContext({
    BL: {},
    console,
    Blob,
    Response,
    DecompressionStream,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    atob,
    crypto: webcrypto,
    setTimeout,
    clearTimeout,
    fetch: blocked('fetch'),
    XMLHttpRequest: blocked('XHR'),
    WebSocket: blocked('WebSocket'),
    Worker: blocked('Worker')
  });
  context.window = context;
  context.self = context;
  context.document = {
    getElementById(id) {
      calls.reads.push(id);
      assert.equal(id, 'bl-studio-data');
      return data;
    },
    createElement(type) {
      assert.equal(type, 'script');
      return {
        textContent: '',
        remove() {},
        set src(url) {
          calls.external.push(url);
          throw Error('External script URL');
        }
      };
    },
    head: {
      appendChild(script) {
        calls.scripts++;
        new vm.Script(script.textContent).runInContext(context, { timeout: 10000 });
      }
    }
  };
  new vm.Script(code).runInContext(context, { timeout: 10000 });
  assert.deepEqual(context.BL_LOAD_ERRORS, undefined);
  return { context, calls, data };
}
for (const file of ['beamline-lab.html', 'Beamline-Lab-desktop.html']) {
  const path = join(dir, file);
  if (!existsSync(path)) {
    console.log('skip  ' + file + ' not built; run node lab/build.mjs first');
    continue;
  }
  await check(file + ' exact inert payload and upstream notices', () => {
    const all = scripts(readFileSync(path, 'utf8')),
      data = all.filter(s => s.attributes.id === 'bl-studio-data'),
      notices = all.filter(s => s.attributes.id === 'bl-studio-licence');
    assert.equal(data.length, 1);
    assert.equal(notices.length, 1);
    assert.equal(data[0].attributes.type, 'application/octet-stream');
    assert.equal(notices[0].attributes.type, 'text/plain');
    const compressed = Buffer.from(data[0].code.trim(), 'base64');
    assert.deepEqual(gunzipSync(compressed), bundle, 'stale or damaged embedded engine');
    assert.equal(compressed.readUInt32LE(4), 0, 'Studio gzip header must omit the build time');
    assert.equal(compressed[9], 255, 'Studio gzip header must be independent of the build OS');
    assert.equal(notices[0].code, licence, 'stale or missing redistribution notices');
    assert.match(notices[0].code, /Apache License/);
  });
  await check(file + ' lazy single dependency, offline execution and tamper rejection', async () => {
    const all = scripts(readFileSync(path, 'utf8')),
      payload = all.find(s => s.attributes.id === 'bl-studio-data')?.code;
    assert.ok(payload, 'missing embedded engine');
    const executable = all
      .filter(s => !s.attributes.type || /^(?:text|application)\/javascript$/i.test(s.attributes.type))
      .map(s => s.code)
      .join('\n');
    // Build source labels delimit modules; the regression exercises the shipped
    // loader, rather than matching its implementation or running another copy.
    const modules = [...executable.matchAll(/^\/\/ ---- ([^\r\n]+)\r?\n/gm)],
      hits = modules.filter(m => m[1] === 'studio.js');
    assert.equal(hits.length, 1, 'one internal loader');
    const start = hits[0].index + hits[0][0].length,
      next = modules.find(m => m.index > hits[0].index);
    const code = executable.slice(start, next?.index);
    const { context, calls } = loaderContext(code, payload);
    assert.equal(context.BLStudioEngine, undefined);
    assert.equal(calls.scripts, 0);
    assert.deepEqual(calls.reads, []);
    const a = context.BL.studio.load(),
      b = context.BL.studio.load();
    assert.equal(a, b, 'concurrent requests must share one promise');
    const api = await a;
    assert.equal(api.Engine.Version, '9.40.0');
    assert.equal(api, context.BLStudioEngine);
    assert.equal(await context.BL.studio.load(), api);
    assert.equal(calls.scripts, 1);
    assert.deepEqual(calls.external, []);
    assert.deepEqual(calls.reads, ['bl-studio-data']);
    const bad = loaderContext(code, gzipSync(Buffer.from('window.__tampered=true;')).toString('base64'));
    await assert.rejects(bad.context.BL.studio.load(), /integrity/i);
    assert.equal(bad.calls.scripts, 0);
    assert.equal(bad.context.__tampered, undefined);
    assert.equal(bad.context.BLStudioEngine, undefined);
    bad.data.textContent = payload;
    assert.equal((await bad.context.BL.studio.load()).Engine.Version, '9.40.0', 'retry after rejected payload');
    assert.equal(bad.calls.scripts, 1);
    assert.deepEqual(bad.calls.external, []);
  });
}
await check('built-page harness exposes inert data and still reports executable script errors', async () => {
  const { bootPage } = await import('./dom.mjs');
  const original = console.error;
  try {
    const page = bootPage([
      '<script>window.steps = ["before"]</script>',
      '<script type="application/octet-stream" id="bl-studio-data">binary data</script>',
      '<script type="text/plain" id="bl-studio-licence">window.steps.push("wrong")</script>',
      '<script type="text/javascript">throw Error("expected script error")</script>',
      '<script>window.steps.push("after")</script>'
    ].join('\n'), { quiet: true });
    assert.equal(page.$('#bl-studio-data').textContent, 'binary data');
    assert.equal(page.$('#bl-studio-licence').textContent, 'window.steps.push("wrong")');
    assert.deepEqual(page.window.steps, ['before', 'after']);
    assert.deepEqual(page.errors.map(e => e.error.message), ['expected script error']);
  } finally {
    console.error = original;
  }
});
console.log('Studio assets: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
