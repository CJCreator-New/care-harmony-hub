import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contrastFailures, renderCss } from './tokens.mjs';

const failures = contrastFailures();
if (failures.length > 0) {
  for (const { theme, fg, bg, floor, ratio } of failures) {
    console.error(`${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}, needs ${floor}`);
  }
  process.exit(1);
}
const target = fileURLToPath(new URL('../../src/styles/tokens.css', import.meta.url));
writeFileSync(target, renderCss());
console.log(`Wrote ${target}`);
