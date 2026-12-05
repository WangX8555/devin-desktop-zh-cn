// 持久化 Devin 内核运行时配置：把 locale 写入 ~/.devin/argv.json。
// 这样普通桌面快捷方式启动也会使用中文，不再依赖“专用中文版启动器”。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const MODE = args.includes('--uninstall') || args.includes('--restore') ? 'uninstall'
  : args.includes('--verify') ? 'verify' : 'install';

function userHome() { return process.env.DEVIN_ZH_USER_HOME || os.homedir(); }
function localAppData() { return process.env.LOCALAPPDATA || path.join(userHome(), 'AppData', 'Local'); }
function stateRoot() { return process.env.DEVIN_ZH_STATE || path.join(localAppData(), 'Devin-zh-fusion'); }
function runtimeDir() { return process.env.DEVIN_ZH_RUNTIME_DIR || path.join(userHome(), '.devin'); }
export function argvJsonPath() { return path.join(runtimeDir(), 'argv.json'); }
function log(...a) { console.log('[runtime]', ...a); }

function defaultArgvText() {
  return `// This configuration file allows you to pass permanent command line arguments to VS Code.\n// Only a subset of arguments is currently supported to reduce the likelihood of breaking\n// the installation.\n{\n  "enable-crash-reporter": true\n}\n`;
}
function stripJsonComments(text) {
  let out = '', inString = false, escaped = false, quote = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") { inString = true; quote = ch; out += ch; continue; }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}
function readConfig(file) {
  if (!fs.existsSync(file)) return { text: null, config: {} };
  const text = fs.readFileSync(file, 'utf8');
  try {
    return { text, config: JSON.parse(stripJsonComments(text)) };
  } catch {
    return { text, config: null };
  }
}
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function upsertKey(text, key, value) {
  const encoded = JSON.stringify(value);
  const re = new RegExp(`("${escapeRe(key)}"\\s*:\\s*)("[^"]*"|true|false|null|-?\\d+(?:\\.\\d+)?)`);
  if (re.test(text)) return text.replace(re, `$1${encoded}`);
  const open = text.indexOf('{');
  if (open < 0) throw new Error('argv.json 不是有效的 JSONC 对象');
  return text.slice(0, open + 1) + `\n  "${key}": ${encoded},` + text.slice(open + 1);
}
function atomicWrite(file, text) {
  const tmp = `${file}.devin-zh-tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.copyFileSync(tmp, file);
  fs.unlinkSync(tmp);
}
function backup(file) {
  if (!fs.existsSync(file)) return;
  const dir = path.join(stateRoot(), 'backups', 'runtime');
  fs.mkdirSync(dir, { recursive: true });
  const initial = path.join(dir, 'argv.initial.json');
  const before = path.join(dir, 'argv.before-devin-zh.json');
  try {
    if (!fs.existsSync(initial)) fs.copyFileSync(file, initial);
    fs.copyFileSync(file, before);
  } catch {}
}
export function installRuntimeConfig(logFn = log) {
  const file = argvJsonPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { text, config } = readConfig(file);
  if (config === null) throw new Error(`argv.json 无法解析，已停止避免破坏配置: ${file}`);
  let next = text ?? defaultArgvText();
  backup(file);
  next = upsertKey(next, 'locale', 'zh-cn');
  atomicWrite(file, next);
  const verify = readConfig(file).config;
  if (verify?.locale?.toLowerCase() !== 'zh-cn') throw new Error('locale 写入后校验失败');
  logFn('已写入持久化中文 locale:', file);
  return true;
}
export function uninstallRuntimeConfig(logFn = log) {
  const file = argvJsonPath();
  const { text, config } = readConfig(file);
  if (!text) {
    logFn('argv.json 不存在，无需还原');
    return true;
  }
  if (config === null) throw new Error(`argv.json 无法解析，已停止避免破坏配置: ${file}`);
  backup(file);
  const next = upsertKey(text, 'locale', 'en');
  atomicWrite(file, next);
  logFn('已将持久化 locale 还原为 en。若需完全删除该键，可手动编辑:', file);
  return true;
}
export function verifyRuntimeConfig(logFn = log) {
  const file = argvJsonPath();
  const { config } = readConfig(file);
  const locale = typeof config?.locale === 'string' ? config.locale.toLowerCase() : null;
  const result = { ok: locale === 'zh-cn', file, locale, sha256: fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null };
  logFn(`verify: locale=${locale || 'missing'} file=${file}`);
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    if (MODE === 'uninstall') uninstallRuntimeConfig();
    else if (MODE === 'verify') {
      const r = verifyRuntimeConfig();
      if (!r.ok) process.exit(1);
    } else installRuntimeConfig();
  } catch (e) {
    console.error('[runtime]', e.message);
    process.exit(1);
  }
}
