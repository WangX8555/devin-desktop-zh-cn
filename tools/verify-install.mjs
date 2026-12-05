// 安装状态与发布资源综合校验。退出码 0 表示全部通过。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyPack } from './install-pack.mjs';
import { verifyRuntimeConfig } from './configure-runtime.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const failures = [];
const warnings = [];

function flat(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[p] = v;
    else if (Array.isArray(v)) v.forEach((s, i) => { if (typeof s === 'string') out[`${p}.${i}`] = s; });
    else if (v && typeof v === 'object') flat(v, p, out);
  }
  return out;
}
function sig(s) {
  const vars = (s.match(/\{\{[^}]+\}\}/g) || []).sort().join('|');
  const nests = (s.match(/\$t\([^)]+\)/g) || []).sort().join('|');
  const tags = (s.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).sort().join('|');
  return vars + '#' + nests + '#' + tags;
}
function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures.push(name + (detail ? `: ${detail}` : ''));
}
function warn(name, detail = '') {
  console.log(`WARN ${name}${detail ? ' — ' + detail : ''}`);
  warnings.push(name + (detail ? `: ${detail}` : ''));
}

console.log('=== Devin 中文补丁综合校验 ===');
console.log('project:', ROOT);
console.log('runtime:', process.execPath, process.version);

let enT, zhT, enR, zhR;
try {
  enT = flat(loadJson('translations/en-translation.json'));
  zhT = flat(loadJson('translations/zh-translation.json'));
  enR = flat(loadJson('translations/en-review.json'));
  zhR = flat(loadJson('translations/zh-review.json'));
  check('translation JSON 可解析且叶数一致',
    Object.keys(enT).length === Object.keys(zhT).length && Object.keys(enR).length === Object.keys(zhR).length,
    `main ${Object.keys(zhT).length}/${Object.keys(enT).length}, review ${Object.keys(zhR).length}/${Object.keys(enR).length}`);
  let missing = 0, extra = 0, sigBad = 0, empty = 0;
  for (const [source, target] of [[enT, zhT], [enR, zhR]]) {
    for (const [k, en] of Object.entries(source)) {
      if (!(k in target)) { missing++; continue; }
      if (!target[k] || !String(target[k]).trim()) empty++;
      if (sig(en) !== sig(target[k])) sigBad++;
    }
    for (const k of Object.keys(target)) if (!(k in source)) extra++;
  }
  check('原生中文资源覆盖率', missing === 0 && extra === 0, `missing=${missing}, extra=${extra}`);
  check('占位符 / $t() / 组件标签签名', sigBad === 0, `mismatch=${sigBad}`);
  check('译文非空', empty === 0, `empty=${empty}`);
  const allZh = { ...zhT, ...zhR };
  const outpostBad = Object.entries(allZh).filter(([, v]) => v.includes('前哨'));
  check('Outpost 术语保留', outpostBad.length === 0, `bad=${outpostBad.length}`);
  const prExceptions = new Set(['settings.bitbucketWebhookStepEvents', 'settings.bitbucketWebhookStepEventsAutomations']);
  const prBad = Object.entries(allZh).filter(([k, v]) => /pull request/i.test(v) && !prExceptions.has(k));
  check('pull request 术语归一为 PR', prBad.length === 0, `bad=${prBad.length}${prBad.length ? ' ' + prBad.slice(0, 3).map(x => x[0]).join(',') : ''}`);
} catch (e) {
  check('translation JSON 可解析', false, e.message);
}

try {
  const dict = loadJson('translations/dom-dict.json');
  const regex = loadJson('translations/dom-regex.json');
  let badRe = 0;
  for (const [p] of regex) {
    try { new RegExp(p); } catch { badRe++; }
  }
  check('DOM 词典结构', Object.keys(dict).length > 0 && regex.length > 0, `dict=${Object.keys(dict).length}, regex=${regex.length}`);
  check('DOM 正则编译', badRe === 0, `bad=${badRe}`);
} catch (e) {
  check('DOM 词典结构', false, e.message);
}

try {
  const pack = verifyPack((...a) => console.log(...a));
  check('内核语言包安装与注册', pack.ok, `missingRefs=${pack.missingRefs?.length || 0}`);
} catch (e) {
  check('内核语言包安装与注册', false, e.message);
}

try {
  const runtime = verifyRuntimeConfig((...a) => console.log(...a));
  check('持久化中文 locale 配置', runtime.ok, `locale=${runtime.locale || 'missing'}`);
} catch (e) {
  check('持久化中文 locale 配置', false, e.message);
}

try {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'patch-webapp.mjs'), '--verify'], {
    encoding: 'utf8', timeout: 120000,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  check('webapp 原生补丁状态', r.status === 0, `exit=${r.status}`);
} catch (e) {
  check('webapp 原生补丁状态', false, e.message);
}

try {
  const { buildScript } = await import('../src/dom-script.mjs');
  const payload = buildScript(loadJson('translations/dom-dict.json'), loadJson('translations/dom-regex.json'));
  new Function(payload);
  check('DOM 注入脚本语法', true, `payload=${payload.length} bytes`);
} catch (e) {
  check('DOM 注入脚本语法', false, e.message);
}

const port = Number(process.env.DEVIN_ZH_PORT || 9333);
try {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 1200);
  const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: ctl.signal });
  clearTimeout(timer);
  if (r.ok) warn('调试端口', `127.0.0.1:${port} 当前可达`);
} catch {}

console.log('=== 校验摘要 ===');
console.log(`failures=${failures.length}, warnings=${warnings.length}`);
if (failures.length) {
  for (const f of failures) console.log('FAIL:', f);
  process.exit(1);
}
console.log('全部自动校验通过。界面级验收仍需重启 Devin 后人工确认。');
