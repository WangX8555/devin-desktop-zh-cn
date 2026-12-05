import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devin-zh-pack-'));
const home = path.join(tmp, 'home');
const state = path.join(tmp, 'state');
const extDir = path.join(home, '.devin', 'extensions');
fs.mkdirSync(extDir, { recursive: true });
fs.writeFileSync(path.join(extDir, 'extensions.json'), JSON.stringify([{ identifier: { id: 'other.extension' }, version: '1.0.0' }]), 'utf8');

function run(extra = []) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'install-pack.mjs'), ...extra], {
    encoding: 'utf8',
    env: {
      ...process.env,
      DEVIN_ZH_USER_HOME: home,
      DEVIN_ZH_STATE: state,
      LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
      APPDATA: path.join(home, 'AppData', 'Roaming'),
      ELECTRON_RUN_AS_NODE: '1',
    },
    timeout: 120000,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r;
}

let r = run();
assert.equal(r.status, 0, 'install failed');
const target = path.join(extDir, 'devin-zh.devin-language-pack-zh-hans-1.0.0');
assert.equal(fs.existsSync(path.join(target, 'package.json')), true);
assert.equal(fs.existsSync(path.join(target, 'translations', 'zh-cn', 'main.i18n.json')), true);
let list = JSON.parse(fs.readFileSync(path.join(extDir, 'extensions.json'), 'utf8'));
assert.equal(list.some(e => e.identifier?.id === 'devin-zh.devin-language-pack-zh-hans'), true);
assert.equal(list.some(e => e.identifier?.id === 'other.extension'), true);
const lpPath = path.join(home, 'AppData', 'Roaming', 'Devin', 'languagepacks.json');
assert.equal(fs.existsSync(lpPath), true);
let lp = JSON.parse(fs.readFileSync(lpPath, 'utf8'));
assert.equal(Boolean(lp['zh-cn']?.translations?.vscode), true);
assert.equal(fs.existsSync(lp['zh-cn'].translations.vscode), true);

r = run(['--verify']);
assert.equal(r.status, 0, 'verify failed');
r = run(['--uninstall']);
assert.equal(r.status, 0, 'uninstall failed');
assert.equal(fs.existsSync(target), false);
list = JSON.parse(fs.readFileSync(path.join(extDir, 'extensions.json'), 'utf8'));
assert.equal(list.some(e => e.identifier?.id === 'devin-zh.devin-language-pack-zh-hans'), false);
assert.equal(list.some(e => e.identifier?.id === 'other.extension'), true);
lp = JSON.parse(fs.readFileSync(lpPath, 'utf8'));
assert.equal(Boolean(lp['zh-cn']), false);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS test-install-pack');
