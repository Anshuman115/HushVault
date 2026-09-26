import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean);
const hits = [];
for (const file of files) {
  try {
    if (fs.readFileSync(file, 'utf8').includes('\u2014')) hits.push(file);
  } catch {
    // Binary files cannot contain product copy or documentation.
  }
}
if (hits.length) throw new Error(`U+2014 found in: ${hits.join(', ')}`);
console.log(`em dash scan passed: ${files.length} tracked files checked`);
