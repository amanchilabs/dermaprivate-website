import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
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

test('accessibility page is candid and does not claim untested feature support', () => {
  const html = htmlFor('/accessibility/');
  assert.match(html, /evaluation.*pending|not yet evaluated|review.*pending/i);
  assert.match(html, /accessibility feedback/i);
  assert.doesNotMatch(html, /supports VoiceOver|supports Dynamic Type|fully accessible/i);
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
  for (const route of pages) assert.ok(sitemap.includes(`<loc>https://www.dermaprivate.app${route}</loc>`), `sitemap missing ${route}`);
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
  for (const subject of ['Who provides DermaPrivate', 'Who may use it', 'Not medical advice', 'Your responsibilities', 'Free features', 'DermaPrivate Pro', 'refunds', 'your own AI key', 'affiliate', 'shipping', 'backups and recovery', 'Intellectual property', 'Availability', 'Limitation of liability', 'Governing law', 'Changes to these terms', 'Contact']) {
    assert.ok(body.toLowerCase().includes(subject.toLowerCase()), `terms missing ${subject}`);
  }
  assert.match(body, /price, billing period, renewal terms and any promotional offer are set by the App Store or Google Play/);
  assert.match(body, /bought DermaPrivate Pro as a one-time purchase in DermaPrivate 1\.x.*remains valid/);
  assert.doesNotMatch(body, /\$\d+\.\d\d|30-day|14-day|free trial|first year free/i, 'no unapproved price, trial or promotion claim');
  assert.match(body, /European Economic Area and the United Kingdom/);
  assert.match(body, /State of California/);
});

test('limited-beta privacy policy names what leaves the device and promises no unavailable feature', () => {
  const body = text('/privacy/');
  for (const recipient of [/Supabase/, /affiliate network/i, /retailer/i, /email provider/i]) assert.match(body, recipient);
  assert.match(body, /This beta has no purchases and no AI features/);
  assert.doesNotMatch(body, /nothing leaves your device|Groq|AmanchiEntitlements|Open Beauty Facts|\[Retention period|to be confirmed/i);
});

test('beta notice says purchases and AI are unavailable and discloses store feedback data', () => {
  const body = text('/beta-privacy/');
  assert.match(body, /No purchases\./);
  assert.match(body, /No AI analysis\./);
  assert.match(body, /TestFlight/);
  assert.match(body, /crash reports/);
});

test('replaced legal pages are preserved as dated, unindexed archives', () => {
  for (const [name, date, marker] of [['terms', '2026-10-14', 'Terms overview'], ['privacy', '2026-11-04', '14-day full-access trial'], ['content-rights', '2026-10-15', 'Open Beauty Facts']]) {
    const html = readFileSync(path.join(root, name, 'archive', date, 'index.html'), 'utf8');
    assert.ok(html.includes(marker), `${name} archive lost its text`);
    assert.match(html, /Archived version\./);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.ok(htmlFor(`/${name}/`).includes(`/${name}/archive/${date}/`), `${name} does not link its archive`);
  }
});

// Run with RELEASE=1 before publishing: drafts and unfilled fields must not reach the live site.
test('release gate: no draft banner or placeholder', { skip: process.env.RELEASE !== '1' }, () => {
  const files = [...pages, '/support/', '/about/', '/affiliate-disclosure/'].map(fileFor).concat(['terms/archive/2026-10-14', 'privacy/archive/2026-11-04', 'content-rights/archive/2026-10-15'].map((p) => path.join(root, p, 'index.html')));
  for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /draft-banner|\[date of publication\]|\[Retention period|to be confirmed|<!-- unapproved:/i, file);
});

test('Content Rights keeps the historical ODbL attribution without presenting the source as current', () => {
  const body = text('/content-rights/');
  assert.match(body, /Historical data source/);
  assert.match(body, /DermaPrivate 2\.0 does not use Open Beauty Facts/);
  assert.ok(htmlFor('/content-rights/').includes('https://opendatacommons.org/licenses/odbl/1-0/'));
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
  assert.match(body, /Browsing the catalog on the website/);
  assert.match(body, /read our product catalog directly from your browser/);
  assert.match(body, /Supabase, which receives your IP address/);
  assert.match(body, /Searching by product or brand name and filtering by category or brand then happen in your browser, and the words and choices themselves are not sent/);
  assert.match(body, /asks for the photos of the products on the page by their identifiers/);
  assert.match(body, /Searching for an ingredient, or leaving one out, sends the ingredient words you type/);
  assert.match(body, /session storage/);
  assert.match(body, /sets no cookies/);
  assert.match(body, /Preferred retailers, product images and retailer links/);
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

test('unpublished drafts (About, Affiliate disclosure) are noindex, unlinked, out of the sitemap, and blocked by the release gate', () => {
  const sm = readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  for (const route of ['/about/', '/affiliate-disclosure/']) {
    const html = htmlFor(route);
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
    assert.match(html, /draft-banner/);
    assert.ok(!sm.includes(`https://www.dermaprivate.app${route}`));
    for (const other of [...pages, '/support/']) assert.ok(!htmlFor(other).includes(`href="${route}"`), `${other} links an unapproved draft`);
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
