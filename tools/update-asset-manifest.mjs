// Regenerates public/assets/asset-manifest.json from the files on disk.
// Dirs: brand, cards, gem, ui-g, ui-h, ui-m, ui-miz, ui-p, ui-s, ui-t + the top-level files.
// Usage: node tools/update-asset-manifest.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = 'D:/shelem-live/public/assets';
const manifestPath = path.join(root, 'asset-manifest.json');
const dirs = ['brand', 'cards', 'gem', 'ui-g', 'ui-h', 'ui-k', 'ui-m', 'ui-miz', 'ui-p', 'ui-s', 'ui-t'];
const top = [
  'av-1.jpg',
  'av-2.jpg',
  'av-3.jpg',
  'av-me.jpg',
  'league-gold-cut.png',
  'league-legend-cut.png',
  'league-platinum-cut.png',
  'league-rookie-cut.png',
  'league-silver-cut.png',
  'shelem_core.wasm',
];

const files = [];
for (const d of dirs) {
  const dir = path.join(root, d);
  if (!fs.existsSync(dir)) continue;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isFile()) continue;
    const rel = `${d}/${e.name}`;
    files.push({ p: rel, s: fs.statSync(path.join(root, rel)).size });
  }
}
for (const f of top) {
  const rel = f;
  if (!fs.existsSync(path.join(root, rel))) {
    console.error('MISSING', rel);
    continue;
  }
  files.push({ p: rel, s: fs.statSync(path.join(root, rel)).size });
}
files.sort((a, b) => a.p.localeCompare(b.p));
const id = crypto
  .createHash('md5')
  .update(files.map((f) => `${f.p}:${f.s}`).join('|'))
  .digest('hex')
  .slice(0, 16);
const manifest = {
  v: 1,
  id,
  generatedAt: new Date().toISOString(),
  base: 'assets',
  count: files.length,
  totalBytes: files.reduce((a, f) => a + f.s, 0),
  files,
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log('files:', manifest.count, 'total MB:', (manifest.totalBytes / 1048576).toFixed(2), 'id:', manifest.id);
