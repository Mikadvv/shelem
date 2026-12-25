import { STRINGS } from './src/i18n/strings.ts';
import fs from 'node:fs';

fs.mkdirSync('D:/shelem/i18n-out', { recursive: true });
for (const lang of Object.keys(STRINGS)) {
  fs.writeFileSync(
    `D:/shelem/i18n-out/web.${lang}.json`,
    JSON.stringify(STRINGS[lang as keyof typeof STRINGS], null, 2),
    'utf8'
  );
  console.log('wrote web', lang, Object.keys(STRINGS[lang as keyof typeof STRINGS]).length, 'sections');
}
