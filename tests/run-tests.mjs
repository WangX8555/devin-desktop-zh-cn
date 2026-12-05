import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tests = [
  'test-quality.mjs',
  'test-install-pack.mjs',
  'test-runtime-config.mjs',
  'test-patcher.mjs',
  'test-dom-injector.mjs',
];
let failed = 0;
for (const file of fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.mjs')).map(f => path.join('src', f))
  .concat(fs.readdirSync(path.join(ROOT, 'tools')).filter(f => f.endsWith('.mjs')).map(f => path.join('tools', f)))) {
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, file)], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error('FAIL syntax', file, r.stderr || r.stdout);
    failed++;
  }
}
for (const test of tests) {
  console.log(`\n--- ${test} ---`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tests', test)], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 120000,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) failed++;
}
if (failed) {
  console.error(`\n${failed} test step(s) failed`);
  process.exit(1);
}
console.log('\nAll tests passed.');
