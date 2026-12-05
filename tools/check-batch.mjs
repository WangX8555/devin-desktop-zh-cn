// 单批次详细校验: node tools/check-batch.mjs 01|batch-01|repair-01
// 输出控制台摘要, 并把完整 missing/extra/sigMismatch 清单写入 work/checks/<id>.check.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORK = path.join(ROOT, 'work');
const BATCH_DIR = path.join(WORK, 'batches');
const OUT_DIR = path.join(WORK, 'batches-out');
const CHECK_DIR = path.join(WORK, 'checks');

function sig(s) {
  const vars = (s.match(/\{\{[^}]+\}\}/g) || []).sort().join('|');
  const nests = (s.match(/\$t\([^)]+\)/g) || []).sort().join('|');
  const tags = (s.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).sort().join('|');
  return vars + '#' + nests + '#' + tags;
}

let id = process.argv[2];
if (!id) {
  console.error('用法: node tools/check-batch.mjs 01|batch-01|repair-01');
  process.exit(2);
}
id = id.replace(/^batch-/, '');
const inputFile = path.join(BATCH_DIR, id.startsWith('repair-') ? `${id}.json` : `batch-${id}.json`);
const outputFile = path.join(OUT_DIR, id.startsWith('repair-') ? `${id}.zh.json` : `batch-${id}.zh.json`);

const result = { id, inputFile, outputFile, status: 'ok', expected: 0, translated: 0, missing: [], extra: [], sigMismatch: [], empty: [], sameAsEn: 0 };
if (!fs.existsSync(inputFile)) {
  console.error('输入批次不存在:', inputFile);
  process.exit(2);
}
const input = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
const expectedArr = [...new Set(input.items.map(it => it.v))];
const expected = new Set(expectedArr);
result.expected = expected.size;

if (!fs.existsSync(outputFile)) {
  result.status = 'missing-output';
  result.missing = expectedArr;
} else {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
  } catch (e) {
    result.status = 'invalid-json';
    result.error = e.message;
    data = null;
  }
  if (data) {
    const keys = Object.keys(data);
    const keySet = new Set(keys);
    result.translated = keys.length;
    result.missing = expectedArr.filter(k => !keySet.has(k));
    result.extra = keys.filter(k => !expected.has(k));
    for (const k of keys) {
      const zh = data[k];
      if (typeof zh !== 'string' || !zh.trim()) {
        result.empty.push({ key: k, value: zh ?? null });
        continue;
      }
      if (zh === k) result.sameAsEn++;
      if (sig(k) !== sig(zh)) result.sigMismatch.push({ key: k, value: zh, expectedSig: sig(k), actualSig: sig(zh) });
    }
    if (result.missing.length || result.extra.length) result.status = 'key-mismatch';
    else if (result.sigMismatch.length) result.status = 'sig-mismatch';
    else if (result.empty.length) result.status = 'empty-value';
  }
}

fs.mkdirSync(CHECK_DIR, { recursive: true });
const detailPath = path.join(CHECK_DIR, `${id}.check.json`);
fs.writeFileSync(detailPath, JSON.stringify(result, null, 1));
console.log(JSON.stringify({
  id: result.id,
  status: result.status,
  expected: result.expected,
  translated: result.translated,
  missing: result.missing.length,
  extra: result.extra.length,
  sigMismatch: result.sigMismatch.length,
  empty: result.empty.length,
  sameAsEn: result.sameAsEn,
  detail: path.relative(ROOT, detailPath),
}));
process.exit(result.status === 'ok' ? 0 : 1);
