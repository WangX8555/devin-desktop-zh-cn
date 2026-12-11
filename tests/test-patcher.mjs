import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devin-zh-patcher-'));
const app = path.join(tmp, 'resources', 'app');
const host = path.join(app, 'out', 'vs', 'workbench', 'devin-webapp-host');
const assets = path.join(host, 'assets');
fs.mkdirSync(assets, { recursive: true });
fs.writeFileSync(path.join(app, 'product.json'), JSON.stringify({ version: 'test' }), 'utf8');

const registryName = 'chunk-entry-host-standalone-test.js';
const indexName = 'chunk-entry-host-index-test.js';
const registryOriginal = 'const Lu=[{code:`en`,label:`English`},{code:`ja`,label:`日本語`,translation:()=>import(`./chunk-ja-test.js`)}];function mR(){return localStorage.getItem(kB)||`en`}function Mf(){let t={en:{translation:Zu,review:Qu}};return ut.use(Xd).init({resources:t,lng:`en`,fallbackLng:`en`}),ut}export{Lu,ut as Kf};\n';
const indexOriginal = 'import{Kf as oc}from"./chunk-entry-host-standalone-test.js";const flag=features.get(`enable-localization`);async function init(i){if(!i){to(`en`);return}to(i)}init(flag);function mount(s,I){return s.ready.then(()=>{I.render()})}\n';
fs.writeFileSync(path.join(assets, registryName), registryOriginal, 'utf8');
fs.writeFileSync(path.join(assets, indexName), indexOriginal, 'utf8');
fs.writeFileSync(path.join(host, 'index.js'), `import{t as x}from"./assets/${indexName}";import"./assets/${registryName}";x();\n`, 'utf8');

const state = path.join(tmp, 'state');
function run(extra = []) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'patch-webapp.mjs'), '--devin-root', tmp, ...extra], {
    encoding: 'utf8',
    env: { ...process.env, DEVIN_ZH_STATE: state, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 120000,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r;
}

let r = run();
assert.equal(r.status, 0, 'apply failed');
const registryPatched = fs.readFileSync(path.join(assets, registryName), 'utf8');
const indexPatched = fs.readFileSync(path.join(assets, indexName), 'utf8');
assert.match(registryPatched, /chunk-zh-fusion\.js/);
assert.match(registryPatched, /localStorage\.getItem\(kB\)\|\|`zh`/);
assert.equal(indexPatched.includes('if(!i){to(`en`);return}'), false);
assert.equal(fs.existsSync(path.join(assets, 'chunk-zh-fusion.js')), true);
assert.equal(fs.existsSync(path.join(assets, 'chunk-zh-review-fusion.js')), true);
assert.equal(fs.existsSync(path.join(assets, 'chunk-zh-dom-injector.js')), true);
assert.match(indexPatched, /chunk-zh-dom-injector\.js/);
assert.equal(indexPatched.includes('s.ready.then(async()=>{oc.isInitialized||await new Promise('), true);
assert.equal(indexPatched.includes('setInterval'), true);
assert.equal(fs.existsSync(path.join(state, 'backups', 'webapp', 'backup-manifest.json')), true);

r = run();
assert.equal(r.status, 0, 'second apply failed');
r = run(['--verify']);
assert.equal(r.status, 0, 'verify failed');
r = run(['--restore']);
assert.equal(r.status, 0, 'restore failed');
assert.equal(fs.readFileSync(path.join(assets, registryName), 'utf8'), registryOriginal);
assert.equal(fs.readFileSync(path.join(assets, indexName), 'utf8'), indexOriginal);
assert.equal(fs.existsSync(path.join(assets, 'chunk-zh-fusion.js')), false);
assert.equal(fs.existsSync(path.join(assets, 'chunk-zh-review-fusion.js')), false);
assert.equal(fs.existsSync(path.join(assets, 'chunk-zh-dom-injector.js')), false);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS test-patcher');
