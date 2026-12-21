#!/usr/bin/env node
// Stamps the publication date on the public policy pages. Run once, at publication, after the owner approves deployment:
//   node scripts/set-effective-date.mjs 2026-12-22
// Replaces the "[date of publication]" marker and nothing else. Idempotent: pages already stamped are left alone.
// Earlier versions stay in each page's archive folder; this script never touches them.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iso = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '') || Number.isNaN(Date.parse(iso)) || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) {
  console.error('usage: node scripts/set-effective-date.mjs YYYY-MM-DD');
  process.exit(2);
}
const label = new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
let changed = 0;
for (const dir of readdirSync(root, { withFileTypes: true })) {
  if (!dir.isDirectory() || ['assets', 'products', 'product', 'category', 'brands', 'scripts', 'tests', 'docs', 'node_modules'].includes(dir.name) || dir.name.startsWith('.')) continue;
  const file = path.join(root, dir.name, 'index.html');
  if (!existsSync(file)) continue;
  const html = readFileSync(file, 'utf8');
  const next = html.replaceAll('<span class="effective-date">[date of publication]</span>', `<time class="effective-date" datetime="${iso}">${label}</time>`);
  if (next !== html) { writeFileSync(file, next); changed++; console.log(`stamped /${dir.name}/`); }
  // Archived earlier versions say when they were replaced.
  const archive = path.join(root, dir.name, 'archive');
  if (!existsSync(archive)) continue;
  for (const version of readdirSync(archive, { withFileTypes: true })) {
    const old = path.join(archive, version.name, 'index.html');
    if (!version.isDirectory() || !existsSync(old)) continue;
    const before = readFileSync(old, 'utf8');
    const after = before.replaceAll('replaced on [date of publication]', `replaced on ${label}`);
    if (after !== before) { writeFileSync(old, after); changed++; console.log(`stamped /${dir.name}/archive/${version.name}/`); }
  }
}
console.log(`${changed} page(s) stamped with ${label}`);
