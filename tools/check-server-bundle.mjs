// Quick sanity check: decode escaped Persian strings from dist-server/server.mjs
import fs from 'node:fs';
const s = fs.readFileSync(new URL('../dist-server/server.mjs', import.meta.url), 'utf8');
const m = s.match(/TREASURY: ("(?:[^"\\]|\\.)*")/);
console.log('TREASURY label:', m ? JSON.parse(m[1]) : 'not found');
const unescaped = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const count = (w) => unescaped.split(w).length - 1;
console.log('توکر count:', count('توکر'));
console.log('تتر count:', count('تتر'));
console.log('USDT count:', count('USDT'));
console.log('Shelem Live count:', count('Shelem Live'));
console.log('Tjoker count:', count('Tjoker'));
