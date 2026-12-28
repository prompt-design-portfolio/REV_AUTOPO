#!/usr/bin/env node
// Stops a commit that would put customer data or a password in this public repository.
//   node tests/check-staged.mjs          looks at what is about to be committed
//   node tests/check-staged.mjs --since origin/main    looks at everything that is new since then
// To have git run it before every commit, once per copy of the repository:
//   git config core.hooksPath .githooks
import { execFileSync } from 'node:child_process';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const since = process.argv.includes('--since') ? process.argv[process.argv.indexOf('--since') + 1] : null;

const DATA_FILE = /\.(csv|tsv|xlsx?|ods|numbers|db|sqlite3?|mbox|eml|pem|key|p12|env)$|(^|\/)\.env|(^|\/)(codes|leads|assignments?|permits?|households?|customers?|contacts?)[^/]*\.(txt|json|jsonl)$/i;
const SAMPLE = /^tools\/[^/]+\/sample\/sample-[^/]+\.csv$/;

// what may appear: the company's own published numbers and addresses, reserved test numbers and example addresses
const FINE_PHONE = /^(?:301450\d{4}|2409815701|8665727335)$|^\d{3}5550[01]\d\d$/;
const FINE_MAIL = /@(?:example\.(?:com|org|net)|.*\.example|anthropic\.com|.*\.invalid)$/i;
const RULES = [
  ['a phone number', /(?<![\d.\-/#a-z])(?:\+?1[ .-]?)?\(?([2-9]\d{2})\)?[ .-]([2-9]\d{2})[ .-](\d{4})(?![\d\-.])/gi, m => !FINE_PHONE.test(m[1] + m[2] + m[3])],
  ['an email address', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m => !FINE_MAIL.test(m[0]) && !/@\d/.test(m[0])],
  ['a password or key', /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk|pk|rk)_(?:live|test)_\w{16,}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_\w{30,}|\bxox[abps]-[\w-]{20,}|\bAIza[\w-]{30,}/g, () => true]
];

export function problems(files, read) {
  const found = [];
  for (const file of files) {
    if (DATA_FILE.test(file) && !SAMPLE.test(file)) { found.push(`${file}: looks like a data file`); continue; }
    if (/\.(webp|png|jpe?g|gif|svg|glb|woff2|m4a|mp4|ico|pdf)$|(^|\/)vendor\/|\.min\.js$|(^|\/)check-staged/i.test(file)) continue;
    const text = read(file);
    text.split('\n').forEach((line, i) => {
      for (const [what, pattern, bad] of RULES) for (const m of line.matchAll(pattern)) if (bad(m)) found.push(`${file}:${i + 1}: ${what}`);
    });
  }
  return [...new Set(found)];
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const range = since ? [`${since}...HEAD`] : ['--cached'];
  const files = git('diff', ...range, '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  const found = problems(files, f => git('show', (since ? 'HEAD:' : ':') + f));
  if (found.length) {
    console.error('Stopped. This repository is public, and these must not go in it:\n  ' + found.join('\n  '));
    process.exit(1);
  }
  console.log(`Checked ${files.length} files: no customer data or passwords found.`);
}
