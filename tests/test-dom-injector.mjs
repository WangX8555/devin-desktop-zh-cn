import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const chromeCandidates = [
  process.env.CHROME_EXE,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const chrome = chromeCandidates.find(p => fs.existsSync(p));
if (!chrome) {
  console.log('SKIP test-dom-injector: Chrome not found');
  process.exit(0);
}

const port = 9339;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devin-zh-dom-'));
const pageUrl = pathToFileURL(path.join(ROOT, 'tests', 'fixtures', 'dom-test.html')).href;
const chromeProc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--disable-extensions',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${path.join(tmp, 'profile')}`,
  pageUrl,
], { stdio: 'ignore' });
const injector = spawn(process.execPath, [path.join(ROOT, 'src', 'injector.mjs'), String(port)], {
  env: { ...process.env, DEVIN_ZH_TEST: '1', ELECTRON_RUN_AS_NODE: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitJson(url, timeoutMs = 10000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('timeout waiting for ' + url);
}
function evaluate(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {}; reject(new Error('evaluate timeout')); }, 5000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== 1) return;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (m.error) reject(new Error(JSON.stringify(m.error)));
      else resolve(m.result?.result?.value);
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('websocket error'));
    };
  });
}

try {
  await waitJson(`http://127.0.0.1:${port}/json/version`);
  let observed = null;
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    const targets = await waitJson(`http://127.0.0.1:${port}/json/list`, 3000);
    const page = targets.find(t => t.type === 'page' && t.url === pageUrl) || targets.find(t => t.type === 'page');
    if (page?.webSocketDebuggerUrl) {
      try {
        observed = await evaluate(page.webSocketDebuggerUrl, `JSON.stringify({
          b1: document.getElementById('b1')?.textContent,
          placeholder: document.querySelector('input')?.placeholder,
          dynamic: document.getElementById('dynamic')?.textContent,
          thinking: document.getElementById('model-thinking')?.textContent,
          permission: document.getElementById('permission-desc')?.textContent,
          supercomplete: document.getElementById('supercomplete')?.textContent,
          googleAgent: document.getElementById('google-agent')?.textContent,
          snowflakeAgent: document.getElementById('snowflake-agent')?.textContent,
          stream: document.querySelector('.streamdown')?.textContent,
          monaco: document.querySelector('.monaco-editor')?.textContent,
          rootVisible: document.getElementById('app')?.getAttribute('data-devin-zh-visible'),
          bootCss: window.__DEVIN_ZH_BOOT_STYLE__?.textContent?.includes('opacity:0') || false,
          count: window.__DEVIN_ZH_COUNT__ || 0
        })`);
        const o = JSON.parse(observed || '{}');
        if (o.b1 === '新建会话' && o.placeholder === '搜索会话…' && (o.dynamic || '').includes('加载中…')) break;
      } catch {}
    }
    await new Promise(r => setTimeout(r, 500));
  }
  assert.ok(observed, 'no CDP observation');
  const o = JSON.parse(observed);
  console.log('observed:', o);
  assert.equal(o.b1, '新建会话');
  assert.equal(o.placeholder, '搜索会话…');
  assert.match(o.dynamic || '', /加载中…/);
  assert.equal(o.thinking, 'Thinking');
  assert.equal(o.permission, '除非你的组织策略要求批准，否则自动批准所有工具调用');
  assert.equal(o.supercomplete, '超级补全');
  assert.equal(o.googleAgent, 'Google 的 AI 编码 Agent');
  assert.equal(o.snowflakeAgent, 'Snowflake 的 Cortex Code 编码 Agent');
  assert.match(o.stream || '', /New Session/);
  assert.match(o.monaco || '', /New Session/);
  assert.equal(o.rootVisible, '1');
  assert.equal(o.bootCss, true);
  assert.ok(o.count >= 3, 'translation counter too low');
  console.log('PASS test-dom-injector');
} finally {
  try { injector.kill(); } catch {}
  try { chromeProc.kill(); } catch {}
  await new Promise(r => setTimeout(r, 500));
  fs.rmSync(tmp, { recursive: true, force: true });
}
