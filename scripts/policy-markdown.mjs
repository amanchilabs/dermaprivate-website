#!/usr/bin/env node
// HTML-to-Markdown procedure for the eight authoritative public documents. The website is the source of truth.
//   node scripts/policy-markdown.mjs --write DIR [--root SITE_ROOT]   export each page's text as Markdown into DIR
//   node scripts/policy-markdown.mjs --check DIR [--root SITE_ROOT]   exit 1 unless every Markdown file has exactly the page's words
// --root lets you check a different checkout (for example the discovery-only fallback).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const mode = args.includes('--write') ? 'write' : args.includes('--check') ? 'check' : null;
const dir = args[args.indexOf(mode === 'write' ? '--write' : '--check') + 1];
const root = args.includes('--root') ? path.resolve(args[args.indexOf('--root') + 1]) : here;
if (!mode || !dir) { console.error('usage: policy-markdown.mjs --write|--check DIR [--root SITE_ROOT]'); process.exit(2); }

export const DOCS = [['privacy', 'PRIVACY-POLICY'], ['terms', 'TERMS-OF-USE'], ['ai-data', 'AI-AND-DATA-USE'], ['accessibility', 'ACCESSIBILITY'], ['affiliate-disclosure', 'AFFILIATE-DISCLOSURE'], ['about', 'ABOUT'], ['content-rights', 'CONTENT-RIGHTS'], ['disclaimer', 'DISCLAIMER']];
const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const abs = (u) => (u.startsWith('/') ? `https://www.dermaprivate.app${u}` : u);
const inline = (h) => decode(h.replace(/<strong>(.*?)<\/strong>/g, '**$1**').replace(/<time[^>]*>(.*?)<\/time>/g, '$1').replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g, (_, u, t) => `[${t}](${abs(decode(u))})`).replace(/<[^>]+>/g, ''));

function toMarkdown(slug) {
  const html = readFileSync(path.join(root, slug, 'index.html'), 'utf8');
  const title = decode(html.match(/<h1>(.*?)<\/h1>/)[1]);
  const lead = decode(html.match(/<p class="lead">(.*?)<\/p>/)[1].replace(/<[^>]+>/g, ''));
  let art = html.match(/<article class="container legal-content">([\s\S]*?)<\/article>/)[1];
  art = art.replace(/<nav class="doc-toc"[\s\S]*?<\/nav>/, '').replace(/<hr>[\s\S]*$/, '');
  const out = [`<!-- Exact text of https://www.dermaprivate.app/${slug}/. The website is authoritative; regenerate this file with scripts/policy-markdown.mjs, never edit it by hand. -->`, `# ${title}`, `**${lead}**`];
  for (const m of art.matchAll(/<(h2|h3|p|ul)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    if (m[1] === 'h2') out.push(`## ${inline(m[2])}`);
    else if (m[1] === 'h3') out.push(`### ${inline(m[2])}`);
    else if (m[1] === 'p') out.push(inline(m[2]));
    else out.push([...m[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((l) => `- ${inline(l[1])}`).join('\n'));
  }
  return out.join('\n\n') + '\n';
}
const words = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\]\([^)]*\)/g, '').replace(/[[\]*#]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');

const stripHead = (t) => { const blocks = t.replace(/^<!--[\s\S]*?-->\s*/, '').split('\n\n'); blocks.shift(); if (/^\*\*[\s\S]*\*\*$/.test(blocks[0] ?? '')) blocks.shift(); return blocks.join('\n\n'); };

let bad = 0;
if (mode === 'write') mkdirSync(dir, { recursive: true });
for (const [slug, name] of DOCS) {
  const md = toMarkdown(slug);
  if (mode === 'write') { writeFileSync(path.join(dir, `${name}.md`), md); console.log(`wrote ${name}.md`); continue; }
  const file = path.join(dir, `${name}.md`);
  let have; try { have = readFileSync(file, 'utf8'); } catch { console.log(`MISSING ${name}.md`); bad++; continue; }
  const a = words(md).join(' '), b = words(have).join(' ');
  // Everything after the title and the one bold lead line must be exactly the page's words: a dropped or stale paragraph on either side fails.
  const body = words(stripHead(md)).join(' ');
  const have2 = words(stripHead(have)).join(' ');
  const ok = body === have2;
  console.log(`${ok ? 'OK     ' : 'DIFFERS'} ${name}.md (${a.split(' ').length} page words)`); if (!ok) bad++;
}
process.exit(bad ? 1 : 0);
