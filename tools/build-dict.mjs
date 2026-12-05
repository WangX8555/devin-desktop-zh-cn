// DOM 词典融合管线
// 输入: 上游 A (repo-zh-cn/dict.json {dict, regex}) + 上游 B (repo-devin-zh: zh-dict.json + dom-script.mjs 内嵌 RULES)
// 输出: translations/dom-dict.json (精确匹配) + translations/dom-regex.json ([pattern, replacement] 对)
//
// 融合策略:
//  1. 冲突裁决: A 优先（条目更多、版本适配更新），少数手工裁决例外见 OVERRIDES
//  2. 含 {{var}} 占位符的精确词条编译为正则（精确匹配永远命不中真实文本）:
//     - 数字类占位符 (count/seconds/number/total/percent/amount/size/line/index/...) → (\d[\d.,]*)
//     - 其他占位符 → (.+?)   （防止 {{count}}s → (.+?)s 误吞 s 结尾单词的事故，见上游 A TECH.md）
//  3. 恒等条目 (en===zh) 剔除；正则按 pattern 字符串去重，冲突 A 优先
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const R = path.dirname(ROOT); // 工作区根（repo 目录所在）
const A = JSON.parse(fs.readFileSync(path.join(R, 'repo-zh-cn', 'dict.json'), 'utf8'));
const B = JSON.parse(fs.readFileSync(path.join(R, 'repo-devin-zh', 'dict', 'zh-dict.json'), 'utf8'));

// B 的正则规则内嵌在 dom-script.mjs —— 用行解析抽出 [/.../, '...'] 对
const domScript = fs.readFileSync(path.join(R, 'repo-devin-zh', 'dict', 'dom-script.mjs'), 'utf8');
const bRules = [];
const ruleRe = /^\s*\[\/(.+?)\/,\s*'((?:[^'\\]|\\.)*)'\s*\]\s*,?\s*$/gm;
let rm;
while ((rm = ruleRe.exec(domScript)) !== null) {
  bRules.push([rm[1], rm[2].replace(/\\(.)/g, '$1')]);
}

// 手工裁决的冲突例外（A 优先之外的例外）
const OVERRIDES = {
  // 'View': '视图',  // 保留 A 的"查看"——菜单层由内核语言包覆盖, DOM 层多为动作按钮
};

// ---- 合并精确词典（A 优先）----
const merged = {};
for (const [en, zh] of Object.entries(A.dict)) if (zh && zh !== en) merged[en] = zh;
let conflictsResolved = 0;
for (const [en, zh] of Object.entries(B)) {
  if (!zh || zh === en) continue;
  if (Object.prototype.hasOwnProperty.call(merged, en)) {
    if (Object.prototype.hasOwnProperty.call(OVERRIDES, en)) { merged[en] = OVERRIDES[en]; conflictsResolved++; }
  } else merged[en] = zh;
}

// ---- 占位符词条 → 正则编译 ----
const NUMERIC_VARS = new Set(['count', 'seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'years',
  'number', 'total', 'percent', 'percentage', 'amount', 'size', 'line', 'lines', 'index', 'position',
  'x', 'n', 'ms', 's', 'm', 'h', 'd', 'price', 'cost', 'credits', 'acu', 'acus', 'tokens']);

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const exactDict = {};
const compiledRules = [];
for (const [en, zh] of Object.entries(merged)) {
  if (!en.includes('{{')) { exactDict[en] = zh; continue; }
  // 编译为正则
  const parts = en.split(/(\{\{[^}]+\}\})/);
  let groupIdx = 0;
  const varToGroup = new Map();
  let pattern = '';
  for (const part of parts) {
    const vm = part.match(/^\{\{([^}]+)\}\}$/);
    if (vm) {
      groupIdx++;
      const varName = vm[1].trim().split(',')[0].trim(); // {{count, number}} → count
      varToGroup.set(vm[1].trim(), groupIdx);
      const base = varName.replace(/[-_].*$/, '').toLowerCase();
      pattern += NUMERIC_VARS.has(base) || NUMERIC_VARS.has(varName.toLowerCase())
        ? '(\\d[\\d.,]*)' : '(.+?)';
    } else {
      pattern += escapeRe(part);
    }
  }
  // 译文中的 {{var}} → $n
  const replacement = zh.replace(/\{\{([^}]+)\}\}/g, (mm, v) => {
    const g = varToGroup.get(v.trim());
    return g ? `$${g}` : mm;
  });
  if (replacement.includes('{{')) continue; // 变量映射失败 → 放弃该条
  compiledRules.push(['^' + pattern + '$', replacement]);
}

// ---- 合并正则表（A 优先，按 pattern 去重）----
const seen = new Set();
const regexRules = [];
for (const [p, r] of [...compiledRules, ...A.regex, ...bRules]) {
  if (seen.has(p)) continue;
  seen.add(p);
  regexRules.push([p, r]);
}

// 校验所有正则合法
let badRe = 0;
for (const [p] of regexRules) { try { new RegExp(p); } catch { badRe++; console.log('BAD REGEX:', p); } }

fs.writeFileSync(path.join(ROOT, 'translations', 'dom-dict.json'), JSON.stringify(exactDict, null, 0));
fs.writeFileSync(path.join(ROOT, 'translations', 'dom-regex.json'), JSON.stringify(regexRules, null, 0));

console.log('=== DOM 词典融合结果 ===');
console.log('精确词条:', Object.keys(exactDict).length);
console.log('占位符编译正则:', compiledRules.length);
console.log('A 正则:', A.regex.length, 'B 正则:', bRules.length);
console.log('合并正则总数(去重后):', regexRules.length, '非法正则:', badRe);
console.log('冲突手工裁决:', conflictsResolved);
