// Rebrand the language packs: «لایو شلم»/«شلم لایو» → «توکر», تتر → توکر, USDT → TJOKER, ₮ → توکر.
// Usage: node tools/patch-i18n-brand.mjs <file-or-dir> [...]
import fs from 'node:fs';
import path from 'node:path';

const REPL = [
  ['لایو شلم - Shelem Live', 'توکر - Tjoker'],
  ['لایوشلم', 'توکر'],
  ['لایو شلم', 'توکر'],
  ['تتر TRC-20', 'توکر'],
  ['تتر TRC20', 'توکر'],
  [' (شبکه TRC-20)', ''],
  ['تتر', 'توکر'],
  ['USDT', 'TJOKER'],
  ['₮', 'توکر'],
  ['Shelem Live', 'Tjoker'],
  ['SHELEM LIVE', 'TJOKER'],
];

function patchValue(v) {
  if (typeof v !== 'string') return v;
  let out = v;
  for (const [a, b] of REPL) out = out.split(a).join(b);
  return out;
}

function walk(obj) {
  if (Array.isArray(obj)) return obj.map(walk);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = walk(v);
    return out;
  }
  return patchValue(obj);
}

function patchFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const json = JSON.parse(raw);
  const next = walk(json);
  const serialized = JSON.stringify(next, null, 2) + '\n';
  const changed = serialized !== raw ? 1 : 0;
  if (changed) fs.writeFileSync(file, serialized, 'utf8');
  console.log(`${file}: ${changed ? 'patched' : 'unchanged'}`);
  return changed;
}

const targets = process.argv.slice(2);
if (!targets.length) {
  console.error('usage: node patch-i18n-brand.mjs <file-or-dir> [...]');
  process.exit(1);
}
let total = 0;
for (const t of targets) {
  if (fs.statSync(t).isDirectory()) {
    for (const f of fs.readdirSync(t)) {
      if (f.endsWith('.json')) total += patchFile(path.join(t, f));
    }
  } else {
    total += patchFile(t);
  }
}
console.log('total changed values:', total);
