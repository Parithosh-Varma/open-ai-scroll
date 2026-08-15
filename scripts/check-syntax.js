/*
 * check-syntax.js - lightweight lint: syntax-check every .js file using
 * Node's own parser (handles both classic scripts and ES modules).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
const skipDirs = new Set(['node_modules', '.git', 'tests']);

function walk(dir) {
  let out = [];
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name) || name.startsWith('.')) continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) out = out.concat(walk(p));
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(root);
let failed = false;
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const isModule = /\bimport\s|\bexport\s/.test(src);
  const res = spawnSync(
    process.execPath,
    ['--check', ...(isModule ? ['--input-type=module'] : [])],
    { input: src, encoding: 'utf8' }
  );
  if (res.status !== 0) {
    failed = true;
    console.error(`Syntax error in ${relative(root, file)}:\n${res.stderr.trim()}`);
  }
}
if (failed) process.exit(1);
console.log(`OK: syntax-checked ${files.length} JS files.`);
