// 生成测试注入脚本: 真实词典 + dom-script 生成器 → work/test-inject.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScript } from '../src/dom-script.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'dom-dict.json'), 'utf8'));
const regex = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'dom-regex.json'), 'utf8'));
const script = buildScript(dict, regex);
fs.writeFileSync(path.join(ROOT, 'work', 'test-inject.js'), script, 'utf8');
console.log('test-inject.js written:', script.length, 'chars');
// 抽查测试页文案是否在词典中
for (const t of ['New Session', 'Settings', 'Save changes', 'Loading...', 'Retry', 'Search sessions...', 'View details', 'Close dialog']) {
  console.log(JSON.stringify(t), '->', dict[t] ? JSON.stringify(dict[t]) : '(不在词典)');
}
