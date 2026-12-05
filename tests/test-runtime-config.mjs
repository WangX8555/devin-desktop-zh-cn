import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devin-zh-runtime-'));
const home = path.join(tmp, 'home');
const state = path.join(tmp, 'state');
fs.mkdirSync(path.join(home, '.devin'), { recursive: true });
const argvPath = path.join(home, '.devin', 'argv.json');
fs.writeFileSync(argvPath, '// comment\n{\n  "enable-crash-reporter": true,\n  "crash-reporter-id": "abc"\n}\n', 'utf8');

function run(extra = []) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'configure-runtime.mjs'), ...extra], {
    encoding: 'utf8',
    env: { ...process.env, DEVIN_ZH_USER_HOME: home, DEVIN_ZH_STATE: state, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 30000,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r;
}
function text() { return fs.readFileSync(argvPath, 'utf8'); }

let r = run();
assert.equal(r.status, 0, 'install failed');
assert.match(text(), /"locale"\s*:\s*"zh-cn"/);
assert.match(text(), /"crash-reporter-id"\s*:\s*"abc"/);
r = run(['--verify']);
assert.equal(r.status, 0, 'verify failed');
r = run(['--uninstall']);
assert.equal(r.status, 0, 'uninstall failed');
assert.match(text(), /"locale"\s*:\s*"en"/);
assert.match(text(), /"crash-reporter-id"\s*:\s*"abc"/);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS test-runtime-config');
