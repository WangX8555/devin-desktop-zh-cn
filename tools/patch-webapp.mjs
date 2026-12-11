// webapp 原生中文补丁器 —— 对 Devin Desktop 的 devin-webapp-host 做外科手术式补丁。
// 补丁内容: P1 注册 zh 语言; P2 写入 zh chunk; P3 中和强制英文门; P4 默认语言 zh; P5 内联 DOM 兜底翻译; P6 静态预载 zh 资源; P7 首 render 等待 i18next initialized。
// 支持 --restore/--uninstall、--verify、--devin-root、--keep-flag-gate、--keep-default-en、--no-inline-dom。
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildScript } from '../src/dom-script.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const MODE = args.includes('--restore') || args.includes('--uninstall') ? 'restore'
  : args.includes('--verify') ? 'verify' : 'apply';
const SKIP_FLAG_PATCH = args.includes('--keep-flag-gate');
const SKIP_DEFAULT_ZH = args.includes('--keep-default-en');
const SKIP_INLINE_DOM = args.includes('--no-inline-dom') || args.includes('--keep-dom-external');

const ZH_CHUNK = 'chunk-zh-fusion.js';
const ZH_REVIEW_CHUNK = 'chunk-zh-review-fusion.js';
const DOM_CHUNK = 'chunk-zh-dom-injector.js';
const DOM_IMPORT = 'import"./chunk-zh-dom-injector.js";';
const ZH_STATIC_IMPORTS = 'import __devinZhFusion from"./chunk-zh-fusion.js";import __devinZhReview from"./chunk-zh-review-fusion.js";\n';
const ZH_ENTRY = '{code:`zh`,label:`简体中文`,translation:()=>import(`./chunk-zh-fusion.js`).then(e=>e.default),review:()=>import(`./chunk-zh-review-fusion.js`).then(e=>e.default)}';
const I18N_RESOURCES_RE = /let t=\{en:\{translation:([A-Za-z_$][\w$]*),review:([A-Za-z_$][\w$]*)\}\};/;
const I18N_INIT_EN_RE = /resources:t,lng:`en`,fallbackLng:`en`/;
const EN_ENTRY_RE = /\{code:(['"`])en\1,label:(['"`])English\2\}/;
const ZH_ENTRY_RE = /\{code:(['"`])zh\1,label:(['"`])简体中文\2/;
const DEFAULT_EN_RE = /localStorage\.getItem\(([\w$]+)\)\|\|(['"`])en\2/g;
const DEFAULT_ZH_RE = /localStorage\.getItem\(([\w$]+)\)\|\|(['"`])zh\2/;
const GATE_RE = /if\(!([A-Za-z_$][\w$]*)\)\{([A-Za-z_$][\w$]*)\((['"`])en\3\);return\}/;
const RENDER_READY_RE = /([A-Za-z_$][\w$]*)\.ready\.then\(\(\)=>\{/;
const RENDER_READY_WAIT_RE = /[A-Za-z_$][\w$]*\.ready\.then\(async\(\)=>\{[A-Za-z_$][\w$]*\.isInitialized\|\|await new Promise/;
const RENDER_READY_PATCHED_V1 = 'l.ready.then(async()=>{Y.isInitialized||await Promise.race([new Promise(e=>(Y.once??Y.on).call(Y,`initialized`,e)),new Promise(e=>setTimeout(e,1500))]);';

function log(...a) { console.log('[patch]', ...a); }
function userHome() { return process.env.DEVIN_ZH_USER_HOME || os.homedir(); }
function localAppData() { return process.env.LOCALAPPDATA || path.join(userHome(), 'AppData', 'Local'); }
function stateRoot() { return process.env.DEVIN_ZH_STATE || path.join(localAppData(), 'Devin-zh-fusion'); }
function sha256Text(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function writeTarget(file, text) {
  const tmp = `${file}.devin-zh-tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.copyFileSync(tmp, file);
  fs.unlinkSync(tmp);
}
function countLeaves(o) {
  return Object.values(o || {}).reduce((a, v) => a + (typeof v === 'string' ? 1 : (v && typeof v === 'object' ? countLeaves(v) : 0)), 0);
}
function domPayload() {
  const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'dom-dict.json'), 'utf8'));
  const regex = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'dom-regex.json'), 'utf8'));
  return buildScript(dict, regex).trim() + '\n';
}
function flatMap(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[p] = v;
    else if (Array.isArray(v)) v.forEach((s, i) => { if (typeof s === 'string') out[`${p}.${i}`] = s; });
    else if (v && typeof v === 'object') flatMap(v, p, out);
  }
  return out;
}
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function renderReadyReplacement(readyVar, i18nAlias) {
  return `${readyVar}.ready.then(async()=>{${i18nAlias}.isInitialized||await new Promise(e=>{let t=Date.now(),n=setInterval(()=>{(${i18nAlias}.isInitialized||Date.now()-t>1500)&&(clearInterval(n),e())},10)});`;
}
function parseExportAliases(source) {
  const matches = [...source.matchAll(/export\{([^}]+)\}/g)];
  const body = matches.length ? matches[matches.length - 1][1] : '';
  const out = new Map();
  for (const part of body.split(',')) {
    const m = part.trim().match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
    if (m) out.set(m[1], m[2] || m[1]);
  }
  return out;
}
function findI18nextIndexAlias(menu, idx, menuChunk) {
  const init = menu.match(/([A-Za-z_$][\w$]*)\.use\([A-Za-z_$][\w$]*\)\.init\(\{resources:t,/);
  if (!init) return null;
  const exported = parseExportAliases(menu).get(init[1]);
  if (!exported) return null;
  const importRe = new RegExp(`import\\{([^}]+)\\}from["']\\.\\/${escapeRegExp(menuChunk)}["']`);
  const imported = idx.match(importRe);
  if (!imported) return null;
  for (const part of imported[1].split(',')) {
    const m = part.trim().match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
    if (m && m[1] === exported) return m[2] || m[1];
  }
  return null;
}

function findDevinRoot() {
  const idx = args.indexOf('--devin-root');
  if (idx >= 0 && args[idx + 1]) return path.resolve(args[idx + 1]);
  const exeIdx = args.indexOf('--devin-exe');
  if (exeIdx >= 0 && args[exeIdx + 1]) return path.dirname(path.resolve(args[exeIdx + 1]));
  if (process.env.DEVIN_ROOT) return path.resolve(process.env.DEVIN_ROOT);
  if (process.env.DEVIN_EXE) return path.dirname(path.resolve(process.env.DEVIN_EXE));
  const candidates = [
    'D:\\Devin',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Devin'),
    path.join(process.env.ProgramFiles || '', 'Devin'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'Devin'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(path.join(c, 'resources', 'app', 'product.json'))) return c;
  }
  for (const drive of 'CDEFG'.split('')) {
    const c = `${drive}:\\Devin`;
    if (fs.existsSync(path.join(c, 'resources', 'app', 'product.json'))) return c;
  }
  throw new Error('未找到 Devin 安装目录, 请用 --devin-root 或 DEVIN_EXE 指定');
}

const DEVIN = findDevinRoot();
const RESOURCES = fs.existsSync(path.join(DEVIN, 'resources', 'app')) ? 'resources' : 'Resources';
const APP = path.join(DEVIN, RESOURCES, 'app');
const HOST = path.join(APP, 'out', 'vs', 'workbench', 'devin-webapp-host');
const ASSETS = path.join(HOST, 'assets');
const STATE = stateRoot();
const BACKUP_ROOT = path.join(STATE, 'backups', 'webapp');
const BACKUP_FILES = path.join(BACKUP_ROOT, 'files');
const MANIFEST_PATH = path.join(BACKUP_ROOT, 'backup-manifest.json');
const LEGACY_BACKUPS = path.join(ROOT, 'backups');

if (!fs.existsSync(ASSETS)) throw new Error(`webapp assets 不存在: ${ASSETS}`);

function productInfo() {
  const info = { devinRoot: DEVIN };
  try {
    const exe = path.join(DEVIN, 'Devin.exe');
    if (fs.existsSync(exe)) info.executableVersion = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${exe.replace(/'/g, "''")}').VersionInfo.ProductVersion`], { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {}
  try {
    const product = JSON.parse(fs.readFileSync(path.join(APP, 'product.json'), 'utf8'));
    info.kernelVersion = product.version;
    info.commit = product.commit;
    info.date = product.date;
  } catch {}
  return info;
}

function extractChunkRefs(text) {
  return [...new Set([...text.matchAll(/chunk-entry-host-[A-Za-z0-9_-]+\.js/g)].map(m => m[0]))];
}
function readIfExists(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}
function findIndexChunk() {
  const hostIndex = path.join(HOST, 'index.js');
  for (const ref of extractChunkRefs(readIfExists(hostIndex))) {
    if (ref.startsWith('chunk-entry-host-index-') && fs.existsSync(path.join(ASSETS, ref))) return ref;
  }
  const files = fs.readdirSync(ASSETS).filter(f => f.startsWith('chunk-entry-host-index-') && f.endsWith('.js'));
  if (files.length === 0) throw new Error('未找到 chunk-entry-host-index-*.js —— 版本布局可能已变化');
  files.sort((a, b) => fs.statSync(path.join(ASSETS, b)).mtimeMs - fs.statSync(path.join(ASSETS, a)).mtimeMs);
  if (files.length > 1) log(`注意: index chunk 有 ${files.length} 个候选, 取最新: ${files[0]}`);
  return files[0];
}
function validRegistryText(s) {
  return EN_ENTRY_RE.test(s) && s.includes('translation:');
}
function findRegistryChunk(indexChunk) {
  const refs = [];
  for (const hostFile of ['index.js', 'standalone.js']) {
    for (const ref of extractChunkRefs(readIfExists(path.join(HOST, hostFile)))) refs.push(ref);
  }
  for (const ref of extractChunkRefs(readIfExists(path.join(ASSETS, indexChunk)))) refs.push(ref);
  const seen = new Set();
  for (const ref of refs) {
    if (seen.has(ref) || !fs.existsSync(path.join(ASSETS, ref))) continue;
    seen.add(ref);
    const s = readIfExists(path.join(ASSETS, ref));
    if (validRegistryText(s)) return ref;
  }
  const files = fs.readdirSync(ASSETS).filter(f => f.endsWith('.js'));
  const preferred = files.filter(f =>
    f.startsWith('chunk-entry-host-standalone-') ||
    f.startsWith('chunk-entry-host-editor-mode-menu-'));
  const rest = files.filter(f => !preferred.includes(f) && f.startsWith('chunk-entry-host-'));
  for (const f of [...preferred, ...rest]) {
    if (validRegistryText(readIfExists(path.join(ASSETS, f)))) return f;
  }
  throw new Error('未找到语言注册表 chunk —— 版本布局可能已变化');
}

function loadManifest() {
  try {
    const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    if (m && typeof m === 'object') {
      m.files = m.files && typeof m.files === 'object' ? m.files : {};
      return m;
    }
  } catch {}
  return { schema: 1, files: {} };
}
function saveManifest(m) {
  m.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  const tmp = `${MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(m, null, 2), 'utf8');
  fs.copyFileSync(tmp, MANIFEST_PATH);
  fs.unlinkSync(tmp);
}
function relTarget(absPath) {
  return path.relative(APP, absPath).replace(/\\/g, '/');
}
function backupPathForEntry(entry) {
  return entry?.backup ? path.join(BACKUP_FILES, entry.backup) : null;
}
function legacyBackupFor(absPath) {
  return path.join(LEGACY_BACKUPS, `assets__${path.basename(absPath)}`);
}
function fileState(kind, text) {
  if (kind === 'registry') {
    return {
      patched: text.includes(ZH_CHUNK) || ZH_ENTRY_RE.test(text) || DEFAULT_ZH_RE.test(text),
      originalish: EN_ENTRY_RE.test(text),
    };
  }
  const hasFlag = text.includes('enable-localization');
  const hasGate = GATE_RE.test(text);
  return {
    patched: (hasFlag && !hasGate) || text.includes(DOM_CHUNK),
    originalish: hasGate || !hasFlag,
  };
}
function storeBackup(absPath, rel, kind, sourcePath, manifest, sourceLabel) {
  const hash = sha256File(sourcePath);
  const stat = fs.statSync(sourcePath);
  const safeBase = path.basename(rel).replace(/[^A-Za-z0-9._-]/g, '_');
  const name = `assets__${safeBase}__${hash.slice(0, 16)}`;
  fs.mkdirSync(BACKUP_FILES, { recursive: true });
  const dst = path.join(BACKUP_FILES, name);
  if (!fs.existsSync(dst)) fs.copyFileSync(sourcePath, dst);
  manifest.files[rel] = {
    backup: name,
    sha256: hash,
    size: stat.size,
    kind,
    backedUpAt: new Date().toISOString(),
    source: sourceLabel,
    product: productInfo(),
  };
  log('已备份:', rel, sourceLabel === 'current' ? '' : `(${sourceLabel})`);
}
function ensureBackup(absPath, kind, manifest) {
  const rel = relTarget(absPath);
  const text = fs.readFileSync(absPath, 'utf8');
  const hash = sha256Text(text);
  const state = fileState(kind, text);
  const entry = manifest.files[rel];
  const entryPath = backupPathForEntry(entry);
  if (entry && entryPath && fs.existsSync(entryPath)) {
    if (!state.patched && state.originalish && entry.sha256 !== hash) {
      log('检测到同文件名的新版本原始文件, 刷新备份:', rel);
      storeBackup(absPath, rel, kind, absPath, manifest, 'current');
    }
    return true;
  }
  const legacy = legacyBackupFor(absPath);
  if (fs.existsSync(legacy)) {
    try {
      const legacyText = fs.readFileSync(legacy, 'utf8');
      const legacyState = fileState(kind, legacyText);
      if (legacyState.originalish && !legacyState.patched) {
        storeBackup(absPath, rel, kind, legacy, manifest, 'legacy project backup');
        return true;
      }
    } catch {}
  }
  if (state.patched) {
    log('警告: 目标已是补丁状态且没有可用原始备份:', rel);
    return false;
  }
  storeBackup(absPath, rel, kind, absPath, manifest, 'current');
  return true;
}
function findBackupForRestore(absPath, kind, manifest) {
  const rel = relTarget(absPath);
  const entry = manifest.files[rel];
  const entryPath = backupPathForEntry(entry);
  if (entry && entryPath && fs.existsSync(entryPath)) return entryPath;
  const legacy = legacyBackupFor(absPath);
  if (fs.existsSync(legacy)) return legacy;
  return null;
}

function applyPatches() {
  for (const f of ['zh-translation.json', 'zh-review.json']) {
    if (!fs.existsSync(path.join(ROOT, 'translations', f)))
      throw new Error(`缺少 translations/${f} —— 请先完成翻译合并`);
  }
  const indexChunk = findIndexChunk();
  const menuChunk = findRegistryChunk(indexChunk);
  const menuPath = path.join(ASSETS, menuChunk);
  const indexPath = path.join(ASSETS, indexChunk);
  log('menu chunk:', menuChunk);
  log('index chunk:', indexChunk);
  log('backup root:', BACKUP_ROOT);

  const manifest = loadManifest();
  const backupOk = [
    ensureBackup(menuPath, 'registry', manifest),
    ensureBackup(indexPath, 'index', manifest),
  ];
  saveManifest(manifest);
  if (!backupOk.every(Boolean)) log('警告: 部分文件缺少原始备份, 之后可能无法完整字节级还原');

  let menu = fs.readFileSync(menuPath, 'utf8');
  if (menu.includes(ZH_CHUNK)) {
    log('P1 已存在, 跳过');
  } else {
    const m = menu.match(EN_ENTRY_RE);
    if (!m) throw new Error('P1 锚点未找到: en 语言注册项 —— 版本布局已变化, 需重新适配');
    menu = menu.replace(EN_ENTRY_RE, m[0] + ',' + ZH_ENTRY);
    writeTarget(menuPath, menu);
    log('P1 完成: zh 已注册进语言列表');
  }

  if (!SKIP_DEFAULT_ZH) {
    let menu2 = fs.readFileSync(menuPath, 'utf8');
    if (DEFAULT_ZH_RE.test(menu2)) {
      log('P4 已存在, 跳过');
    } else if (!DEFAULT_EN_RE.test(menu2)) {
      log('P4 锚点未找到 (默认 en), 跳过 —— 不影响主流程, 注入层会写 localStorage');
    } else {
      DEFAULT_EN_RE.lastIndex = 0;
      menu2 = menu2.replace(DEFAULT_EN_RE, (whole, key, quote) => `localStorage.getItem(${key})||${quote}zh${quote}`);
      writeTarget(menuPath, menu2);
      log('P4 完成: 默认语言 en→zh');
    }
  }

  {
    let menu3 = fs.readFileSync(menuPath, 'utf8');
    let changed = false;
    if (!menu3.startsWith(ZH_STATIC_IMPORTS)) {
      menu3 = menu3.split(ZH_STATIC_IMPORTS).join('').trimStart();
      menu3 = ZH_STATIC_IMPORTS + menu3;
      changed = true;
    }
    const rm = menu3.match(I18N_RESOURCES_RE);
    if (rm && !menu3.includes('zh:{translation:__devinZhFusion,review:__devinZhReview}')) {
      menu3 = menu3.replace(I18N_RESOURCES_RE,
        `let t={en:{translation:${rm[1]},review:${rm[2]}},zh:{translation:__devinZhFusion,review:__devinZhReview}};`);
      changed = true;
    }
    if (I18N_INIT_EN_RE.test(menu3)) {
      menu3 = menu3.replace(I18N_INIT_EN_RE, 'resources:t,lng:`zh`,fallbackLng:`en`');
      changed = true;
    }
    if (changed) {
      writeTarget(menuPath, menu3);
      log('P6 完成: zh 资源已静态预载, i18next 初始语言改为 zh');
    } else if (menu3.includes('zh:{translation:__devinZhFusion,review:__devinZhReview}')) {
      log('P6 已存在, 跳过');
    } else {
      log('P6 锚点未找到: 无法静态预载 zh 资源 —— 版本布局可能已变化');
    }
  }

  if (!SKIP_FLAG_PATCH) {
    let idx = fs.readFileSync(indexPath, 'utf8');
    const gm = idx.match(GATE_RE);
    if (!gm) {
      if (idx.includes('enable-localization')) {
        const backup = findBackupForRestore(indexPath, 'index', manifest);
        let backupHasGate = false;
        try { backupHasGate = backup ? GATE_RE.test(fs.readFileSync(backup, 'utf8')) : false; } catch {}
        if (backupHasGate) log('P3 已存在(门已移除), 跳过');
        else log('P3 锚点未命中但 enable-localization 存在 —— 门结构变化或无可靠备份, 跳过');
      } else {
        log('P3: 本版本无 enable-localization 门, 无需补丁');
      }
    } else {
      const pos = gm.index;
      const ctx = idx.slice(Math.max(0, pos - 400), pos + 400);
      if (!ctx.includes('enable-localization')) {
        log('P3 锚点上下文不符, 跳过(保险)');
      } else {
        idx = idx.replace(GATE_RE, '');
        writeTarget(indexPath, idx);
        log('P3 完成: enable-localization 强制英文门已中和');
      }
    }
  }

  if (!SKIP_INLINE_DOM) {
    let idxDom = fs.readFileSync(indexPath, 'utf8');
    if (!idxDom.startsWith(DOM_IMPORT)) {
      idxDom = idxDom.split(DOM_IMPORT).join('').replace(/\n{3,}/g, '\n\n').trimStart();
      idxDom = `${DOM_IMPORT}\n${idxDom}`;
      writeTarget(indexPath, idxDom);
      log('P5 完成: DOM 兜底翻译模块已置顶挂入 index chunk');
    } else {
      log('P5 已存在且位于模块首部, 跳过 import');
    }
    const payload = domPayload();
    writeTarget(path.join(ASSETS, DOM_CHUNK), payload);
    log(`P5 完成: ${DOM_CHUNK} (${payload.length} bytes)`);
  } else {
    log('P5 已按参数跳过: 不内联 DOM 兜底翻译');
  }

  {
    let idxReady = fs.readFileSync(indexPath, 'utf8');
    if (RENDER_READY_WAIT_RE.test(idxReady)) {
      log('P7 已存在, 跳过');
    } else if (idxReady.includes(RENDER_READY_PATCHED_V1)) {
      idxReady = idxReady.replace(RENDER_READY_PATCHED_V1, renderReadyReplacement('l', 'Y'));
      writeTarget(indexPath, idxReady);
      log('P7 完成: initialized 事件等待已改为状态轮询');
    } else {
      const menuNow = fs.readFileSync(menuPath, 'utf8');
      const i18nAlias = findI18nextIndexAlias(menuNow, idxReady, menuChunk);
      const anchor = idxReady.match(RENDER_READY_RE);
      if (!anchor || !i18nAlias) {
        log(`P7 锚点未找到: 首个 root render 或 i18next 导入结构变化, 跳过 (anchor=${Boolean(anchor)}, i18nAlias=${i18nAlias || 'missing'})`);
      } else {
        idxReady = idxReady.replace(anchor[0], renderReadyReplacement(anchor[1], i18nAlias));
        writeTarget(indexPath, idxReady);
        log('P7 完成: 首个 root render 将等待 i18next initialized');
      }
    }
  }

  const trans = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'zh-translation.json'), 'utf8'));
  const review = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'zh-review.json'), 'utf8'));
  writeTarget(path.join(ASSETS, ZH_CHUNK), 'export default ' + JSON.stringify(trans) + ';\n');
  writeTarget(path.join(ASSETS, ZH_REVIEW_CHUNK), 'export default ' + JSON.stringify(review) + ';\n');
  log(`P2 完成: ${ZH_CHUNK} (${countLeaves(trans)} 叶) + ${ZH_REVIEW_CHUNK} (${countLeaves(review)} 叶)`);
  log('全部补丁完成。重启 Devin 后生效。');
}

function reverseRegistryWithoutBackup(menuPath) {
  let menu = fs.readFileSync(menuPath, 'utf8');
  const before = menu;
  menu = menu.replace(',' + ZH_ENTRY, '').replace(ZH_ENTRY, '');
  menu = menu.replace(/localStorage\.getItem\(([\w$]+)\)\|\|(['"`])zh\2/g,
    (whole, key, quote) => `localStorage.getItem(${key})||${quote}en${quote}`);
  if (menu !== before) {
    writeTarget(menuPath, menu);
    log('已按补丁形状反向移除 zh 注册(无备份兜底):', path.basename(menuPath));
    return true;
  }
  return false;
}
function reverseIndexWithoutBackup(indexPath) {
  let idx = fs.readFileSync(indexPath, 'utf8');
  const before = idx;
  idx = idx.replace(`\n${DOM_IMPORT}\n`, '\n').replace(`\n${DOM_IMPORT}`, '').replace(DOM_IMPORT, '');
  if (idx !== before) {
    writeTarget(indexPath, idx);
    log('已按补丁形状反向移除 DOM import(无备份兜底):', path.basename(indexPath));
    return true;
  }
  return false;
}
function restore() {
  const manifest = loadManifest();
  let indexChunk = null;
  let menuChunk = null;
  try {
    indexChunk = findIndexChunk();
    menuChunk = findRegistryChunk(indexChunk);
  } catch (e) {
    log(e.message);
  }
  const targets = [];
  if (menuChunk) targets.push({ kind: 'registry', file: menuChunk });
  if (indexChunk) targets.push({ kind: 'index', file: indexChunk });
  for (const t of targets) {
    const abs = path.join(ASSETS, t.file);
    const backup = findBackupForRestore(abs, t.kind, manifest);
    if (backup) {
      fs.copyFileSync(backup, abs);
      log('已还原:', relTarget(abs));
    } else if (t.kind === 'registry') {
      if (!reverseRegistryWithoutBackup(abs)) log('无备份且未检测到可反向移除的 zh 注册:', t.file);
    } else {
      if (!reverseIndexWithoutBackup(abs)) log('无备份, 无法还原 index chunk:', t.file);
      else log('注意: 无备份时只能移除 DOM import, 无法恢复 enable-localization 门');
    }
  }
  for (const f of [ZH_CHUNK, ZH_REVIEW_CHUNK, DOM_CHUNK]) {
    const p = path.join(ASSETS, f);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      log('已删除:', f);
    }
  }
  log('还原完成。重启 Devin 后恢复英文原生界面。');
}

async function verifyPatches() {
  const result = { ok: true, checks: {}, details: {} };
  const fail = name => { result.checks[name] = false; result.ok = false; };
  try {
    const indexChunk = findIndexChunk();
    const menuChunk = findRegistryChunk(indexChunk);
    const menuPath = path.join(ASSETS, menuChunk);
    const indexPath = path.join(ASSETS, indexChunk);
    const menu = fs.readFileSync(menuPath, 'utf8');
    const idx = fs.readFileSync(indexPath, 'utf8');
    result.details.menuChunk = menuChunk;
    result.details.indexChunk = indexChunk;
    result.checks.zhRegistered = menu.includes(ZH_CHUNK) && ZH_ENTRY_RE.test(menu);
    result.checks.defaultZh = DEFAULT_ZH_RE.test(menu) || SKIP_DEFAULT_ZH;
    result.checks.gateNeutralized = !idx.includes('enable-localization') || !GATE_RE.test(idx) || SKIP_FLAG_PATCH;
    result.checks.eagerZhResources = menu.startsWith(ZH_STATIC_IMPORTS)
      && menu.includes('zh:{translation:__devinZhFusion,review:__devinZhReview}')
      && menu.includes('resources:t,lng:`zh`,fallbackLng:`en`');
    result.checks.renderWaitsI18n = RENDER_READY_WAIT_RE.test(idx);
    const domPath = path.join(ASSETS, DOM_CHUNK);
    result.checks.inlineDom = SKIP_INLINE_DOM || (idx.startsWith(DOM_IMPORT) && fs.existsSync(domPath));
    if (!SKIP_INLINE_DOM && fs.existsSync(domPath)) {
      try {
        const expectedPayload = domPayload();
        const actualPayload = fs.readFileSync(domPath, 'utf8');
        result.details.domPayloadBytes = actualPayload.length;
        result.checks.domChunkMatchesSource = actualPayload === expectedPayload;
      } catch (e) {
        result.details.domChunkError = e.message;
        result.checks.domChunkMatchesSource = false;
      }
    } else {
      result.checks.domChunkMatchesSource = SKIP_INLINE_DOM;
    }
    for (const name of ['zhRegistered', 'defaultZh', 'gateNeutralized', 'eagerZhResources', 'renderWaitsI18n', 'inlineDom', 'domChunkMatchesSource']) if (!result.checks[name]) result.ok = false;

    const manifest = loadManifest();
    result.checks.backupAvailable = Boolean(findBackupForRestore(menuPath, 'registry', manifest) && findBackupForRestore(indexPath, 'index', manifest));
    if (!result.checks.backupAvailable) result.ok = false;

    for (const [chunk, sourceName, leafKey] of [
      [ZH_CHUNK, 'zh-translation.json', 'translationLeaves'],
      [ZH_REVIEW_CHUNK, 'zh-review.json', 'reviewLeaves'],
    ]) {
      const p = path.join(ASSETS, chunk);
      const key = chunk === ZH_CHUNK ? 'mainChunkMatchesSource' : 'reviewChunkMatchesSource';
      if (!fs.existsSync(p)) {
        fail(key);
        continue;
      }
      try {
        const mod = await import(pathToFileURL(p).href + '?verify=' + Date.now());
        const expected = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', sourceName), 'utf8'));
        const a = flatMap(mod.default);
        const b = flatMap(expected);
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        let mismatch = 0;
        for (const k of keys) if (a[k] !== b[k]) mismatch++;
        result.details[leafKey] = countLeaves(mod.default);
        result.details[`${leafKey}Mismatch`] = mismatch;
        result.checks[key] = mismatch === 0 && Object.keys(a).length === Object.keys(b).length;
        if (!result.checks[key]) result.ok = false;
      } catch (e) {
        result.details[`${key}Error`] = e.message;
        fail(key);
      }
    }
  } catch (e) {
    result.ok = false;
    result.error = e.message;
  }
  log('verify:', JSON.stringify(result, null, 2));
  return result;
}

try {
  if (MODE === 'restore') restore();
  else if (MODE === 'verify') {
    const r = await verifyPatches();
    if (!r.ok) process.exit(1);
  } else applyPatches();
} catch (e) {
  console.error('[patch]', e.message);
  process.exit(1);
}
