/* Rebuilds scripts/brand-type.ts from the vendored MXenon. Run it whenever the
   font or a brand string changes: `npm run brand:type`. The font hash travels
   into the generated module so a stale outline set fails the brand test. */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRAND_FONT_FILE, BRAND_TYPE_CASES } from '../packages/theme/brand.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const font = `${root}packages/theme/fonts/${BRAND_FONT_FILE}`;
const sha256 = createHash('sha256').update(readFileSync(font)).digest('hex');
const cases = JSON.stringify(BRAND_TYPE_CASES.map(({ text, weight }) => ({ text, weight })));

execFileSync('python3', [
  fileURLToPath(new URL('brand-type-extract.py', import.meta.url)),
  font,
  `${root}scripts/brand-type.ts`,
  sha256,
], { input: cases, stdio: ['pipe', 'inherit', 'inherit'] });
