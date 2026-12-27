// Regenerates public/assets/asset-manifest.json from the files on disk.
// Dirs: brand, cards, gem, ui-g, ui-h, ui-m, ui-miz, ui-p, ui-s, ui-t + the top-level files.
// Only the WebP build of each artwork is listed (the PNG/JPG originals stay on the
// server for the legacy ?view=web app and for already-installed Android builds, but the
// web boot downloader must not pull them).
// Usage: node tools/update-asset-manifest.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = 'D:/shelem-live/public/assets';
const manifestPath = path.join(root, 'asset-manifest.json');
const dirs = ['brand', 'cards', 'gem', 'ui-g', 'ui-h', 'ui-k', 'ui-m', 'ui-miz', 'ui-p', 'ui-s', 'ui-t'];
const top = [
  'av-1.webp',
  'av-2.webp',
  'av-3.webp',
  'av-me.webp',
  'league-gold-cut.webp',
  'league-legend-cut.webp',
  'league-platinum-cut.webp',
  'league-rookie-cut.webp',
  'league-silver-cut.webp',
  'shelem_core.wasm',
];

// WebP files a newer release superseded. They stay on the server (already
// installed Android builds still ask for them by name) but are not listed, so
// the web boot downloader neither fetches them nor keeps them in its cache.
const RETIRED = new Set([
  'ui-h/h-banner.webp',
  'ui-h/h-bar-coin.webp',
  'ui-h/h-bar-teth.webp',
  'ui-h/h-nav-2.webp',
]);

const files = [];
for (const d of dirs) {
  const dir = path.join(root, d);
  if (!fs.existsSync(dir)) continue;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isFile()) continue;
    if (!e.name.toLowerCase().endsWith('.webp')) continue;
    const rel = `${d}/${e.name}`;
    if (RETIRED.has(rel)) continue;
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
