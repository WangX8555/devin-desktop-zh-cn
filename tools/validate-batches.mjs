// 校验 batches-out 中所有译文:
//  - 文件是否为合法 JSON
//  - 每条键是否与输入批次的 v 一字不差
//  - 值是否与英文相同(未翻译占位)
//  - {{var}}/$t()/<N> 标签签名是否保留
// 输出报告 work/validation-report.json + 控制台摘要
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORK = path.join(ROOT, 'work');
const BATCH_DIR = path.join(WORK, 'batches');
const OUT_DIR = path.join(WORK, 'batches-out');

function sig(s) {
  const vars = (s.match(/\{\{[^}]+\}\}/g) || []).sort().join('|');
  const nests = (s.match(/\$t\([^)]+\)/g) || []).sort().join('|');
  const tags = (s.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).sort().join('|');
  return vars + '#' + nests + '#' + tags;
}
const okV = /^[\x00-\x7F]*$/; // placeholder check helper not needed

const report = { files: {}, totalInput: 0, totalTranslated: 0, issues: [] };
const batches = fs.existsSync(BATCH_DIR) ? fs.readdirSync(BATCH_DIR).filter(f => f.endsWith('.json')) : [];
for (const bf of batches) {
  const id = bf.replace('batch-', '').replace('.json', '');
  const of = path.join(OUT_DIR, `batch-${id}.zh.json`);
  const input = JSON.parse(fs.readFileSync(path.join(BATCH_DIR, bf), 'utf8'));
  const expected = new Set(input.items.map(it => it.v));
  report.totalInput += expected.size;
  if (!fs.existsSync(of)) {
    report.files[`batch-${id}`] = { status: 'missing', translated: 0, expected: expected.size };
    continue;
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(of, 'utf8'));
  } catch (e) {
    report.files[`batch-${id}`] = { status: 'invalid-json', error: e.message, translated: 0, expected: expected.size };
    report.issues.push({ batch: id, type: 'invalid-json', detail: e.message.slice(0, 200) });
    continue;
  }
  const keys = Object.keys(data);
  const expectedArr = [...expected];
  const keySet = new Set(keys);
  const missingKeys = expectedArr.filter(k => !keySet.has(k));
  const extraKeys = keys.filter(k => !expected.has(k));
  let sameAsEn = 0, sigBad = 0, empty = 0;
  const sigSamples = [], emptySamples = [];
  for (const k of keys) {
    const zh = data[k];
    if (typeof zh !== 'string' || !zh.trim()) { empty++; if (emptySamples.length < 5) emptySamples.push(k.slice(0, 80)); continue; }
    if (zh === k) sameAsEn++;
    if (sig(k) !== sig(zh)) { sigBad++; if (sigSamples.length < 5) sigSamples.push([k.slice(0, 60), zh.slice(0, 60)]); }
  }
  const status = missingKeys.length === 0 && extraKeys.length === 0 && sigBad === 0 ? 'ok'
    : missingKeys.length || extraKeys.length ? 'key-mismatch' : 'sig-mismatch';
  report.files[`batch-${id}`] = {
    status, translated: keys.length, expected: expected.size,
    missing: missingKeys.length, extra: extraKeys.length, sameAsEn, sigBad, empty,
    ...(missingKeys.length ? { missingSamples: missingKeys.slice(0, 5).map(s => s.slice(0, 80)) } : {}),
    ...(sigSamples.length ? { sigSamples } : {}),
    ...(emptySamples.length ? { emptySamples } : {}),
  };
  report.totalTranslated += keys.length;
  if (status !== 'ok') report.issues.push({ batch: id, type: status, missing: missingKeys.length, extra: extraKeys.length, sigBad });
}
fs.writeFileSync(path.join(WORK, 'validation-report.json'), JSON.stringify(report, null, 1));
const counts = {};
for (const f of Object.values(report.files)) counts[f.status] = (counts[f.status] || 0) + 1;
console.log('批次状态:', JSON.stringify(counts));
console.log('输入条目:', report.totalInput, '| 已产出条目:', report.totalTranslated);
console.log('问题批次:', report.issues.length);
