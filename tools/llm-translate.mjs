import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORK = path.join(ROOT, 'work');
const BATCH_DIR = path.join(WORK, 'batches');
const OUT_DIR = path.join(WORK, 'batches-out');
const STATE_DIR = path.join(WORK, 'llm-checkpoints');
const LOG_DIR = path.join(WORK, 'llm-logs');

function opt(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}
function flag(name) {
  return process.argv.includes('--' + name);
}
function padId(x) {
  return String(x).padStart(2, '0');
}
function parseIds(spec) {
  const ids = new Set();
  for (const part of String(spec).split(',').map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2] || m[1]);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) ids.add(padId(i));
  }
  return [...ids].sort();
}
function sig(s) {
  const vars = (s.match(/\{\{[^}]+\}\}/g) || []).sort().join('|');
  const nests = (s.match(/\$t\([^)]+\)/g) || []).sort().join('|');
  const tags = (s.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).sort().join('|');
  return vars + '#' + nests + '#' + tags;
}
function shouldCopy(src) {
  const t = src.trim();
  if (!t) return true;
  const stripped = t
    .replace(/\{\{[^{}]+\}\}/g, '')
    .replace(/\$t\([^)]+\)/g, '')
    .replace(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g, '')
    .replace(/[+\-–—*/%#@()[\]{}<>.,;:!?"'…\s]/g, '');
  if (!/[A-Za-z]/.test(stripped)) return true;
  if (/^`[^`]+`$/.test(t)) return true;
  if (/^[A-Z][A-Z0-9_]{1,}$/.test(t)) return true;
  if (/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/.test(t)) return true;
  if (/^[a-z][\w$]*(?:\.[a-z][\w$]*)+$/.test(t)) return true;
  if (/^[^\s]+[\\/][^\s]+$/.test(t)) return true;
  if (/^[\w.-]+\.(?:json|ya?ml|xml|html?|css|mjs|cjs|jsx?|tsx?|py|ps1|sh|cmd|exe|dll|png|jpe?g|gif|svg|webp|zip|tar|gz|vsix|md|txt|log)$/i.test(t)) return true;
  return false;
}
function outFile(id) {
  return path.join(OUT_DIR, `batch-${id}.zh.json`);
}
function ckptFile(id) {
  return path.join(STATE_DIR, `batch-${id}.json`);
}
function atomicWrite(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}
function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

const endpoint = opt('endpoint', 'http://127.0.0.1:8088');
const chunkSize = Number(opt('chunk', '24'));
const concurrency = Number(opt('concurrency', '4'));
const maxRetries = Number(opt('retries', '2'));
const ids = parseIds(opt('batches', '14-64'));
const force = flag('force');
const seed = loadJson(path.join(WORK, 'seed-zh.json'), {});

const systemPrompt = `你是 Devin Desktop 的专业简体中文本地化译员。把用户给出的英文 UI 文案数组逐条翻译成简体中文。
硬性规则：
1. 输出且只输出一个合法 JSON 对象，格式为 {"translations":["译文1","译文2"]}；translations 的数量和顺序必须与输入数组完全一致；不要输出解释、Markdown 或代码围栏。
2. {{var}} 占位符、$t(key)、<0>...</0>、<1/>、<mention>...</mention> 等结构必须原样保留，变量名和标签名/序号不得翻译或改动。
3. 品牌/产品/技术名保留英文：Devin, Agent, Agents, subagent, MCP, ACP, API, CLI, IDE, PR, CI, CD, SSH, SSO, OAuth, JSON, YAML, URL, UUID, SWE-2, Claude, GitHub, GitLab, Slack, DeepWiki, Codemap, Lifeguard, Windsurf, Linear, Jira, Vercel, AWS, Azure, GCP, Webhook, Editor。
4. 术语统一：session=会话，automation=自动化，repository/repo=仓库，review=评审，snapshot=快照，workspace=工作区，organization=组织，plugin=插件，skill=技能，hook=钩子，memory=记忆，prompt=提示词，context=上下文，token=token，credits/ACU=额度，quota=配额，billing=计费，plan=套餐，usage=用量，integration=集成，pipeline=流水线，deployment=部署，secret=机密，permission=权限，notification=通知，inbox=收件箱，queue=队列，stacked PR=堆叠 PR，diff=差异，commit=提交，branch=分支，merge=合并，terminal=终端，tab=标签页，panel=面板，sidebar=侧栏，transcript=对话记录，template=模板，blueprint=蓝图，insight=洞察，dashboard=仪表板。
5. 命令名、配置键、事件名、snake_case/camelCase 标识符、路径、URL、纯数字、纯标点原样保留。
6. 第二人称用“你”不用“您”；按钮/菜单用简洁动词，不用“请”；标点用中文全角；省略号用 …；中英文之间加一个半角空格；数字与中文单位按中文 UI 习惯处理。
7. 直译优先，简洁专业，不编造上下文；难以判断的零散 UI 词按字面翻译。`;

async function callLlm(items, timeoutMs = 180000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${endpoint}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'local-qwen',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `输入 JSON 数组：\n${JSON.stringify(items)}\n只输出 {"translations":[...]}，数量与顺序完全一致。` },
        ],
        temperature: 0.1,
        top_p: 0.8,
        max_tokens: 4096,
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '';
    return extractTranslations(content, items.length);
  } finally {
    clearTimeout(timer);
  }
}

function extractTranslations(content, expected) {
  let text = content.trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('response has no JSON object');
  const parsed = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(parsed.translations)) throw new Error('translations is not an array');
  if (parsed.translations.length !== expected) throw new Error(`translation count ${parsed.translations.length} != ${expected}`);
  return parsed.translations.map(x => typeof x === 'string' ? x : String(x ?? ''));
}

async function translateChunk(values) {
  if (values.length === 0) return [];
  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const out = await callLlm(values);
      const bad = out.map((zh, i) => ({ zh, src: values[i] })).filter(x => !x.zh.trim() || sig(x.zh) !== sig(x.src));
      if (!bad.length) return out;
      if (values.length === 1) {
        const fixed = repairSignature(values[0], out[0] || values[0]);
        return [fixed];
      }
      throw new Error(`signature/empty mismatch in ${bad.length}/${values.length} entries`);
    } catch (e) {
      lastError = e;
    }
  }
  if (values.length === 1) return [values[0]];
  const mid = Math.ceil(values.length / 2);
  const left = await translateChunk(values.slice(0, mid));
  const right = await translateChunk(values.slice(mid));
  return [...left, ...right];
}

function repairSignature(src, zh) {
  const need = sig(src).split('#');
  const got = sig(zh).split('#');
  let out = zh && zh.trim() ? zh : src;
  if (need[0] !== got[0]) {
    const missing = (src.match(/\{\{[^}]+\}\}/g) || []).filter(v => !out.includes(v));
    if (missing.length) out += (out.endsWith(' ') ? '' : ' ') + missing.join(' ');
  }
  if (need[1] !== got[1]) {
    const missing = (src.match(/\$t\([^)]+\)/g) || []).filter(v => !out.includes(v));
    if (missing.length) out += (out.endsWith(' ') ? '' : ' ') + missing.join(' ');
  }
  if (need[2] !== got[2]) {
    const missing = (src.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).filter(v => !out.includes(v));
    if (missing.length) out += (out.endsWith(' ') ? '' : ' ') + missing.join('');
  }
  return out;
}

const states = new Map();
const stats = { batchesDone: 0, chunksDone: 0, entriesDone: 0, fallbackSameAsEn: 0, startedAt: Date.now() };
function getState(id, input) {
  if (!states.has(id)) {
    const ck = loadJson(ckptFile(id), { translations: {} });
    ck.translations ||= {};
    for (const it of input.items) {
      if (Object.prototype.hasOwnProperty.call(ck.translations, it.v)) continue;
      if (Object.prototype.hasOwnProperty.call(seed, it.v)) ck.translations[it.v] = seed[it.v];
      else if (shouldCopy(it.v)) ck.translations[it.v] = it.v;
    }
    states.set(id, { input, translations: ck.translations, dirty: true, final: false });
  }
  return states.get(id);
}
function saveState(id) {
  const st = states.get(id);
  if (!st) return;
  fs.mkdirSync(STATE_DIR, { recursive: true });
  atomicWrite(ckptFile(id), JSON.stringify({ translations: st.translations }));
  st.dirty = false;
}
function maybeFinalize(id) {
  const st = states.get(id);
  if (!st || st.final) return false;
  const missing = st.input.items.filter(it => !Object.prototype.hasOwnProperty.call(st.translations, it.v));
  if (missing.length) return false;
  const result = {};
  let same = 0;
  for (const it of st.input.items) {
    result[it.v] = st.translations[it.v];
    if (st.translations[it.v] === it.v && !shouldCopy(it.v)) same++;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  atomicWrite(outFile(id), JSON.stringify(result));
  st.final = true;
  stats.batchesDone++;
  stats.fallbackSameAsEn += same;
  console.log(`batch-${id} finalized ${st.input.items.length} entries sameAsEn=${same}`);
  return true;
}

async function healthCheck() {
  const res = await fetch(`${endpoint}/health`);
  if (!res.ok) throw new Error(`llama server health HTTP ${res.status}`);
}

async function main() {
  if (!ids.length) throw new Error('no valid batch ids');
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.mkdirSync(LOG_DIR, { recursive: true });
  await healthCheck();

  const tasks = [];
  let totalEntries = 0;
  let llmEntries = 0;
  for (const id of ids) {
    const inputPath = path.join(BATCH_DIR, `batch-${id}.json`);
    if (!fs.existsSync(inputPath)) continue;
    if (fs.existsSync(outFile(id)) && !force) continue;
    const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    const st = getState(id, input);
    saveState(id);
    totalEntries += input.items.length;
    const remaining = input.items.filter(it => !Object.prototype.hasOwnProperty.call(st.translations, it.v));
    llmEntries += remaining.length;
    for (let i = 0; i < remaining.length; i += chunkSize) {
      tasks.push({ id, items: remaining.slice(i, i + chunkSize), index: i / chunkSize });
    }
  }
  console.log(`llm translate batches=${ids.length} pendingTasks=${tasks.length} totalEntries=${totalEntries} llmEntries=${llmEntries} chunk=${chunkSize} concurrency=${concurrency}`);
  if (!tasks.length) {
    for (const id of ids) if (states.has(id)) maybeFinalize(id);
    return;
  }

  const failures = [];
  let cursor = 0;
  async function worker(wi) {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      const st = states.get(task.id);
      const values = task.items.map(it => it.v);
      try {
        const translated = await translateChunk(values);
        for (let i = 0; i < values.length; i++) {
          st.translations[values[i]] = translated[i];
          if (translated[i] === values[i] && !shouldCopy(values[i])) stats.fallbackSameAsEn++;
        }
        saveState(task.id);
        stats.chunksDone++;
        stats.entriesDone += values.length;
        if (stats.chunksDone % 5 === 0 || stats.chunksDone === tasks.length) {
          const elapsed = ((Date.now() - stats.startedAt) / 1000).toFixed(0);
          console.log(`progress chunks=${stats.chunksDone}/${tasks.length} entries=${stats.entriesDone}/${llmEntries} elapsed=${elapsed}s`);
        }
        maybeFinalize(task.id);
      } catch (e) {
        failures.push({ batch: task.id, index: task.index, error: e.message, count: values.length, samples: values.slice(0, 5) });
        console.log(`chunk failed batch-${task.id}#${task.index}: ${e.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
  for (const id of ids) if (states.has(id)) maybeFinalize(id);
  atomicWrite(path.join(LOG_DIR, `llm-run-${Date.now()}.json`), JSON.stringify({ stats, failures, elapsedMs: Date.now() - stats.startedAt }, null, 1));
  console.log(`done batchesFinalized=${stats.batchesDone} chunks=${stats.chunksDone} entries=${stats.entriesDone} failures=${failures.length} sameAsEn=${stats.fallbackSameAsEn}`);
  if (failures.length) process.exitCode = 1;
}

await main();
