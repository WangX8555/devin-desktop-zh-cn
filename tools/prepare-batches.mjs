// 翻译批次准备:
//  1. 拍平 en 资源 → keypath→value
//  2. 按值去重 → 唯一值批次(每批 ~450 个唯一值), review ns 优先, 然后按引用次数排序
//  3. 输出 work/batches/batch-NN.json + work/value-map.json (值→keypath 列表)
//  4. 同时生成种子翻译(merged dom dict 精确命中的部分) —— 舰队产物的底
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORK = path.join(ROOT, 'work');
const BATCH_DIR = path.join(WORK, 'batches');
fs.mkdirSync(BATCH_DIR, { recursive: true });

function flat(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[p] = v;
    else if (Array.isArray(v)) v.forEach((s, i) => { if (typeof s === 'string') out[`${p}.${i}`] = s; });
    else if (v && typeof v === 'object') flat(v, p, out);
  }
  return out;
}

const trans = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'en-translation.json'), 'utf8'));
const review = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'en-review.json'), 'utf8'));
const ft = flat(trans);
const fr = flat(review);

// value → keypaths (区分所属 ns)
const valueMap = {};   // value → {translation: [...keys], review: [...keys]}
function add(map, v, ns, k) {
  if (!map[v]) map[v] = { translation: [], review: [] };
  map[v][ns].push(k);
}
for (const [k, v] of Object.entries(ft)) add(valueMap, v, 'translation', k);
for (const [k, v] of Object.entries(fr)) add(valueMap, v, 'review', k);

// 批次: review 里的值优先排前; 其余按引用次数降序
const values = Object.keys(valueMap);
const reviewValues = values.filter(v => valueMap[v].review.length > 0);
const transOnlyValues = values.filter(v => valueMap[v].review.length === 0);
transOnlyValues.sort((a, b) =>
  (valueMap[b].translation.length - valueMap[a].translation.length) || (a.length - b.length));

const ordered = [...reviewValues, ...transOnlyValues];
const BATCH_SIZE = 450;
const batches = [];
for (let i = 0; i < ordered.length; i += BATCH_SIZE) {
  const slice = ordered.slice(i, i + BATCH_SIZE);
  batches.push(slice.map(v => ({
    v,
    hint: (valueMap[v].translation[0] || valueMap[v].review[0] || ''),
    inReview: valueMap[v].review.length > 0,
    n: valueMap[v].translation.length + valueMap[v].review.length,
  })));
}

for (let i = 0; i < batches.length; i++) {
  const id = String(i + 1).padStart(2, '0');
  fs.writeFileSync(path.join(BATCH_DIR, `batch-${id}.json`), JSON.stringify({
    batch: id, count: batches[i].length, items: batches[i],
  }, null, 1));
}
fs.writeFileSync(path.join(WORK, 'value-map.json'), JSON.stringify(valueMap));
console.log('batches:', batches.length, '| unique values:', values.length);
console.log('review-derived values:', reviewValues.length);

// ---- 种子翻译: dom 精确词典命中 ----
const domDict = JSON.parse(fs.readFileSync(path.join(ROOT, 'translations', 'dom-dict.json'), 'utf8'));
const seed = {};
for (const v of values) if (Object.prototype.hasOwnProperty.call(domDict, v)) seed[v] = domDict[v];
fs.writeFileSync(path.join(WORK, 'seed-zh.json'), JSON.stringify(seed, null, 0));
console.log('seed translations:', Object.keys(seed).length);
