// Called by upgrade.ps1 only; launches the active installed EXE via driver.mjs.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, join, dirname, basename, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { launch, profile, local } from './driver.mjs';

const [action, rawWorkspace, phase] = process.argv.slice(2);
assert(['seed', 'check'].includes(action), 'Expected seed or check');
assert(rawWorkspace && /^[a-z][a-z0-9-]*$/.test(phase || ''), 'Workspace and phase required');
const workspace = resolve(rawWorkspace), setup = resolve(local, 'setup');
assert.equal(dirname(workspace), setup);
assert.match(basename(workspace), /^run-[a-f0-9]{32}$/);
function noLinks(path) {
  for (let current = resolve(path);; current = dirname(current)) {
    assert(!lstatSync(current).isSymbolicLink(), 'Linked test path refused: ' + current);
    if (dirname(current) === current) break;
  }
  assert.equal(realpathSync.native(path).toLowerCase(), resolve(path).toLowerCase());
}
noLinks(workspace);
assert.equal(readFileSync(join(workspace, '.studio-test-workspace'), 'utf8'), 'Beamline Lab Studio isolated test workspace v1');
const exe = resolve(process.env.BL_STUDIO_EXE || '');
assert(process.env.BL_STUDIO_EXE, 'BL_STUDIO_EXE must name the installed executable');
const within = relative(workspace, exe);
assert(!isAbsolute(within) && !within.startsWith('..'));
assert.equal(basename(exe), 'Beamline Lab Studio.exe');
const version = dirname(exe), payload = basename(version), root = dirname(dirname(version));
assert.match(payload, /^[a-f0-9]{64}$/);
assert.equal(basename(dirname(version)), 'versions');
assert.equal(dirname(root), workspace);
assert.match(basename(root), /^install-[a-f0-9]{32}$/);
assert.equal(readFileSync(join(root, 'active.txt'), 'utf8').trim(), payload);
noLinks(exe);
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const manifest = readFileSync(join(version, 'studio-files.txt'), 'utf8');
const expected = manifest.split(/\r?\n/).find(line => line.split('\t')[1] === basename(exe))?.split('\t')[0];
assert.equal(hash(exe), expected, 'Installed executable matches its payload manifest');
const recordFile = join(workspace, 'installed-profile.json');
let record;
if (action === 'seed') {
  assert(!existsSync(recordFile), 'Refusing to seed an existing test profile');
  record = { profile: profile(), token: randomUUID(), workspace };
  writeFileSync(join(record.profile, '.studio-installed-test-profile'), record.token);
  writeFileSync(recordFile, JSON.stringify(record, null, 2));
} else record = JSON.parse(readFileSync(recordFile, 'utf8'));
assert.equal(record.workspace, workspace);
assert.equal(dirname(record.profile), resolve(local, 'profiles'));
assert.match(basename(record.profile), /^case-/);
noLinks(record.profile);
assert.equal(readFileSync(join(record.profile, '.studio-installed-test-profile'), 'utf8'), record.token);

const s = await launch({ profile: record.profile, width: 1440, height: 960 });
try {
  assert.equal(s.exe, exe);
  assert.equal(await s.ev('Boolean(BL.desktop && window.studioFiles?.save && window.BLStudioEngine?.Engine)'), true, 'Native desktop application is healthy');
  assert.deepEqual(await s.ev('BL.loadErrors'), [], 'No failed application modules');
  if (action === 'seed') {
    assert.equal(await s.ev("BL.store.get('installedUpgradeTest', null)"), null, 'Fresh profile contains no earlier test data');
    await s.click('#ds-menu');
    await s.wait("document.querySelector('#ds-options')");
    await s.click('#ds-options');
    await s.wait("document.querySelector('#disp-theme-light')");
    await s.click('#disp-theme-light');
    await s.click('#disp-text-125');
    await s.click('#disp-close');
    await s.ev(`BL.store.set('installedUpgradeTest', ${JSON.stringify(record.token)}); BL.store.flush(); true`);
  }
  assert.equal(await s.ev("BL.store.get('installedUpgradeTest')"), record.token, 'Synthetic test marker survives application restart');
  assert.deepEqual(await s.ev("({theme:BL.store.get('theme'),text:BL.store.get('text'),appliedTheme:document.documentElement.dataset.theme,appliedText:document.documentElement.dataset.text})"),
    { theme: 'light', text: '125', appliedTheme: 'light', appliedText: '125' }, 'Recognizable real UI settings remain saved and applied');
  await s.ev("BL.go('questions'); true");
  await s.wait("document.querySelector('#go-ten')");
  if (phase === 'reupgrade') {
    const installer = join(workspace,'new-setup.exe');
    noLinks(installer);
    const attempt = spawnSync(installer,['/quiet','/test-root',root,'/rollback'],
      { windowsHide:true, timeout:30000 });
    assert.equal(attempt.status,2,'Rollback must be refused while the installed application is open');
    assert.equal(readFileSync(join(root,'active.txt'),'utf8').trim(),payload);
    assert.equal(await s.ev("BL.store.get('installedUpgradeTest')"),record.token);
    console.log('PASS running Studio prevented rollback without changing the active payload or open profile');
  }
  assert.equal(await s.ev('BL.store.ok()'), true);
  assert.deepEqual(s.errors, [], 'No renderer errors');
  assert.deepEqual(s.requests, [], 'No external renderer requests');
  const screenshot = await s.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  writeFileSync(join(workspace, phase + '.png'), Buffer.from(screenshot.data, 'base64'));
  writeFileSync(join(workspace, phase + '.json'), JSON.stringify({ phase, payload, executable: exe,
    executableSha256: hash(exe), profile: record.profile, settings: { theme: 'light', text: '125' },
    marker: record.token, route: await s.ev('BL.route()'), errors: s.errors, externalRequests: s.requests,
    timestamp: new Date().toISOString() }, null, 2));
  console.log('PASS installed program', phase, payload);
} catch (error) {
  writeFileSync(join(workspace, phase + '-failure.json'), JSON.stringify({ phase, payload,
    executable: exe, error: String(error.stack || error), errors: s.errors,
    externalRequests: s.requests, logs: s.logs() }, null, 2));
  throw error;
} finally { await s.close(); }
