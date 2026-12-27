import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const here = dirname(fileURLToPath(import.meta.url));
// An optional dependency directory keeps maintenance installs outside the checked-in vendor folder.
const modules = process.argv[2] ? resolve(process.argv[2]) : resolve(here, 'node_modules');
const require = createRequire(resolve(modules, '../package.json'));
for (const [name, version] of [['@babylonjs/core','9.40.0'],['esbuild','0.28.2']]) {
  const actual = JSON.parse(readFileSync(resolve(modules, name, 'package.json'), 'utf8')).version;
  if (actual !== version) throw new Error(name + ' must be exactly ' + version + ', got ' + actual);
}
const { build } = require('esbuild');
const result = await build({ absWorkingDir: here, entryPoints: ['entry.mjs'], nodePaths: [modules],
  bundle: true, format: 'iife', globalName: 'window.BLStudioEngine', platform: 'browser', target: ['es2020'],
  minify: true, treeShaking: true, splitting: false, sourcemap: false, legalComments: 'none',
  banner: {js: '/*! Babylon.js 9.40.0 | Copyright The Babylon.js team | Apache-2.0 | See LICENSE.babylon.txt and NOTICE.babylon.txt */'},
  metafile: true, write: false, outfile: 'babylon.min.js' });
const output = result.outputFiles[0].contents;
const sha256 = createHash('sha256').update(output).digest('hex');
for (const file of Object.values(result.metafile.outputs)) {
  if (file.imports.length) throw new Error('External or unresolved bundle import');
}
const text = new TextDecoder().decode(output);
if (/\bimport\s*\(|sourceMappingURL/.test(text)) throw new Error('Unexpected dynamic import or source map');
writeFileSync(resolve(here, 'babylon.min.js'), output);
writeFileSync(resolve(here, 'babylon.sha256'), sha256 + '\n');
writeFileSync(resolve(here, 'LICENSE.esbuild.txt'), readFileSync(resolve(modules, 'esbuild/LICENSE.md')));
for (const [source, dest] of [['license.md','LICENSE.babylon.txt'],['NOTICE.md','NOTICE.babylon.txt']]) {
  writeFileSync(resolve(here, dest), readFileSync(resolve(modules, '@babylonjs/core', source)));
}
console.log(JSON.stringify({bytes:output.byteLength,sha256, modules:Object.keys(result.metafile.inputs).length}));
