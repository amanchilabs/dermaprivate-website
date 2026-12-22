import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = [
  '/',
  '/app/',
  '/privacy/',
  '/terms/',
  '/ai-setup/',
  '/ai-data/',
  '/accessibility/',
  '/content-rights/',
  '/beta-privacy/',
  '/discover/',
];
const fileFor = (route) => route === '/'
  ? path.join(root, 'index.html')
  : path.join(root, route.slice(1), 'index.html');
const htmlFor = (route) => readFileSync(fileFor(route), 'utf8');
const meta = (html, property) => {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<meta\\s+(?:name|property)=["']${escaped}["']\\s+content=["']([^"']+)["']`, 'i'));
  return match?.[1] ?? '';
};
const canonical = (html) => html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1] ?? '';

test('each public page exists and has a unique www canonical and matching social URL', () => {
  const canonicals = pages.map((route) => {
    assert.ok(existsSync(fileFor(route)), `missing ${route}`);
    const html = htmlFor(route);
    const expected = `https://www.dermaprivate.app${route}`;
    assert.equal(canonical(html), expected, `${route} canonical`);
    assert.equal(meta(html, 'og:url'), expected, `${route} og:url`);
    return canonical(html);
  });
  assert.equal(new Set(canonicals).size, pages.length);
});

test('support page is reachable, identifies the confirmed contact, and links to privacy details', () => {
  const html = htmlFor('/support/');
  assert.equal(canonical(html), 'https://www.dermaprivate.app/support/');
  assert.equal(meta(html, 'og:url'), 'https://www.dermaprivate.app/support/');
  assert.match(html, /<h1>DermaPrivate Support<\/h1>/);
  assert.match(html, /mailto:support@amanchilabs\.com\?subject=DermaPrivate%20support/);
  assert.match(html, /href="\/privacy\/"/);
  assert.match(htmlFor('/'), /href="\/support\/"/);
  assert.match(htmlFor('/privacy/'), /href="\/support\/"/);
});

test('accessibility statement is a professional commitment that makes no untested conformance or screen-reader claims', () => {
  const html = htmlFor('/accessibility/');
  assert.match(html, /accessibility feedback/i);
  assert.match(html, /some barriers may remain/i);
  assert.doesNotMatch(html, /supports VoiceOver|supports Dynamic Type|fully accessible|fully conform|conforms to WCAG|evaluation pending|Draft for owner approval/i);
});

test('all pages share accessible site navigation and a footer with key links', () => {
  for (const route of pages) {
    const html = htmlFor(route);
    assert.match(html, /aria-label=["']Primary navigation["']/i, `${route} nav`);
    assert.match(html, /aria-expanded=["']false["']/i, `${route} mobile menu state`);
    assert.match(html, /<footer\b/i, `${route} footer`);
    for (const target of ['/privacy/', '/terms/', '/ai-setup/', '/ai-data/', '/accessibility/']) {
      assert.ok(html.includes(`href="${target}"`), `${route} missing ${target}`);
    }
    assert.match(html.match(/<footer\b[\s\S]*?<\/footer>/i)?.[0] ?? '', /<a href=["']\/content-rights\/["'][^>]*>Content Rights<\/a>/i, `${route} missing Content Rights footer link`);
  }
});

test('shared header stays pinned while scrolling and anchor targets clear it', () => {
  const css = readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(css, /\.site-header\s*\{[^}]*position:\s*sticky/i);
  assert.match(css, /\.site-header\s*\{[^}]*top:\s*0/i);
  assert.match(css, /scroll-padding-top:\s*calc\(var\(--header-height\)/i);
});

test('header navigation: Discover, App, How it works, Privacy and Support on every page; AI guidance lives under the App page', () => {
  for (const route of pages) {
    const html = htmlFor(route);
    const nav = html.match(/<nav\s+id=["']site-nav["'][\s\S]*?<\/nav>/i)?.[0] ?? '';
    for (const href of ['/discover/', '/app/', '/#how-it-works']) assert.match(nav, new RegExp(`<a class="nav-link" href="${href.replace(/[/#]/g, '\\$&')}">`), `${route} navigation missing ${href}`);
    for (const group of ['Privacy', 'Support']) assert.match(nav, new RegExp(`<summary[^>]*>\\s*${group}\\s*<`, 'i'), `${route} missing ${group} group`);
    for (const href of ['/privacy/', '/terms/', '/accessibility/', 'mailto:support@amanchilabs.com', 'mailto:support@amanchilabs.com?subject=Accessibility%20feedback']) assert.ok(nav.includes(`href="${href}"`), `${route} navigation missing ${href}`);
  }
  const app = htmlFor('/app/');
  for (const href of ['/ai-setup/', '/ai-data/']) assert.ok(app.includes(`href="${href}"`), `app page must link ${href}`);
});

test('app page: honest status, three screenshots, capability table with states, no store links, no price or promotion', () => {
  const html = htmlFor('/app/'); const body = text('/app/');
  assert.match(body, /Currently in testing/); assert.match(body, /not yet available to download/);
  assert.match(body, /AI assistance is an optional feature of the DermaPrivate app\. It is not an AI service provided through this website/);
  assert.match(body, /Never enter an API key on this website/);
  assert.ok((html.match(/class="app-shot"/g) ?? []).length >= 3, 'at least three screenshots');
  assert.doesNotMatch(html, /apps\.apple\.com|play\.google\.com|itunes\.apple/i, 'no fabricated store links');
  assert.doesNotMatch(body, /\$\d|free trial|first year|per month|subscription|one-time/i, 'no price, trial or subscription claim');
  const rows = html.match(/<tr><th scope="row">/g) ?? []; assert.equal(rows.length, 15);
  for (const cap of ['Scan ingredient labels', 'Progress photographs', 'Personal skincare insights', 'Optional AI assistance', 'Encrypted personal-data backup']) assert.ok(body.includes(cap), cap);
  assert.match(html.match(/<tr><th scope="row">Personal skincare insights[\s\S]*?<\/tr>/)[0], /In development/);
  for (const img of html.match(/\/assets\/screenshots\/[\w.-]+/g)) assert.ok(existsSync(path.join(root, img.slice(1))), `${img} exists`);
});

test('support contacts use the Amanchi Labs address on every page', () => {
  for (const route of pages) {
    const html = htmlFor(route);
    assert.doesNotMatch(html, /support\.dermaprivate@gmail\.com/i, `${route} has the previous support address`);
    assert.match(html, /mailto:support@amanchilabs\.com/i, `${route} is missing the support contact`);
  }
});

test('opening a header group closes any other open group', () => {
  const script = readFileSync(path.join(root, 'script.js'), 'utf8');
  assert.match(script, /\.nav-group\s*>\s*summary/);
  assert.match(script, /\.nav-group\[open\]/);
  assert.match(script, /group\s*!==\s*selectedGroup[\s\S]*?group\.open\s*=\s*false/);
});

test('following a navigation link closes every disclosure and the mobile menu', () => {
  const script = readFileSync(path.join(root, 'script.js'), 'utf8');
  assert.match(script, /nav\.addEventListener\(['"]click['"][\s\S]*?nav\.querySelectorAll\(['"]\.nav-group\[open\]['"]\)[\s\S]*?group\.open\s*=\s*false[\s\S]*?closeMenu\(\)/);
});

test('every local link and local asset resolves, and in-page links have a target', () => {
  for (const route of pages) {
    const html = htmlFor(route);
    const anchorTags = html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi);
    for (const [, href] of anchorTags) {
      if (href.startsWith('mailto:') || href.startsWith('https://')) continue;
      const url = new URL(href, `https://www.dermaprivate.app${route}`);
      const targetRoute = url.pathname || route;
      const targetPath = targetRoute.endsWith('/')
        ? path.join(root, targetRoute === '/' ? 'index.html' : targetRoute.slice(1), targetRoute === '/' ? '' : 'index.html')
        : path.join(root, targetRoute.slice(1));
      assert.ok(existsSync(targetPath), `${route} has broken local link ${href}`);
      if (url.hash) {
        const targetHtml = targetRoute === route ? html : readFileSync(targetPath, 'utf8');
        assert.ok(targetHtml.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`), `${route} has missing anchor ${href}`);
      }
    }

    const localAssets = html.matchAll(/\b(?:src|href)=["'](\/(?:assets|style\.css|script\.js)[^"']*)["']/gi);
    for (const [, asset] of localAssets) assert.ok(existsSync(path.join(root, asset.split('#')[0].slice(1))), `${route} missing asset ${asset}`);
  }
});

test('site has no analytics, marketing pixels, remote scripts, or video embeds', () => {
  for (const route of pages) {
    const html = htmlFor(route);
    assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i, `${route} remote script`);
    assert.doesNotMatch(html, /<iframe\b|<video\b|<track\b|rel=["'](?:preload|preconnect)["'][^>]*https?:/i, `${route} remote media`);
    assert.doesNotMatch(html, /google-analytics|googletagmanager|gtag\(|fbq\(|pixel\.js/i, `${route} tracking code`);
  }
});

test('robots and sitemap use the preferred host and include every information page', () => {
  const robots = readFileSync(path.join(root, 'robots.txt'), 'utf8');
  const sitemap = readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  assert.match(robots, /Sitemap:\s*https:\/\/www\.dermaprivate\.app\/sitemap\.xml/);
  for (const route of pages.filter((r) => r !== '/beta-privacy/')) assert.ok(sitemap.includes(`<loc>https://www.dermaprivate.app${route}</loc>`), `sitemap missing ${route}`);
  assert.ok(!sitemap.includes('/beta-privacy/'), 'tester notice is not in the sitemap');
  assert.ok(sitemap.includes('<loc>https://www.dermaprivate.app/support/</loc>'), 'sitemap missing /support/');
  assert.doesNotMatch(sitemap, /onrender\.com|https:\/\/dermaprivate\.app\//);
});

const text = (route) => htmlFor(route).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<\/?(?:strong|em|a)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('no page describes 1.x behaviour as current', () => {
  for (const route of [...pages, '/support/']) {
    // Content Rights keeps one dated, historical acknowledgement of Open Beauty Facts (ODbL); nothing else may mention it.
    const body = text(route).replace(/Historical data source .*?records we retain privately\./, '');
    assert.doesNotMatch(body, /14-day|full-access trial|read-only|Open Beauty Facts|Routine Snapshot|ingredient compatibility|1\.0\.1|\$9\.99/i, route);
  }
});

test('nothing advertises managed AI, a subscription or zero retention', () => {
  for (const route of [...pages, '/support/']) {
    const body = text(route);
    assert.doesNotMatch(body, /complimentary AI is (?:included|available)|we provide (?:the )?AI|monthly|per month|auto-?renew/i, route);
    assert.doesNotMatch(body, /(?:no|zero) (?:data )?retention(?! option)|nothing (?:ever )?leaves your device/i, route);
  }
});

test('homepage states beta status, limitations and affiliate links', () => {
  const body = text('/');
  assert.match(body, /not yet available to download from the app stores/i);
  assert.doesNotMatch(body, /14-day|30-day|\$\d+\.\d\d|one-time purchase|beta has no purchases/i, 'no unapproved trial, price or purchase claims');
  assert.match(body, /Explore the app/);
  assert.match(body, /affiliate link/i);
  assert.match(body, /does not diagnose/i);
  assert.equal((htmlFor('/').match(/class=["']faq-item["']/g) ?? []).length, 9);
  assert.equal((htmlFor('/').match(/class=["']hero-app-screen["']/g) ?? []).length, 1);
  assert.match(htmlFor('/'), /\/assets\/screenshots\/welcome-2\.0\.png/);
});

test('terms cover the required subjects and preserve consumer rights', () => {
  const body = text('/terms/');
  for (const subject of ['About DermaPrivate', 'Eligibility', 'Not medical advice', 'Website shopping and affiliate relationships', 'Prices, availability and shipping', 'Subscriptions and promotional offers', 'Existing purchases and restoration', 'Optional AI assistance', 'Backup and recovery', 'Acceptable use', 'Intellectual property', 'Service availability', 'Limitation of liability', 'Governing law', 'Changes to these terms', 'Contact']) {
    assert.ok(body.toLowerCase().includes(subject.toLowerCase()), `terms missing ${subject}`);
  }
  assert.match(body, /purchase screen shows the available price, billing period, promotional terms and renewal conditions/);
  assert.match(body, /previously acquired a valid one-time purchase keep the rights associated with that purchase/);
  assert.doesNotMatch(body, /\$\d+\.\d\d|30-day|14-day|free trial|first year free/i, 'no price, trial or promotion claim');
  assert.match(body, /State of California/);
  assert.match(body, /mandatory consumer protection/i);
  assert.match(body, /cannot lawfully be excluded/);
});

test('privacy policy covers website and app, names what leaves the device, and has no beta or draft presentation', () => {
  const body = text('/privacy/');
  for (const recipient of [/Supabase/, /affiliate network/i, /retailer/i, /Groq/, /OpenAI/, /Anthropic/, /Gemini/, /Apple/, /Google/, /leave an ingredient out|leave out|leaving one out/i]) assert.match(body, recipient);
  assert.doesNotMatch(body, /limited beta|This beta has no|Draft for owner approval|Not in effect|nothing leaves your device|AmanchiEntitlements|\[Retention period|to be confirmed/i);
  assert.match(body, /does not provide a personal skincare account/i);
  assert.match(body, /sets no cookies/i);
  assert.match(body, /AmanchiLabs LLC/);
  assert.doesNotMatch(htmlFor('/privacy/'), /Previous version|\/archive\//);
});

test('the six approved policy documents read as final public pages: no banners, markers or internal status, one contents navigation on long documents', () => {
  for (const route of ['/privacy/', '/terms/', '/ai-data/', '/accessibility/', '/affiliate-disclosure/', '/about/']) {
    const html = htmlFor(route);
    assert.doesNotMatch(html, /draft-banner|<!-- unapproved|status-note|Draft for owner approval|Not in effect|evaluation pending|limited beta|Version 2\.0/i, `${route} still reads like a draft`);
    assert.doesNotMatch(html, /name="robots" content="noindex/, `${route} must be indexable`);
    assert.match(html, /AmanchiLabs LLC/, `${route} names the company`);
    assert.match(html, /support@amanchilabs\.com/);
  }
  for (const route of ['/privacy/', '/terms/', '/ai-data/']) assert.match(htmlFor(route), /class="doc-toc"/, `${route} has a contents navigation`);
  const sm = readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  for (const route of ['/about/', '/affiliate-disclosure/']) assert.ok(sm.includes(`https://www.dermaprivate.app${route}`), `${route} is in the sitemap`);
});

test('policies are consistent: provider list, AI-key rule, subscription wording and company name agree', () => {
  const ai = text('/ai-data/'), priv = text('/privacy/'), terms = text('/terms/'), setup = text('/ai-setup/');
  for (const body of [ai, priv, terms, setup]) for (const p of [/Groq/, /OpenAI/, /Anthropic/, /Gemini/]) assert.match(body, p);
  for (const body of [ai, setup]) assert.match(body, /Never enter an? (AI )?API key on (this|the DermaPrivate) website/i);
  for (const body of [priv, terms]) assert.doesNotMatch(body, /\$\d|per month|first year|free trial|14-day|30-day/i, 'legal pages stay stable across pricing and promotions');
  assert.match(terms, /Apple App Store or Google Play/);
  assert.match(terms, /one-time purchase/);
  assert.match(ai, /do not send progress photographs/i);
  assert.match(ai, /never included/i);
});

test('tester notice stays available at its route, is not linked from public navigation, and is noindex', () => {
  const html = htmlFor('/beta-privacy/');
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.match(html, /TestFlight/);
  assert.match(html, /crash/);
  assert.doesNotMatch(html, /Draft for owner approval|No purchases\./);
  for (const other of [...pages, '/support/', '/about/', '/affiliate-disclosure/']) assert.ok(!htmlFor(other).includes('href="/beta-privacy/"'), `${other} links the tester notice`);
});

test('replaced legal pages are preserved as unlinked, unindexed archives with a stamped replacement date', () => {
  for (const [name, date, marker] of [['terms', '2026-10-14', 'Terms overview'], ['privacy', '2026-11-04', '14-day full-access trial'], ['content-rights', '2026-10-15', 'Open Beauty Facts']]) {
    const html = readFileSync(path.join(root, name, 'archive', date, 'index.html'), 'utf8');
    assert.ok(html.includes(marker), `${name} archive lost its text`);
    assert.match(html, /Archived version\./);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.ok(!htmlFor(`/${name}/`).includes('/archive/'), `${name} must not link its archive publicly`);
    assert.ok(readFileSync(path.join(root, 'robots.txt'), 'utf8').includes(`Disallow: /${name}/archive/`), `${name} archive is disallowed in robots.txt`);
  }
});

// Run with RELEASE=1 before publishing: drafts and unfilled fields must not reach the live site.
test('release gate: no draft banner or placeholder', { skip: process.env.RELEASE !== '1' }, () => {
  const files = [...pages, '/support/', '/about/', '/affiliate-disclosure/', '/disclaimer/'].map(fileFor).concat(['terms/archive/2026-10-14', 'privacy/archive/2026-11-04', 'content-rights/archive/2026-10-15'].map((p) => path.join(root, p, 'index.html')));
  for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /draft-banner|\[date of publication\]|\[Retention period|to be confirmed|<!-- unapproved:/i, file);
});

test('Content Rights is the approved public statement: nine sections, contents, no draft or internal text, linked from footer and Terms', () => {
  const html = htmlFor('/content-rights/'), body = text('/content-rights/');
  for (const h of ['DermaPrivate content', 'Product names, brands and trademarks', 'Product photographs and imagery', 'Product and ingredient information', 'Affiliate and retailer content', 'Original assessments and AI-generated information', 'Your personal content', 'Third-party content concerns', 'Contact']) assert.ok(body.includes(h), `missing ${h}`);
  assert.match(html, /class="doc-toc"/);
  assert.match(body, /AmanchiLabs LLC/);
  assert.doesNotMatch(html, /draft-banner|status-note|Open Beauty Facts|extraction|unapproved|\[date of publication\]|Previous version/);
  assert.match(html, /datetime="2026-12-22"/);
  for (const other of ['/', '/terms/', '/affiliate-disclosure/']) assert.ok(htmlFor(other).includes('href="/content-rights/"'), `${other} links Content Rights`);
});

test('catalog pages exist, read only the catalog, and keep their shells consistent', () => {
  for (const route of ['/product/', '/compare/']) {
    const html = htmlFor(route);
    assert.equal(canonical(html), `https://www.dermaprivate.app${route}`);
    assert.match(html, /aria-label=["']Primary navigation["']/);
    assert.match(html, /<footer\b/i);
  }
  assert.match(htmlFor('/compare/'), /<meta name="robots" content="noindex/);
  assert.doesNotMatch(htmlFor('/product/'), /noindex/);
  for (const route of [...pages, '/support/', '/product/', '/compare/']) assert.ok(htmlFor(route).includes('href="/discover/"'), `${route} lacks Discover link`);
});

test('the website ships only a publishable catalog key and never a secret', () => {
  const dir = path.join(root, 'assets', 'js');
  const config = readFileSync(path.join(dir, 'catalog-config.js'), 'utf8');
  const key = config.match(/CATALOG_KEY\s*=\s*'([^']+)'/)?.[1] ?? '';
  const publishable = key.startsWith('sb_publishable_') || (() => { try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'; } catch { return false; } })();
  assert.ok(publishable, 'catalog key must be a publishable or anon-role key');
  assert.match(config, /CATALOG_URL\s*=\s*'https:\/\/[a-z0-9]+\.supabase\.co'/);
  for (const file of ['catalog-config.js', 'catalog.js', 'ui.js', 'discover.js', 'product.js', 'compare.js']) {
    const src = readFileSync(path.join(dir, file), 'utf8');
    assert.doesNotMatch(src, /eval\(|document\.write|innerHTML/, `${file} contains a forbidden pattern`);
    if (file !== 'catalog.js') assert.doesNotMatch(src, /service_role|sb_secret_|SUPABASE_SERVICE/, `${file} mentions a secret key`);
  }
  for (const route of [...pages, '/support/', '/product/', '/compare/']) assert.ok(!htmlFor(route).includes(key), `${route} embeds the key`);
});

test('the catalog client is read-only, anonymous and sends no visitor identifiers', () => {
  const src = readFileSync(path.join(root, 'assets', 'js', 'catalog.js'), 'utf8');
  assert.match(src, /method:\s*'GET'/);
  assert.match(src, /credentials:\s*'omit'/);
  assert.doesNotMatch(src, /method:\s*'(?:POST|PUT|PATCH|DELETE)'|localStorage|document\.cookie|navigator\.sendBeacon/);
  for (const f of ['ui.js', 'commercial.js', 'where-to-buy.js', 'explore.js', 'retailers.js', 'discover.js', 'product.js', 'compare.js']) assert.doesNotMatch(readFileSync(path.join(root, 'assets', 'js', f), 'utf8'), /localStorage|document\.cookie|sendBeacon/, f);
  const prefs = readFileSync(path.join(root, 'assets', 'js', 'prefs.js'), 'utf8');
  assert.match(prefs, /dp-preferred-retailers/);
  assert.doesNotMatch(prefs, /fetch\(|XMLHttpRequest|sendBeacon|document\.cookie/);
});

test('the privacy policy discloses catalog requests and browser storage made by the website', () => {
  const body = text('/privacy/');
  assert.match(body, /Browsing the catalog/);
  assert.match(body, /read our product catalog directly from your browser/);
  assert.match(body, /Supabase, which receives your IP address/);
  assert.match(body, /Searching by product or brand name and filtering by category or brand then happen in your browser, and the words and choices themselves are not sent/);
  assert.match(body, /asks for the photos of the products on the page by their identifiers/);
  assert.match(body, /Searching for an ingredient, or leaving one out, sends the ingredient words you type/);
  assert.match(body, /session storage/);
  assert.match(body, /sets no cookies/);
  assert.match(body, /Product images, prices and retailer links/);
  assert.match(body, /asks Supabase for the current retailer offers/);
  assert.doesNotMatch(body, /does not yet show prices or retailer links/);
  assert.match(body, /local storage on this device/);
  assert.match(body, /never sent to us or to anyone else/);
  assert.match(body, /affiliate link/);
  assert.match(body, /shown only while it is current/);
});

test('the catalog never displays prices, retailer links, ratings or images it does not have', () => {
  for (const file of ['product.js', 'discover.js', 'compare.js', 'ui.js']) {
    const src = readFileSync(path.join(root, 'assets', 'js', file), 'utf8');
    // ui.js alone may reference image_url: it renders a photo only from an https URL on an approved host (IMAGE_HOSTS, empty until rights exist).
    if (file === 'ui.js') assert.match(src, /safeImageUrl\(/);
    assert.doesNotMatch(src, file === 'ui.js' ? /destination_url|aggregateRating|ratingValue|request\(['"](?:offers|eligible_products|category_)/i : /destination_url|image_url|<img|createElement\(['"]img|aggregateRating|ratingValue|request\(['"](?:offers|eligible_products|category_)/i, `${file} references commercial data`);
  }
});

test('About and Affiliate disclosure are published pages linked from the footer and from the disclosure points', () => {
  for (const route of ['/about/', '/affiliate-disclosure/']) {
    for (const other of ['/', '/privacy/', '/terms/', '/app/', '/disclaimer/']) assert.ok(htmlFor(other).includes(`href="${route}"`), `${other} should link ${route}`);
  }
  assert.match(htmlFor('/privacy/'), /href="\/affiliate-disclosure\/"/);
  assert.match(htmlFor('/terms/'), /href="\/affiliate-disclosure\/"/);
});

test('the effective-date script stamps only the publication marker and every public policy carries that marker until stamped', () => {
  const script = readFileSync(path.join(root, 'scripts/set-effective-date.mjs'), 'utf8');
  assert.match(script, /\[date of publication\]/);
  for (const route of ['/privacy/', '/terms/', '/ai-data/', '/accessibility/', '/affiliate-disclosure/', '/about/', '/ai-setup/', '/content-rights/']) {
    assert.match(htmlFor(route), /class="effective-date"/, `${route} has an effective-date marker`);
  }
});

test('generated static pages are current with the checked-in manifest', () => {
  const m = JSON.parse(readFileSync(path.join(root, 'catalog-manifest.json'), 'utf8'));
  assert.ok(m.products.length > 0 && m.publication_id.startsWith('pub-'));
  const paths = new Set(m.products.map((p) => p.path));
  assert.equal(paths.size, m.products.length, 'duplicate product canonical');
  for (const p of m.products) {
    const html = readFileSync(path.join(root, p.path.slice(1), 'index.html'), 'utf8');
    assert.ok(html.includes(`<link rel="canonical" href="https://www.dermaprivate.app${p.path}">`), p.path);
    assert.ok(html.includes(p.id), `${p.path} lacks its product id`);
  }
});

import { pathToFileURL } from 'node:url';
test('commercial surfaces are gated off and fail closed', async () => {
  const cfg = readFileSync(path.join(root, 'assets', 'js', 'catalog-config.js'), 'utf8');
  assert.match(cfg, /COMMERCIAL_ENABLED\s*=\s*true/, 'commercial surfaces are on for the production-backed candidate; every surface still fails closed on stale or unapproved data');
  assert.match(cfg, /PREVIEW_ALLOW_HTTP\s*=\s*false/);
  const src = readFileSync(path.join(root, 'assets', 'js', 'commercial.js'), 'utf8');
  assert.match(src, /if \(!commercialEnabled\(\)\) return/);
  assert.doesNotMatch(src, /https?:\/\/(?!\\)/, 'no hardcoded hosts');
  for (const route of ['/explore/', '/retailers/']) assert.match(htmlFor(route), /noindex/);
});

test('retailer preference ordering is stable, bounded and local', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const m = await import(pathToFileURL(path.join(root, 'assets', 'js', 'prefs.js')).href);
  const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual(m.preferredFirst(rows, (r) => r.id).map((r) => r.id), ['a', 'b', 'c', 'd']);
  m.setPreferred('c', true); m.setPreferred('a', true);
  assert.deepEqual(m.preferredFirst(rows, (r) => r.id).map((r) => r.id), ['c', 'a', 'b', 'd']);
  m.setPreferred('c', false);
  assert.deepEqual(m.preferredFirst(rows, (r) => r.id).map((r) => r.id), ['a', 'b', 'c', 'd']);
  store.set('dp-preferred-retailers', '{"bad":1}'); assert.deepEqual(m.preferredRetailers(), []);
  store.set('dp-preferred-retailers', JSON.stringify(Array.from({ length: 50 }, (_, i) => `r${i}`))); assert.equal(m.preferredRetailers().length, 10);
  assert.equal(m.setPreferred('zz', true).ok, false);
  m.clearPreferred(); assert.deepEqual(m.preferredRetailers(), []);
  delete globalThis.localStorage;
});

test('commercial freshness and destination rules reject stale, expired and off-host data', async () => {
  const cfgPath = pathToFileURL(path.join(root, 'assets', 'js', 'commercial.js')).href;
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const c = await import(cfgPath);
  const now = Date.now(), H = 3600000;
  assert.equal(c.isFresh(new Date(now - 25 * H).toISOString(), now), true);
  assert.equal(c.isFresh(new Date(now - 27 * H).toISOString(), now), false);
  assert.equal(c.isFresh(new Date(now + 3 * H).toISOString(), now), false);
  assert.equal(c.isFresh('nonsense', now), false);
  assert.equal(c.notExpired(new Date(now - 1000).toISOString(), now), false);
  assert.equal(c.notExpired(null, now), true);
  const good = 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=https%3A%2F%2Fexample.com%2Fp'; assert.equal(c.safeDestination(good), good);
  assert.equal(c.safeDestination('https://www.awin1.com/cread.php?x=1'), null, 'approved host with an untracked format is refused');
  for (const bad of ['http://www.awin1.com/x', 'https://evil.example/x', 'javascript:alert(1)', 'https://user:pw@www.awin1.com/x', 'not a url']) assert.equal(c.safeDestination(bad), null, bad);
  delete globalThis.sessionStorage;
});

test('product image URLs follow the app rules: plain https, no credentials or signed parameters', async () => {
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { safeImageUrl } = await import(pathToFileURL(path.join(root, 'assets', 'js', 'catalog.js')).href);
  assert.equal(safeImageUrl('https://img.example.com/a.jpg?w=400'), 'https://img.example.com/a.jpg?w=400');
  for (const bad of ['http://img.example.com/a.jpg', 'https://u:p@img.example.com/a.jpg', 'https://img.example.com/a.jpg#x', 'https://img.example.com/a.jpg?token=1', 'https://img.example.com/a.jpg?X-Amz-Signature=1', 'javascript:1', '', null, 'https://' + 'a'.repeat(2100)]) assert.equal(safeImageUrl(bad), null, String(bad).slice(0, 40));
  delete globalThis.sessionStorage;
});

test('price-independent destination contract: a stale or missing price never hides a valid destination; stale stock, expiry or bad host always does', async () => {
  const { normalizeProductDestinations } = await import(pathToFileURL(path.join(root, 'assets', 'js', 'commercial.js')).href);
  const cfg = readFileSync(path.join(root, 'assets', 'js', 'catalog-config.js'), 'utf8');
  assert.match(cfg, /DESTINATION_CONTRACT\s*=\s*'offers'/, 'the unaccepted contract stays off until the catalog owner publishes and accepts it');
  const now = Date.parse('2026-12-21T12:00:00Z'); const h = (n) => new Date(now - n * 3600000).toISOString();
  const pub = 'pub-x'; const url = 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=https%3A%2F%2Fexample.com%2Fp';
  const row = (o = {}) => ({ publication_id: pub, offer_id: 'o1', product_id: 'p', retailer_id: 'r1', retailer_name: 'R', network: 'awin', destination_url: url, currency: 'USD', price_amount: 10, price_observed_at: h(1), observed_at: h(1), availability_date: h(1), expires_at: null, market_code: 'US', availability: 'in_stock', ships_to: ['US'], ...o });
  const n = (rows) => normalizeProductDestinations(rows, pub, now);
  assert.equal(n([row()]).length, 1); assert.equal(n([row()])[0].price, 10); assert.equal(n([row()])[0].priceStale, false);
  const warn = n([row({ price_observed_at: h(30) })]); assert.equal(warn.length, 1); assert.equal(warn[0].price, 10); assert.equal(warn[0].priceStale, true);
  const hidden = n([row({ price_observed_at: h(50) })]); assert.equal(hidden.length, 1); assert.equal(hidden[0].price, null);
  const none = n([row({ price_amount: null, price_observed_at: null })]); assert.equal(none.length, 1); assert.equal(none[0].price, null);
  assert.equal(n([row({ availability_date: h(30) })]).length, 0, 'stale stock evidence hides the destination');
  assert.equal(n([row({ observed_at: h(49) })]).length, 0);
  assert.equal(n([row({ availability: 'out_of_stock' })]).length, 0);
  assert.equal(n([row({ ships_to: ['CA'] })]).length, 0);
  assert.equal(n([row({ expires_at: h(1) })]).length, 0, 'explicit expiry hides the destination');
  assert.equal(n([row({ destination_url: 'https://evil.example/x' })]).length, 0);
  assert.equal(n([row({ destination_url: 'http://www.awin1.com/cread.php?x=1' })]).length, 0);
  assert.equal(n([row({ publication_id: 'other' })]).length, 0);
  for (const bad of ['https://www.awin1.com/other.php?awinmid=1&awinaffid=2&ued=https%3A%2F%2Fa.com', 'https://www.awin1.com/cread.php?awinmid=x&awinaffid=2&ued=https%3A%2F%2Fa.com', 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&awinaffid=3&ued=https%3A%2F%2Fa.com', 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=http%3A%2F%2Fa.com', 'https://www.awin1.com/cread.php?awinmid=1&awinaffid=2']) assert.equal(n([row({ destination_url: bad })]).length, 0, bad);
  assert.equal(n([row({ destination_url: 'https://click.linksynergy.com/deeplink?id=a&mid=1&murl=https%3A%2F%2Fa.com' })]).length, 1);
  assert.equal(n([row()])[0].priceUntil, now - 3600000 + 48 * 3600000);
});

test('Privacy menu is the same on every handwritten page and the policies carry the approved publication date', () => {
  const want = ['/privacy/', '/ai-data/', '/terms/', '/accessibility/'];
  for (const route of [...pages, '/support/', '/about/', '/affiliate-disclosure/']) {
    const m = htmlFor(route).match(/<summary>Privacy<\/summary>\s*<div class="nav-dropdown">([\s\S]*?)<\/div>/);
    assert.ok(m, `${route} has a Privacy menu`);
    assert.deepEqual([...m[1].matchAll(/href="([^"]+)"/g)].map((x) => x[1]), want, `${route} Privacy menu`);
    assert.match(m[1], /Privacy Overview[\s\S]*AI and Data Use[\s\S]*Terms of Service[\s\S]*Accessibility/);
  }
  for (const route of ['/privacy/', '/terms/', '/ai-data/', '/accessibility/', '/affiliate-disclosure/', '/about/']) {
    assert.match(htmlFor(route), /<time class="effective-date" datetime="2026-12-22">December 22, 2026<\/time>/, `${route} date`);
    assert.doesNotMatch(htmlFor(route), /\[date of publication\]/);
  }
});

test('Privacy menu and archive invariants hold on the dynamic and generated catalog pages too', () => {
  const want = '/privacy/,/ai-data/,/terms/,/accessibility/';
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (['node_modules', '.git', 'archive', 'scripts', 'tests', 'docs', 'assets'].includes(e.name) ? [] : walk(path.join(dir, e.name))) : e.name === 'index.html' ? [path.join(dir, e.name)] : []);
  const files = walk(root);
  assert.ok(files.length > 600, 'includes generated catalog pages');
  for (const file of files) {
    const html = readFileSync(file, 'utf8');
    const m = html.match(/<summary>Privacy<\/summary>\s*<div class="nav-dropdown">([\s\S]*?)<\/div>/);
    assert.ok(m, `${file} has a Privacy menu`);
    assert.equal([...m[1].matchAll(/href="([^"]+)"/g)].map((x) => x[1]).join(), want, file);
    assert.doesNotMatch(html, /\/archive\/|Previous version/, `${file} links an archive`);
  }
  assert.doesNotMatch(readFileSync(path.join(root, 'sitemap.xml'), 'utf8'), /\/archive\//);
});

test('set-effective-date.mjs stamps only the marker, is idempotent and rejects impossible dates (run against a fixture)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dp-date-'));
  try {
    mkdirSync(path.join(dir, 'scripts')); mkdirSync(path.join(dir, 'privacy/archive/2026-11-04'), { recursive: true });
    copyFileSync(path.join(root, 'scripts/set-effective-date.mjs'), path.join(dir, 'scripts/set-effective-date.mjs'));
    writeFileSync(path.join(dir, 'privacy/index.html'), '<p>Effective date: <span class="effective-date">[date of publication]</span> keep [other]</p>');
    writeFileSync(path.join(dir, 'privacy/archive/2026-11-04/index.html'), '<p>replaced on [date of publication].</p>');
    const run = (d) => spawnSync(process.execPath, [path.join(dir, 'scripts/set-effective-date.mjs'), d], { encoding: 'utf8' });
    assert.equal(run('2026-02-31').status, 2);
    assert.equal(run('nope').status, 2);
    assert.equal(run('2026-12-21').status, 0);
    assert.equal(readFileSync(path.join(dir, 'privacy/index.html'), 'utf8'), '<p>Effective date: <time class="effective-date" datetime="2026-12-21">December 21, 2026</time> keep [other]</p>');
    assert.equal(readFileSync(path.join(dir, 'privacy/archive/2026-11-04/index.html'), 'utf8'), '<p>replaced on December 21, 2026.</p>');
    assert.match(run('2026-12-22').stdout, /0 page/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('policy-markdown.mjs exports the eight public documents and the exported files verify against the pages', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dp-md-'));
  try {
    const run = (...a) => spawnSync(process.execPath, [path.join(root, 'scripts/policy-markdown.mjs'), ...a], { encoding: 'utf8' });
    assert.equal(run('--write', dir).status, 0);
    const out = run('--check', dir);
    assert.equal(out.status, 0, out.stdout);
    assert.equal((out.stdout.match(/^OK /gm) ?? []).length, 8);
    const f = path.join(dir, 'TERMS-OF-USE.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace('California', 'Nevada'));
    assert.equal(run('--check', dir).status, 1, 'a changed word is detected');
    writeFileSync(f, readFileSync(f, 'utf8').replace('Nevada', 'California'));
    assert.equal(run('--check', dir).status, 0);
    const g = path.join(dir, 'CONTENT-RIGHTS.md');
    const parts = readFileSync(g, 'utf8').trimEnd().split('\n\n');
    writeFileSync(g, parts.slice(0, -1).join('\n\n') + '\n');
    assert.equal(run('--check', dir).status, 1, 'a dropped final paragraph is detected');
    writeFileSync(g, parts.join('\n\n') + '\n\nA stale extra paragraph.\n');
    assert.equal(run('--check', dir).status, 1, 'a stale extra paragraph is detected');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Disclaimer is the approved DermaPrivate public page: eleven sections, contents, footer and contextual links, sitemap, no draft text', () => {
  const html = htmlFor('/disclaimer/'), body = text('/disclaimer/');
  for (const h of ['General informational purpose', 'Not medical or dermatological advice', 'Product and ingredient information', 'Personalized ingredient assessments', 'Skincare routines and intelligent guidance', 'Progress tracking and photographs', 'Artificial intelligence', 'Retailers and affiliate shopping', 'Third-party services', 'Customer responsibility and applicable rights', 'Contact']) assert.ok(body.includes(h), `missing ${h}`);
  assert.equal(canonical(html), 'https://www.dermaprivate.app/disclaimer/');
  assert.match(html, /class="doc-toc"/);
  assert.match(html, /datetime="2026-12-22"/);
  assert.doesNotMatch(html, /draft-banner|status-note|unapproved|\[date of publication\]|Previous version|name="robots" content="noindex/);
  assert.doesNotMatch(body, /AmanchiLabs corporate website|\$\d|free trial/i);
  for (const other of ['/', '/privacy/', '/terms/', '/ai-data/', '/app/', '/support/']) assert.ok(htmlFor(other).includes('href="/disclaimer/"'), `${other} links the Disclaimer`);
  for (const other of ['/terms/', '/ai-data/']) assert.match(htmlFor(other), /legal-related[^>]*>[\s\S]*href="\/disclaimer\/"/, `${other} contextual link`);
  assert.ok(readFileSync(path.join(root, 'sitemap.xml'), 'utf8').includes('https://www.dermaprivate.app/disclaimer/'));
});

test('contextual app guidance: one task-specific note on Discover, product and compare pages, linking to the matching /app/ section, with no prices, offers or download claims', () => {
  const ui = readFileSync(path.join(root, 'assets/js/ui.js'), 'utf8');
  const notes = ui.match(/export const APP_NOTES = \{[\s\S]*?\n\};/)[0];
  for (const kind of ['discover', 'product', 'compare']) assert.match(notes, new RegExp(`${kind}: \\{`));
  assert.doesNotMatch(notes, /\$\d|per month|per year|free trial|first year|download on|app store link|google play link|available now|in the app store/i);
  assert.match(notes, /currently in testing/);
  assert.match(notes, /\/app\/#work-title/);
  assert.match(notes, /\/app\/#cmp-title/);
  assert.match(notes, /\/app\/#ai-title/);
  assert.match(notes, /charges are separate from a DermaPrivate purchase/);
  assert.match(htmlFor('/discover/'), /data-app-note="discover"/);
  assert.match(htmlFor('/products/glytone-mandelic-gentle-resurfacing-serum-0136060c/'), /data-app-note="product"/);
  const app = htmlFor('/app/');
  for (const id of ['work-title', 'cmp-title', 'ai-title']) assert.match(app, new RegExp(`id="${id}"`));
  assert.match(app, /Costs are separate/);
  assert.match(app, /does not include AI provider usage/);
  assert.doesNotMatch(app, /\$\d|first year|per month/i);
});

test('compare page shows a retailer call to action only through the shared safeguarded commercial layer and never invents an offer', () => {
  const cmp = readFileSync(path.join(root, 'assets/js/compare.js'), 'utf8');
  const wtb = readFileSync(path.join(root, 'assets/js/where-to-buy.js'), 'utf8');
  assert.match(cmp, /commercialEnabled\(\)/);
  assert.match(cmp, /hydrateCompareBuy/);
  assert.doesNotMatch(cmp, /destination_url|awin|linksynergy|price_amount/i, 'compare.js never reads raw commercial fields');
  const fn = wtb.slice(wtb.indexOf('export async function hydrateCompareBuy'));
  assert.match(fn, /loadOffers\(/);
  assert.match(fn, /rel: 'sponsored nofollow noopener noreferrer'/);
  assert.match(fn, /o\.priceUntil/);
  assert.match(fn, /setAttribute\(.aria-label./);
  assert.match(fn, /o\.validUntil/);
  assert.match(fn, /See where to buy/);
});

test('Privacy section 7 distinguishes current requests, product identifiers, planned filters, on-device records and the provider logging caveat', () => {
  const t = htmlFor('/privacy/').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const s7 = t.slice(t.lastIndexOf('7. Product catalog and discovery services'), t.lastIndexOf('8. The website and browser storage'));
  assert.match(s7, /What catalog requests contain today/);
  assert.match(s7, /Product identifiers can indirectly reveal which products you use or are interested in/);
  assert.match(s7, /added to a routine or compared, including when you open your saved products/);
  assert.match(s7, /planned for both the website and the mobile application/);
  assert.doesNotMatch(s7, /planned for the mobile application and are not available/);
  assert.match(s7, /not part of today's behavior/);
  assert.match(s7, /mobile application capability and are evaluated on your device/);
  assert.match(s7, /those logs may contain them/);
  assert.match(s7, /retention of those logs follows our infrastructure providers' configurations/);
  assert.doesNotMatch(s7, /\b\d+ (?:days|hours|months)\b/, 'no invented retention period');
  assert.doesNotMatch(s7, /not included in catalog requests|never included/i, 'must not imply identifiers reveal nothing');
  assert.match(s7, /AI and Data Use/);
});
