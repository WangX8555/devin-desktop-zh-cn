// 补漏批次生成: 把校验缺失/损坏的条目重新打包成 repair-NN.json 批次
// 用法: node tools/gen-repair.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORK = path.join(ROOT, 'work');
const BATCH_DIR = path.join(WORK, 'batches');
const OUT_DIR = path.join(WORK, 'batches-out');

// 收集: 缺失批次 + 已产出但缺键/损坏的条目
const missing = [];   // {v, hint, inReview, n}
const report = JSON.parse(fs.readFileSync(path.join(WORK, 'validation-report.json'), 'utf8'));

for (const bf of fs.readdirSync(BATCH_DIR).filter(f => f.endsWith('.json'))) {
  const id = bf.replace('batch-', '').replace('.json', '');
  const input = JSON.parse(fs.readFileSync(path.join(BATCH_DIR, bf), 'utf8'));
  const of = path.join(OUT_DIR, `batch-${id}.zh.json`);
  let data = {};
  let broken = false;
  if (fs.existsSync(of)) {
    try { data = JSON.parse(fs.readFileSync(of, 'utf8')); } catch { broken = true; }
  }
  const st = report.files[`batch-${id}`]?.status;
  if (!fs.existsSync(of) || broken || st === 'invalid-json' || st === 'missing') {
    missing.push(...input.items);
    continue;
  }
  // 缺键补漏
  const keys = new Set(Object.keys(data));
  for (const it of input.items) if (!keys.has(it.v)) missing.push(it);
}

// 去重
const seen = new Set();
const uniq = missing.filter(it => { if (seen.has(it.v)) return false; seen.add(it.v); return true; });
console.log('待补条目:', uniq.length);
if (uniq.length === 0) { console.log('无需补漏'); process.exit(0); }

// 打包: 每批 300(补漏批更小, 提高成功率)
const SIZE = 300;
let n = 0;
for (let i = 0; i < uniq.length; i += SIZE) {
  n++;
  const id = 'repair-' + String(n).padStart(2, '0');
  fs.writeFileSync(path.join(BATCH_DIR, id + '.json'), JSON.stringify({
    batch: id, count: Math.min(SIZE, uniq.length - i), items: uniq.slice(i, i + SIZE),
  }, null, 1));
}
console.log('补漏批次:', n, '个 → batches/repair-01..');
console.log('提示: 对 repair 批次用相同指令翻译, 输出命名为 repair-NN.zh.json');
