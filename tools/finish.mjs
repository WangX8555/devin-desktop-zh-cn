// 收尾编排: 校验批次 → 重建 zh 资源 → 重新生成 webapp chunk → 输出状态报告
// 用法: node tools/finish.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(ROOT, 'work', 'batches-out');

function run(script) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', script)], { encoding: 'utf8', timeout: 120000 });
  process.stdout.write(r.stdout || '');
  if (r.stderr) process.stderr.write(r.stderr.slice(0, 500));
  return r.status === 0;
}

// 1. 盘点
const done = fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.zh.json')) : [];
console.log(`批次产出: ${done.length}/64`);
if (done.length === 0) { console.log('尚无批次产出, 等待舰队完成后再运行'); process.exit(1); }

// 2. 校验
console.log('\n--- 校验 ---');
if (!run('validate-batches.mjs')) process.exit(1);
const report = JSON.parse(fs.readFileSync(path.join(ROOT, 'work', 'validation-report.json'), 'utf8'));
if (report.issues.length || Object.values(report.files).some(f => f.status !== 'ok')) {
  console.error('批次校验未全部通过, 中止收尾');
  process.exit(1);
}

// 3. 重建
console.log('\n--- 重建 zh 资源 ---');
if (!run('rebuild-zh.mjs')) process.exit(1);

// 4. 重打 chunk (幂等, P1/P3/P4 已存在则跳过, P2 重新生成)
console.log('\n--- 重打 webapp 补丁 ---');
if (!run('patch-webapp.mjs')) process.exit(1);

console.log('\n收尾完成。重启 Devin 后原生中文层即为全量译文。');
