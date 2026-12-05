// Devin 中文启动器 —— 融合版编排
// 流程: 定位 Devin → 可选准备(语言包+webapp 补丁) → 处理运行实例 → 隐藏启动注入器 → 以中文模式启动 Devin
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);
const PORT = Number(process.env.DEVIN_ZH_PORT || 9333);
const args = process.argv.slice(2);
const SKIP_SETUP = args.includes('--skip-setup');
const NO_DOM = args.includes('--no-dom') || process.env.DEVIN_ZH_NO_DOM === '1';
const CDP_DOM = args.includes('--cdp-dom') || process.env.DEVIN_ZH_CDP_DOM === '1';
const USE_CDP_DOM = CDP_DOM && !NO_DOM;
const YES_RESTART = args.includes('--yes') || args.includes('--force-restart');
const NO_RESTART = args.includes('--no-restart');

const log = (...a) => console.log('[devin-zh]', ...a);

function ps(script) {
  return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { encoding: 'utf8', timeout: 30000 }).trim();
}
function psq(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}
function normalizePath(p) {
  return String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}
function nodeEnv(extra = {}) {
  return { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...extra };
}

function findDevin() {
  if (process.env.DEVIN_EXE && fs.existsSync(process.env.DEVIN_EXE)) return process.env.DEVIN_EXE;
  if (/devin\.exe$/i.test(process.execPath) && fs.existsSync(process.execPath)) return process.execPath;
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(__dirname, 'find-devin.ps1')], { encoding: 'utf8', timeout: 20000 }).trim();
    if (out && fs.existsSync(out)) return out;
  } catch {}
  return null;
}

async function firstRunSetup() {
  try {
    const { installPack } = await import('../tools/install-pack.mjs');
    installPack((...a) => log(...a));
  } catch (e) {
    log('语言包安装异常(不影响 Agent 界面汉化):', e.message);
  }
  try {
    const { installRuntimeConfig } = await import('../tools/configure-runtime.mjs');
    installRuntimeConfig((...a) => log(...a));
  } catch (e) {
    log('持久化中文 locale 配置异常(不影响本次命令行启动):', e.message);
  }
  try {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'patch-webapp.mjs')], {
      encoding: 'utf8', timeout: 60000, env: nodeEnv(),
    });
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.status !== 0) {
      log('webapp 补丁未完全应用(可稍后重试; DOM 注入层仍可使用):', (r.stderr || '').slice(0, 300));
    }
  } catch (e) {
    log('webapp 补丁执行异常(继续):', e.message);
  }
}

async function debugPortAlive() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2000);
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    return !!j.webSocketDebuggerUrl;
  } catch { return false; }
}
function devinProcesses() {
  try {
    const script = 'Get-CimInstance Win32_Process -Filter "Name=\'Devin.exe\'" | ForEach-Object { [string]$_.ProcessId + [char]9 + $_.ExecutablePath }';
    const out = ps(script);
    return out.split(/\r?\n/).filter(Boolean).map(line => {
      const [pid, ...rest] = line.split('\t');
      return { pid: Number(pid), executablePath: rest.join('\t') };
    });
  } catch { return []; }
}
function devinRunning(devinExe) {
  const wanted = normalizePath(devinExe);
  const procs = devinProcesses();
  return procs.some(p => !p.executablePath || normalizePath(p.executablePath) === wanted);
}
async function promptYes(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = await new Promise(res => rl.question(question, res));
  rl.close();
  return /^(y|yes|是)$/i.test(ans.trim());
}
function stopDevin(devinExe) {
  const esc = psq(devinExe);
  const selfPid = process.pid;
  const script = `$exe=${esc}; $selfPid=${selfPid}; $procs=Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'Devin.exe' -and $_.ExecutablePath -eq $exe -and $_.ProcessId -ne $selfPid };` +
    'foreach($p in $procs){ try { $gp=Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue; if($gp -and $gp.MainWindowHandle -ne 0){ [void]$gp.CloseMainWindow() } } catch {} };' +
    'Start-Sleep -Seconds 5;' +
    `$left=Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'Devin.exe' -and $_.ExecutablePath -eq $exe -and $_.ProcessId -ne $selfPid };` +
    'foreach($p in $left){ Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }';
  try { ps(script); } catch {}
}

function killOldInjectors() {
  const target = path.join(__dirname, 'injector.mjs').toLowerCase();
  const script = `$target=${psq(target)}; Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -or $_.Name -eq 'Devin.exe') -and $_.CommandLine -and $_.CommandLine.ToLower().Contains($target) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
  try { ps(script); } catch {}
}
function startHidden(exe, argsArr, workdir, runAsNode = false) {
  const envSetup = runAsNode
    ? `$env:ELECTRON_RUN_AS_NODE='1';`
    : `Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue;`;
  const argStr = argsArr.length ? ` -ArgumentList @(${argsArr.map(psq).join(',')})` : '';
  ps(`${envSetup} Start-Process -WindowStyle Hidden -FilePath ${psq(exe)}${argStr} -WorkingDirectory ${psq(workdir)}`);
}

const devinExe = findDevin();
if (!devinExe) {
  console.error('[devin-zh] 未找到 Devin.exe —— 请先安装 Devin Desktop, 或设置环境变量 DEVIN_EXE 指定路径');
  process.exit(1);
}
log('Devin:', devinExe);
log('Pack :', ROOT);
log('Runtime:', process.execPath, process.version);

if (!SKIP_SETUP) await firstRunSetup();

let needLaunch = true;
if (devinRunning(devinExe)) {
  if (USE_CDP_DOM && await debugPortAlive()) {
    log('Devin 已在调试模式运行, 直接挂接注入器(原生中文层通常仍需重启后完整生效)');
    needLaunch = false;
  } else {
    let ok = YES_RESTART;
    if (!ok && NO_RESTART) {
      log('Devin 正在运行；按 --no-restart 要求未重启。文件级补丁将在下次重启后生效');
      process.exit(0);
    }
    if (!ok && process.stdin.isTTY) {
      ok = await promptYes('[devin-zh] Devin 正在运行。需要关闭并以中文模式重启才能完整生效，继续? [y/N] ');
    }
    if (!ok) {
      log('Devin 正在运行；当前嵌入式运行时无法从控制台交互读取确认。');
      log('请使用 install-windows.bat 菜单确认，或运行: .\\Devin-chinese.ps1 -Action install -Yes');
      process.exit(2);
    }
    log('正在关闭 Devin…');
    stopDevin(devinExe);
    await new Promise(r => setTimeout(r, 2000));
  }
}

if (USE_CDP_DOM) {
  killOldInjectors();
  log('启动可选 CDP 中文注入器(隐藏窗口)…');
  startHidden(process.execPath, [path.join(__dirname, 'injector.mjs'), String(PORT)], __dirname, true);
  await new Promise(r => setTimeout(r, 1200));
} else {
  log('DOM 兜底翻译已内联进 webapp；未启动外部 CDP 注入器');
}

if (needLaunch) {
  const launchArgs = ['--locale', 'zh-cn'];
  if (USE_CDP_DOM) launchArgs.push('--remote-debugging-port=' + PORT);
  log(`以中文模式启动 Devin (${launchArgs.join(' ')})…`);
  startHidden(devinExe, launchArgs, path.dirname(devinExe), false);
}

log('完成。界面将显示简体中文; 本窗口可安全关闭。');
if (USE_CDP_DOM) log('日志: %TEMP%\\devin-zh-fusion-injector.log');
process.exit(0);
