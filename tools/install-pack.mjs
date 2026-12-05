// 手工安装内核语言包 —— 新版 Devin CLI 锁了 --install-extension, 采用等价手工方案。
// 优先直接复制 pack/ 源码目录；没有 pack/ 时回退解压 vsix。幂等，支持 --verify / --uninstall。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VSIX = path.join(ROOT, 'devin-language-pack-zh-hans-1.0.0.vsix');
const PACK_DIR = path.join(ROOT, 'pack');
const PACK_ID = 'devin-zh.devin-language-pack-zh-hans';
const PACK_VER = '1.0.0';

function userHome() {
  return process.env.DEVIN_ZH_USER_HOME || os.homedir();
}
function localAppData() {
  return process.env.LOCALAPPDATA || path.join(userHome(), 'AppData', 'Local');
}
function stateRoot() {
  return process.env.DEVIN_ZH_STATE || path.join(localAppData(), 'Devin-zh-fusion');
}
function extDir() {
  return path.join(userHome(), '.devin', 'extensions');
}
function targetDir() {
  return path.join(extDir(), `${PACK_ID}-${PACK_VER}`);
}
function extensionsJsonPath() {
  return path.join(extDir(), 'extensions.json');
}
function uriPath(p) {
  const normalized = p.replace(/\\/g, '/');
  return '/' + normalized.replace(/^([A-Za-z]):/, (m, c) => c.toLowerCase() + ':');
}
function atomicWriteJson(file, value) {
  const tmp = `${file}.devin-zh-tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
  fs.copyFileSync(tmp, file);
  fs.unlinkSync(tmp);
}
function backupExtensionsJson(log = () => {}) {
  const ejPath = extensionsJsonPath();
  if (!fs.existsSync(ejPath)) return;
  const dir = path.join(stateRoot(), 'backups', 'extensions-json');
  fs.mkdirSync(dir, { recursive: true });
  const before = path.join(dir, 'extensions.before-devin-zh.json');
  const initial = path.join(dir, 'extensions.initial.json');
  try {
    if (!fs.existsSync(initial)) fs.copyFileSync(ejPath, initial);
    fs.copyFileSync(ejPath, before);
  } catch (e) {
    log('[pack] extensions.json 备份失败(继续):', e.message);
  }
}
function appData() {
  return process.env.APPDATA || path.join(userHome(), 'AppData', 'Roaming');
}
function userDataRoot() {
  return process.env.DEVIN_ZH_USER_DATA || path.join(appData(), 'Devin');
}
function languagePacksPath() {
  return path.join(userDataRoot(), 'languagepacks.json');
}
function backupLanguagePacks(log = () => {}) {
  const file = languagePacksPath();
  if (!fs.existsSync(file)) return;
  const dir = path.join(stateRoot(), 'backups', 'languagepacks-json');
  fs.mkdirSync(dir, { recursive: true });
  try {
    const initial = path.join(dir, 'languagepacks.initial.json');
    const before = path.join(dir, 'languagepacks.before-devin-zh.json');
    if (!fs.existsSync(initial)) fs.copyFileSync(file, initial);
    fs.copyFileSync(file, before);
  } catch (e) {
    log('[pack] languagepacks.json 备份失败(继续):', e.message);
  }
}
function translationKey(translationPath) {
  const base = path.basename(translationPath).replace(/\.i18n\.json$/i, '');
  return base === 'main' ? 'vscode' : base;
}
function buildLanguagePackEntry() {
  const target = targetDir();
  const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'));
  const zh = (pkg.contributes?.localizations || []).find(l => l.languageId === 'zh-cn');
  if (!zh) throw new Error('语言包 package.json 缺少 zh-cn localization');
  const translations = {};
  for (const t of zh.translations || []) {
    translations[translationKey(t.path)] = path.join(target, t.path);
  }
  const hash = crypto.createHash('sha256')
    .update(PACK_ID + '@' + PACK_VER + ':' + JSON.stringify(zh.translations || []))
    .digest('hex').slice(0, 32);
  return {
    hash,
    extensions: [{ extensionIdentifier: { id: PACK_ID, uuid: PACK_ID }, version: PACK_VER }],
    translations,
  };
}
function readLanguagePacks() {
  const file = languagePacksPath();
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}
function writeLanguagePackConfig(log) {
  const file = languagePacksPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  backupLanguagePacks(log);
  const data = readLanguagePacks();
  data['zh-cn'] = buildLanguagePackEntry();
  atomicWriteJson(file, data);
  log('[pack] 已写入 languagepacks.json (普通启动可解析中文语言包)');
}
function removeLanguagePackConfig(log) {
  const file = languagePacksPath();
  if (!fs.existsSync(file)) return false;
  const data = readLanguagePacks();
  if (!data['zh-cn']) return false;
  backupLanguagePacks(log);
  delete data['zh-cn'];
  atomicWriteJson(file, data);
  log('[pack] 已从 languagepacks.json 移除 zh-cn');
  return true;
}
function verifyLanguagePackConfig() {
  const file = languagePacksPath();
  const data = readLanguagePacks();
  const entry = data['zh-cn'];
  if (!entry?.translations?.vscode) return { ok: false, file, missing: ['zh-cn entry'] };
  const missing = Object.values(entry.translations).filter(p => !fs.existsSync(p));
  return { ok: missing.length === 0, file, missing, entry };
}
function readExtensions() {
  const ejPath = extensionsJsonPath();
  let list = [];
  try { list = JSON.parse(fs.readFileSync(ejPath, 'utf8')); } catch {}
  return Array.isArray(list) ? list : [];
}
function makeEntry() {
  return {
    identifier: { id: PACK_ID },
    version: PACK_VER,
    location: { $mid: 1, path: uriPath(targetDir()), scheme: 'file' },
    relativeLocation: `${PACK_ID}-${PACK_VER}`,
    metadata: {
      id: PACK_ID,
      publisherId: 'devin-zh',
      isApplicationScoped: false,
      isMachineScoped: false,
      isBuiltin: false,
      isSystem: false,
      updated: true,
      preRelease: false,
      installedTimestamp: Date.now(),
      pinned: false,
    },
  };
}
function unpackVsix(target, log) {
  const tmp = path.join(os.tmpdir(), 'devin-zh-pack-extract');
  fs.rmSync(tmp, { recursive: true, force: true });
  const zip = path.join(os.tmpdir(), 'devin-zh-pack.zip');
  fs.copyFileSync(VSIX, zip);
  const psq = s => `'${s.replace(/'/g, "''")}'`;
  execFileSync('powershell', ['-NoProfile', '-Command',
    `Expand-Archive -LiteralPath ${psq(zip)} -DestinationPath ${psq(tmp)} -Force`], { timeout: 60000 });
  const src = path.join(tmp, 'extension');
  if (!fs.existsSync(path.join(src, 'package.json'))) throw new Error('vsix 结构异常: 缺少 extension/package.json');
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(src, target, { recursive: true });
  log('[pack] 语言包文件已从 vsix 释放到 extensions/');
}
function installFiles(log) {
  const target = targetDir();
  const already = fs.existsSync(target) && fs.existsSync(path.join(target, 'package.json'));
  if (already) {
    log('[pack] 语言包文件已存在, 跳过复制');
    return;
  }
  fs.mkdirSync(extDir(), { recursive: true });
  if (fs.existsSync(path.join(PACK_DIR, 'package.json'))) {
    fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(PACK_DIR, target, { recursive: true });
    log('[pack] 语言包文件已从 pack/ 复制到 extensions/');
    return;
  }
  if (!fs.existsSync(VSIX)) throw new Error(`缺少语言包来源: ${PACK_DIR} 或 ${VSIX}`);
  unpackVsix(target, log);
}
function writeRegistration(log) {
  fs.mkdirSync(extDir(), { recursive: true });
  backupExtensionsJson(log);
  const ejPath = extensionsJsonPath();
  const list = readExtensions();
  const id = PACK_ID.toLowerCase();
  const idx = list.findIndex(e => e?.identifier?.id?.toLowerCase() === id);
  const entry = makeEntry();
  if (idx >= 0) {
    const existing = list[idx];
    list[idx] = {
      ...existing,
      ...entry,
      metadata: { ...entry.metadata, ...(existing.metadata || {}) },
    };
  } else {
    list.push(entry);
  }
  atomicWriteJson(ejPath, list);
  log(idx >= 0 ? '[pack] extensions.json 注册已刷新' : '[pack] 已注册进 extensions.json');
}
export function installPack(log = console.log) {
  installFiles(log);
  writeRegistration(log);
  writeLanguagePackConfig(log);
  log('[pack] 内核语言包安装完成 (重启 Devin 后生效)');
  return true;
}
export function verifyPack(log = console.log) {
  const target = targetDir();
  const result = { ok: true, target, installed: false, registered: false, missingRefs: [] };
  const pkgPath = path.join(target, 'package.json');
  result.installed = fs.existsSync(pkgPath);
  if (!result.installed) result.ok = false;
  if (result.installed) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      for (const loc of pkg.contributes?.localizations || []) {
        for (const t of loc.translations || []) {
          const p = path.join(target, t.path);
          if (!fs.existsSync(p)) result.missingRefs.push(`${loc.languageId}:${t.path}`);
        }
      }
      if (!pkg.contributes?.localizations?.some(l => l.languageId === 'zh-cn')) result.missingRefs.push('zh-cn localization declaration');
    } catch (e) {
      result.ok = false;
      result.error = e.message;
    }
  }
  if (result.missingRefs.length) result.ok = false;
  const list = readExtensions();
  result.registered = list.some(e => e?.identifier?.id?.toLowerCase() === PACK_ID.toLowerCase());
  if (!result.registered) result.ok = false;
  const lp = verifyLanguagePackConfig();
  result.languagePacks = lp.ok;
  result.languagePackMissing = lp.missing || [];
  if (!lp.ok) result.ok = false;
  log(`[pack] verify: installed=${result.installed} registered=${result.registered} languagepacks=${lp.ok} missingRefs=${result.missingRefs.length}`);
  return result;
}
export function uninstallPack(log = console.log) {
  const target = targetDir();
  let removed = false;
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
    removed = true;
    log('[pack] 已删除内核语言包文件');
  }
  const ejPath = extensionsJsonPath();
  const list = readExtensions();
  const filtered = list.filter(e => e?.identifier?.id?.toLowerCase() !== PACK_ID.toLowerCase());
  if (filtered.length !== list.length) {
    backupExtensionsJson(log);
    atomicWriteJson(ejPath, filtered);
    removed = true;
    log('[pack] 已从 extensions.json 移除注册');
  }
  if (removeLanguagePackConfig(log)) removed = true;
  if (!removed) log('[pack] 未发现已安装的内核语言包');
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--uninstall')) {
      uninstallPack();
    } else if (args.includes('--verify')) {
      const r = verifyPack();
      if (!r.ok) process.exit(1);
    } else {
      installPack();
    }
  } catch (e) {
    console.error('[pack]', e.message);
    process.exit(1);
  }
}
