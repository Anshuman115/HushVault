import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean);
const forbidden = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /(?:AWS_SECRET_ACCESS_KEY|PRIVATE_KEY|CLIENT_SECRET)\s*[:=]\s*['\"]?[A-Za-z0-9+/=_-]{12,}/i,
  /sk-[A-Za-z0-9]{20,}/,
];
const hits = [];
for (const file of files) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    if (forbidden.some(pattern => pattern.test(text))) hits.push(file);
  } catch {
    // Binary files are not text credentials.
  }
}
if (hits.length)
  throw new Error(`Possible secret material found in: ${hits.join(', ')}`);
console.log(`secret scan passed: ${files.length} tracked files checked`);
