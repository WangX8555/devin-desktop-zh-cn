import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function load(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); }
function flat(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[p] = v;
    else if (Array.isArray(v)) v.forEach((s, i) => { if (typeof s === 'string') out[`${p}.${i}`] = s; });
    else if (v && typeof v === 'object') flat(v, p, out);
  }
  return out;
}
function sig(s) {
  const vars = (s.match(/\{\{[^}]+\}\}/g) || []).sort().join('|');
  const nests = (s.match(/\$t\([^)]+\)/g) || []).sort().join('|');
  const tags = (s.match(/<\/?[A-Za-z0-9][A-Za-z0-9_-]*\s*\/?>/g) || []).sort().join('|');
  return vars + '#' + nests + '#' + tags;
}

const pairs = [
  [flat(load('translations/en-translation.json')), flat(load('translations/zh-translation.json'))],
  [flat(load('translations/en-review.json')), flat(load('translations/zh-review.json'))],
];
for (const [en, zh] of pairs) {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'zh key set differs from en');
  for (const [k, value] of Object.entries(en)) {
    assert.ok(zh[k] && zh[k].trim(), `empty translation at ${k}`);
    assert.equal(sig(zh[k]), sig(value), `placeholder/tag signature mismatch at ${k}`);
  }
}
const zhAll = { ...pairs[0][1], ...pairs[1][1] };
assert.equal(pairs[0][1]['actionModelPicker.thinking'], 'Thinking');
assert.equal(pairs[0][1]['actionModelPicker.effortLow'], 'Low');
assert.equal(pairs[0][1]['actionModelPicker.effortMedium'], 'Medium');
assert.equal(pairs[0][1]['actionModelPicker.effortHigh'], 'High');
assert.equal(pairs[0][1]['actionModelPicker.effortMax'], 'Max');
assert.equal(Object.values(zhAll).some(v => v.includes('前哨')), false, 'outpost translated as 前哨');
const prExceptions = new Set(['settings.bitbucketWebhookStepEvents', 'settings.bitbucketWebhookStepEventsAutomations']);
const prBad = Object.entries(zhAll).filter(([k, v]) => /pull request/i.test(v) && !prExceptions.has(k));
assert.deepEqual(prBad, [], 'pull request should be normalized to PR');

const dict = load('translations/dom-dict.json');
const regex = load('translations/dom-regex.json');
assert.ok(Object.keys(dict).length > 4000, 'DOM dict unexpectedly small');
assert.ok(regex.length > 500, 'DOM regex unexpectedly small');
for (const [pattern] of regex) new RegExp(pattern);
const { buildScript } = await import('../src/dom-script.mjs');
new Function(buildScript(dict, regex));
console.log('PASS test-quality');
