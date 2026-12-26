// Rebrand remaining documentation mentions of the old name.
import fs from 'node:fs';

const REPL = [
  ['Shah Shelem Live', 'Tjoker'],
  ['لایو شلم - Shelem Live', 'توکر - Tjoker'],
  ['لایو شلم', 'توکر'],
  ['SHELEM LIVE', 'TJOKER'],
  ['Shelem Live', 'Tjoker'],
];

const files = process.argv.slice(2);
for (const f of files) {
  const raw = fs.readFileSync(f, 'utf8');
  let out = raw;
  for (const [a, b] of REPL) out = out.split(a).join(b);
  if (out !== raw) {
    fs.writeFileSync(f, out, 'utf8');
    console.log(`${f}: patched`);
  } else {
    console.log(`${f}: unchanged`);
  }
}
