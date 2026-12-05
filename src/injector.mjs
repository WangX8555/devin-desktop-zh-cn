// 融合版 CDP 注入器 (Node 22+)
// 融合上游 A (inject.py) 与上游 B (injector.mjs):
//   A: 浏览器级 WebSocket + Target.setAutoAttach(flatten) 全自动挂接(覆盖 OOPIF/iframe)
//      devin.ai 域名白名单 / Page.addScriptToEvaluateOnNewDocument / 10 分钟不可达自退出 / 日志轮转
//   B: Node 内置 WebSocket 零依赖 / 心跳检测 / 状态日志
// 用法: node injector.mjs [port]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScript } from './dom-script.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || 9333);
const LOG_FILE = path.join(process.env.TEMP || __dirname, 'devin-zh-fusion-injector.log');
const LOG_MAX = 1024 * 1024;

function trimLog() {
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > LOG_MAX) {
      const fd = fs.openSync(LOG_FILE, 'r');
      const buf = Buffer.alloc(LOG_MAX / 2);
      fs.readSync(fd, buf, 0, LOG_MAX / 2, fs.statSync(LOG_FILE).size - LOG_MAX / 2);
      fs.closeSync(fd);
      fs.writeFileSync(LOG_FILE, '... [truncated]\n' + buf.toString('utf8'));
    }
  } catch {}
}
function log(...a) {
  const line = new Date().toISOString().slice(11, 19) + ' ' + a.map(String).join(' ');
  try { fs.appendFileSync(LOG_FILE, line + '\n'); } catch {}
  console.log(line);
}

// ---- 载入词库 ----
function loadJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; }
}
const DICT = loadJson(path.join(__dirname, '..', 'translations', 'dom-dict.json'), {});
const REGEX = loadJson(path.join(__dirname, '..', 'translations', 'dom-regex.json'), []);
const PAYLOAD = buildScript(DICT, REGEX);
log('payload ready:', PAYLOAD.length, 'bytes | dict', Object.keys(DICT).length, '| regex', REGEX.length);

// ---- CDP 客户端(浏览器级, flatten 会话) ----
function connectBrowser(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const client = {
      ws,
      send(method, params = {}, sessionId) {
        return new Promise((res, rej) => {
          const id = nextId++;
          const timer = setTimeout(() => {
            if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + method)); }
          }, 15000);
          pending.set(id, {
            res: v => { clearTimeout(timer); res(v); },
            rej: e => { clearTimeout(timer); rej(e); },
          });
          const msg = { id, method, params };
          if (sessionId) msg.sessionId = sessionId;
          ws.send(JSON.stringify(msg));
        });
      },
      close() { try { ws.close(); } catch {} },
    };
    ws.onopen = () => resolve(client);
    ws.onerror = () => { try { ws.close(); } catch {}; reject(new Error('ws error')); };
    ws.onclose = () => {
      for (const [, p] of pending) p.rej(new Error('ws closed'));
      pending.clear();
      if (client.onclose) client.onclose();
    };
    ws.onmessage = ev => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
      } else if (m.method && client.onevent) {
        client.onevent(m);
      }
    };
  });
}

async function httpJson(url, timeoutMs = 3000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    return await r.json();
  } finally { clearTimeout(t); }
}

// target 过滤: page/iframe/webview; 排除 devtools; http(s) 仅放行 devin.ai 域名(安全白名单,上游 A)
function acceptTarget(tinfo) {
  const { type, url } = tinfo;
  if (!['page', 'iframe', 'webview'].includes(type)) return false;
  if (!url) return true;  // 空 url(早期 about:blank) 放行, vscode-webview 后续导航靠 document-start 脚本覆盖
  if (url.includes('devtools')) return false;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      const host = new URL(url).hostname;
      if (process.env.DEVIN_ZH_TEST === '1' && (host === '127.0.0.1' || host === 'localhost')) return true;
      return host === 'devin.ai' || host.endsWith('.devin.ai');
    } catch { return false; }
  }
  return true; // file: / vscode-file: / vscode-webview: 等本地 scheme 全放行
}

async function run() {
  const injected = new Set();  // sessionId 集合
  let firstFail = null;

  for (;;) {
    let cdp = null;
    try {
      const ver = await httpJson(`http://127.0.0.1:${PORT}/json/version`);
      if (!ver.webSocketDebuggerUrl) throw new Error('no webSocketDebuggerUrl');
      cdp = await connectBrowser(ver.webSocketDebuggerUrl);
      await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
      log('connected, autoAttach on');
      firstFail = null;

      const closePromise = new Promise(res => { cdp.onclose = res; });

      cdp.onevent = async m => {
        if (m.method === 'Target.detachedFromTarget') {
          injected.delete(m.params?.sessionId);
          return;
        }
        if (m.method !== 'Target.attachedToTarget') return;
        const p = m.params || {};
        attachTarget(p.sessionId, p.targetInfo || {});
      };

      async function attachTarget(sid, tinfo) {
        if (!sid || injected.has(sid)) return;
        if (!acceptTarget(tinfo)) return;
        injected.add(sid);
        try {
          await cdp.send('Page.enable', {}, sid).catch(() => {});
          // 未来所有新文档在页面脚本执行前注入(覆盖 SPA 导航/重载)
          await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PAYLOAD }, sid).catch(() => {});
          await cdp.send('Runtime.evaluate', { expression: PAYLOAD, awaitPromise: false, returnByValue: true }, sid).catch(e => {
            log('evaluate err:', e.message);
          });
          log('injected into', tinfo.type, String(tinfo.url || '').slice(0, 90));
        } catch (e) {
          log('inject err:', e.message);
        }
      }

      // 枚举已存在目标手动挂接 (setAutoAttach 只覆盖之后新创建的目标)
      try {
        const { targetInfos } = await cdp.send('Target.getTargets');
        for (const t of targetInfos || []) {
          if (!acceptTarget(t)) continue;
          try {
            const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
            await attachTarget(sessionId, t);
          } catch {}
        }
      } catch (e) { log('getTargets err:', e.message); }

      await closePromise;
      throw new Error('connection closed');
    } catch (e) {
      log('conn lost:', e.message, '- retry in 2s');
      injected.clear();
      if (firstFail === null) firstFail = Date.now();
      else if (Date.now() - firstFail > 600000) {
        log('debug port unreachable for 10min, exit');
        return;
      }
      await new Promise(r => setTimeout(r, 2000));
    } finally {
      if (cdp) cdp.close();
    }
  }
}

trimLog();
log('=== devin-zh-fusion injector start, port', PORT);
run().catch(e => { log('fatal:', e.message); process.exit(1); });
