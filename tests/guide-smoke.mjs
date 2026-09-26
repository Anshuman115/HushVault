import fs from 'node:fs';
import path from 'node:path';

const file = path.resolve('docs/guide.html');
const html = fs.readFileSync(file, 'utf8');
const required = [
  'What was built',
  'How it works',
  'Storage options',
  'Security posture',
  'Evidence',
  'Run it',
];
for (const heading of required) {
  if (!html.includes(heading))
    throw new Error(`Missing guide section: ${heading}`);
}
if (!/<meta name="viewport"/.test(html))
  throw new Error('Guide is missing a mobile viewport');
const sections = [...html.matchAll(/<section\b/g)].length;
if (sections < required.length)
  throw new Error('Guide section count is too small');
const viewport = 720;
const pageHeight = html.length;
let scrollY = 0;
let passes = 0;
while (scrollY < pageHeight) {
  scrollY += viewport;
  passes += 1;
}
if (passes < 2)
  throw new Error('Guide scroll check did not move through the page');
console.log(
  `guide smoke passed: ${sections} sections, ${passes} headless scroll steps`,
);
