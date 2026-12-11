// 重建 zh 资源: 合并 seed + 各批次译文 → zh-translation.json / zh-review.json (嵌套结构)
// 校验: 占位符 {{var}} / $t() / <N> 标签保留率; 未覆盖键保持缺席(i18next 回落英文)
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORK = path.join(ROOT, 'work');
const OUT_DIR = path.join(WORK, 'batches-out');

function flat(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[p] = v;
    else if (Array.isArray(v)) v.forEach((s, i) => { if (typeof s === 'string') out[`${p}.${i}`] = s; });
    else if (v && typeof v === 'object') flat(v, p, out);
  }
  return out;
}
function unflat(flatObj) {
  const root = {};
  for (const [kp, v] of Object.entries(flatObj)) {
    const parts = kp.split('.');
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = v;
  }
  return root;
}

const trans = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'en-translation.json'), 'utf8'));
const review = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'en-review.json'), 'utf8'));
const ft = flat(trans);
const fr = flat(review);
const valueMap = JSON.parse(fs.readFileSync(path.join(WORK, 'value-map.json'), 'utf8'));

// 汇总译文: seed 垫底, 批次输出覆盖
const zhByValue = {};
if (fs.existsSync(path.join(WORK, 'seed-zh.json')))
  Object.assign(zhByValue, JSON.parse(fs.readFileSync(path.join(WORK, 'seed-zh.json'), 'utf8')));
let batchFiles = 0, batchEntries = 0;
if (fs.existsSync(OUT_DIR)) {
  for (const f of fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.zh.json'))) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), 'utf8'));
      Object.assign(zhByValue, d);
      batchFiles++;
      batchEntries += Object.keys(d).length;
    } catch (e) { console.log('跳过损坏文件', f, e.message); }
  }
}
const overridePath = path.join(ROOT, 'translations', 'manual-overrides.json');
let overrideEntries = 0;
if (fs.existsSync(overridePath)) {
  const overrides = JSON.parse(fs.readFileSync(overridePath, 'utf8'));
  overrideEntries = Object.keys(overrides).length;
  Object.assign(zhByValue, overrides);
}
console.log('译文来源: batch files', batchFiles, '| batch entries', batchEntries, '| manual overrides', overrideEntries, '| total unique values covered', Object.keys(zhByValue).length);

const keyOverridePath = path.join(ROOT, 'translations', 'manual-key-overrides.json');
let keyOverrides = {};
if (fs.existsSync(keyOverridePath)) keyOverrides = JSON.parse(fs.readFileSync(keyOverridePath, 'utf8'));

// 校验函数: 提取占位符/标签签名
function sig(s) {
  const vars = (s.match(/\{\{[^}]+\}\}/g) || []).sort().join('|');
  const nests = (s.match(/\$t\([^)]+\)/g) || []).sort().join('|');
  const tags = (s.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).sort().join('|');
  return vars + '#' + nests + '#' + tags;
}
let sigMismatch = 0, sigMismatchSample = [];
function translateValue(en) {
  const zh = zhByValue[en];
  if (!zh) return null;
  if (sig(en) !== sig(zh)) {
    sigMismatch++;
    if (sigMismatchSample.length < 10) sigMismatchSample.push([en, zh]);
    // 签名不符仍采用 —— 有些情况下译者合理调整标签位置; 但记录供审计
  }
  return zh;
}

function buildNs(flatEn) {
  const out = {};
  let hit = 0, miss = 0;
  for (const [kp, en] of Object.entries(flatEn)) {
    const zh = translateValue(en);
    if (zh) { out[kp] = zh; hit++; } else miss++;
  }
  return { flat: out, hit, miss };
}

const tRes = buildNs(ft);
const rRes = buildNs(fr);
let keyOverrideEntries = 0;
for (const [kp, zh] of Object.entries(keyOverrides)) {
  if (Object.prototype.hasOwnProperty.call(ft, kp)) { tRes.flat[kp] = zh; keyOverrideEntries++; }
  else if (Object.prototype.hasOwnProperty.call(fr, kp)) { rRes.flat[kp] = zh; keyOverrideEntries++; }
}
console.log('key overrides applied:', keyOverrideEntries);
console.log('translation coverage:', tRes.hit, '/', tRes.hit + tRes.miss, '=', (100 * tRes.hit / (tRes.hit + tRes.miss)).toFixed(1) + '%');
console.log('review coverage:', rRes.hit, '/', rRes.hit + rRes.miss, '=', (100 * rRes.hit / (rRes.hit + rRes.miss)).toFixed(1) + '%');
console.log('签名不符(占位符/标签)条数:', sigMismatch);
if (sigMismatchSample.length) console.log('样本:', JSON.stringify(sigMismatchSample.slice(0, 3), null, 1));

fs.writeFileSync(path.join(ROOT, 'translations', 'zh-translation.json'), JSON.stringify(unflat(tRes.flat), null, 2));
fs.writeFileSync(path.join(ROOT, 'translations', 'zh-review.json'), JSON.stringify(unflat(rRes.flat)));
console.log('WROTE translations/zh-translation.json + zh-review.json');

// 输出缺失值清单(供补漏批次)
const missing = [];
for (const [kp, en] of Object.entries(ft)) if (!zhByValue[en]) missing.push(en);
for (const [kp, en] of Object.entries(fr)) if (!zhByValue[en]) missing.push(en);
const missingUniq = [...new Set(missing)];
fs.writeFileSync(path.join(WORK, 'missing-values.json'), JSON.stringify(missingUniq, null, 0));
console.log('未覆盖唯一值:', missingUniq.length, '→ work/missing-values.json');
