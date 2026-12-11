// 从当前 Devin webapp standalone chunk 提取英文 i18next 资源。
// 维护用途: Devin 更新后先运行本工具刷新 en-translation/en-review，再补译新增唯一值。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
function opt(name) {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
}
const WRITE = args.includes('--write');

function findDevinRoot() {
  const direct = opt('devin-root') || process.env.DEVIN_ROOT;
  if (direct) return path.resolve(direct);
  const candidates = [
    'D:\\Devin',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Devin'),
    path.join(process.env.ProgramFiles || '', 'Devin'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'Devin'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(path.join(c, 'resources', 'app', 'product.json'))) return c;
  }
  throw new Error('未找到 Devin 安装目录，请用 --devin-root 指定');
}

const DEVIN = findDevinRoot();
const RESOURCES = fs.existsSync(path.join(DEVIN, 'resources', 'app')) ? 'resources' : 'Resources';
const APP = path.join(DEVIN, RESOURCES, 'app');
const ASSETS = path.join(APP, 'out', 'vs', 'workbench', 'devin-webapp-host', 'assets');

function readIfExists(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}
function validRegistryText(s) {
  return /\{code:(['"`])en\1,label:(['"`])English\2\}/.test(s)
    && /let t=\{en:\{translation:([A-Za-z_$][\w$]*),review:([A-Za-z_$][\w$]*)\}/.test(s);
}
function findRegistryFile() {
  const explicit = opt('input');
  if (explicit) return path.resolve(explicit);
  const files = fs.readdirSync(ASSETS).filter(f => f.endsWith('.js'));
  const preferred = files.filter(f =>
    f.startsWith('chunk-entry-host-standalone-') ||
    f.startsWith('chunk-entry-host-editor-mode-menu-'));
  const rest = files.filter(f => !preferred.includes(f) && f.startsWith('chunk-entry-host-'));
  for (const f of [...preferred, ...rest]) {
    const p = path.join(ASSETS, f);
    if (validRegistryText(readIfExists(p))) return p;
  }
  throw new Error('未找到英文 i18next 注册表 chunk，版本布局可能已变化');
}
function walk(node, cb, parent = null) {
  if (!node || typeof node.type !== 'string') return;
  cb(node, parent);
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (Array.isArray(v)) {
      for (const x of v) if (x && typeof x.type === 'string') walk(x, cb, node);
    } else if (v && typeof v.type === 'string') walk(v, cb, node);
  }
}
function flat(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[p] = v;
    else if (Array.isArray(v)) v.forEach((s, i) => { if (typeof s === 'string') out[`${p}.${i}`] = s; });
    else if (v && typeof v === 'object') flat(v, p, out);
  }
  return out;
}
function countLeaves(o) {
  return Object.keys(flat(o)).length;
}

function loadAcorn() {
  const require = createRequire(import.meta.url);
  const candidates = [
    path.join(APP, 'extensions', 'ms-vscode.js-debug', 'src', 'vendor', 'acorn.js'),
    path.join(APP, 'node_modules', 'acorn', 'dist', 'acorn.js'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return require(p);
  }
  throw new Error('未找到 Devin 自带 acorn，无法静态定位资源初始化函数');
}

function extractResources(file) {
  const source = fs.readFileSync(file, 'utf8');
  const vars = source.match(/let t=\{en:\{translation:([A-Za-z_$][\w$]*),review:([A-Za-z_$][\w$]*)\}/);
  if (!vars) throw new Error('未找到 resources 初始化表达式');
  const acorn = loadAcorn();
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const assignments = [];
  const functions = [];
  walk(ast, n => {
    if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') assignments.push(n);
    if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') functions.push(n);
  });

  function rootVariable(name) {
    const seen = new Set();
    let cur = name;
    while (!seen.has(cur)) {
      seen.add(cur);
      if (assignments.some(n => n.left.name === cur && n.right.type === 'ObjectExpression')) return cur;
      const alias = assignments.find(n => n.left.name === cur && n.right.type === 'Identifier');
      if (!alias) break;
      cur = alias.right.name;
    }
    return cur;
  }
  function extractOne(name) {
    const root = rootVariable(name);
    const rootAssign = assignments.find(n => n.left.name === root && n.right.type === 'ObjectExpression');
    if (!rootAssign) throw new Error(`未找到资源对象赋值: ${name} -> ${root}`);
    const fn = functions
      .filter(n => n.start < rootAssign.start && n.end > rootAssign.end)
      .sort((a, b) => b.start - a.start)[0];
    if (!fn) throw new Error(`未找到资源初始化函数: ${root}`);
    const code = source.slice(fn.start, fn.end);
    const context = { e: x => x, console };
    vm.createContext(context);
    const call = fn.type === 'FunctionDeclaration' && fn.id?.name
      ? `${code}\n${fn.id.name}();`
      : `(${code})();`;
    vm.runInContext(call, context, { timeout: 15000 });
    if (!context[root] || typeof context[root] !== 'object') throw new Error(`资源初始化后不可用: ${root}`);
    return context[root];
  }

  return {
    translation: extractOne(vars[1]),
    review: extractOne(vars[2]),
  };
}

function loadJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function compareResources(label, extracted, existingFile) {
  const current = flat(extracted);
  const existing = flat(loadJson(existingFile));
  let added = 0, removed = 0, changed = 0;
  const samples = { added: [], removed: [], changed: [] };
  for (const [k, v] of Object.entries(current)) {
    if (!(k in existing)) {
      added++;
      if (samples.added.length < 8) samples.added.push([k, v]);
    } else if (existing[k] !== v) {
      changed++;
      if (samples.changed.length < 8) samples.changed.push([k, existing[k], v]);
    }
  }
  for (const [k, v] of Object.entries(existing)) {
    if (!(k in current)) {
      removed++;
      if (samples.removed.length < 8) samples.removed.push([k, v]);
    }
  }
  return { label, existing: Object.keys(existing).length, extracted: Object.keys(current).length, added, removed, changed, samples };
}

const registry = findRegistryFile();
console.log('[extract] registry:', registry);
const extracted = extractResources(registry);
console.log('[extract] leaves:', `translation=${countLeaves(extracted.translation)}`, `review=${countLeaves(extracted.review)}`);

const transFile = path.join(ROOT, 'translations', 'en-translation.json');
const reviewFile = path.join(ROOT, 'translations', 'en-review.json');
const report = [
  compareResources('translation', extracted.translation, transFile),
  compareResources('review', extracted.review, reviewFile),
];
for (const r of report) {
  console.log(`[extract] ${r.label}: existing=${r.existing} extracted=${r.extracted} added=${r.added} removed=${r.removed} changed=${r.changed}`);
  if (r.samples.added.length) console.log('  added sample:', JSON.stringify(r.samples.added.slice(0,3)));
  if (r.samples.changed.length) console.log('  changed sample:', JSON.stringify(r.samples.changed.slice(0,2)));
  if (r.samples.removed.length) console.log('  removed sample:', JSON.stringify(r.samples.removed.slice(0,2)));
}

if (WRITE) {
  fs.writeFileSync(transFile, JSON.stringify(extracted.translation, null, 1), 'utf8');
  fs.writeFileSync(reviewFile, JSON.stringify(extracted.review, null, 1), 'utf8');
  console.log('[extract] WROTE translations/en-translation.json + en-review.json');
} else {
  console.log('[extract] dry-run；加 --write 才会写入 translations/en-*.json');
}
