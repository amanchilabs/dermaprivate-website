// Read-only client for the published DermaPrivate catalog (Supabase PostgREST, schema catalog_public).
// Anonymous, publishable-key access only. No account, no profile, nothing the visitor types is stored remotely.
import { CATALOG_URL, CATALOG_KEY, CATALOG_MARKET, PREVIEW_ALLOW_HTTP } from './catalog-config.js';

export class CatalogError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

/** Allowlist, not blocklist: only a publishable key or an anon-role JWT may ever ship in this site. */
export function isPublishableKey(key) {
  if (typeof key !== 'string' || key.length < 20) return false;
  if (key.startsWith('sb_publishable_')) return true;
  if (key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.role === 'anon';
  } catch { return false; }
}

if (!isPublishableKey(CATALOG_KEY)) throw new Error('Only a publishable (anon) catalog key may be used on this website.');
const BASE = CATALOG_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');

export async function request(table, query, { count = false, signal } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/rest/v1/${table}?${query}`, {
      method: 'GET', signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin',
      headers: { apikey: CATALOG_KEY, 'accept-profile': 'catalog_public', accept: 'application/json', ...(count ? { prefer: 'count=exact' } : {}) },
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    throw new CatalogError('network', 'The catalog could not be reached.');
  }
  if (!res.ok) throw new CatalogError(res.status === 429 ? 'busy' : 'service', `The catalog responded with ${res.status}.`);
  let rows;
  try { rows = await res.json(); } catch { throw new CatalogError('service', 'The catalog response was not readable.'); }
  if (!Array.isArray(rows)) throw new CatalogError('service', 'Unexpected catalog response.');
  const range = res.headers.get('content-range');
  const total = range && /\/(\d+)$/.test(range) ? Number(range.split('/')[1]) : null;
  return { rows, total };
}

const enc = encodeURIComponent;
const market = `market_code=eq.${CATALOG_MARKET}`;
/** PostgREST filter values: allow only uuid characters in in.() lists. */
const uuidList = (ids) => ids.filter((v) => /^[0-9a-f-]{36}$/i.test(v)).join(',');
export const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v || '');
/** A search term may not carry PostgREST operators or wildcards. */
export const cleanTerm = (s) => String(s || '').replace(/[%*,()\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export const categoryLabel = (slug) => { const t = String(slug || '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };

/** IDs of products that have generated static pages for exactly this publication (else the runtime page is linked). */
export async function loadStaticIds(publicationId, signal) {
  try {
    const res = await fetch('/catalog-manifest.json', { signal, credentials: 'omit' });
    if (!res.ok) return null;
    const m = await res.json();
    return m.publication_id === publicationId && Array.isArray(m.products) ? new Set(m.products.map((x) => x.id)) : null;
  } catch (e) { if (e && e.name === 'AbortError') throw e; return null; }
}

export async function getPublication(signal) {
  const { rows } = await request('publication', 'select=publication_id,content_version,schema_version,published_at&limit=1', { signal });
  if (!rows[0]) throw new CatalogError('empty', 'No catalog publication is available.');
  return rows[0];
}

/**
 * Bounded refresh for a tab that stays open: after the tab has been hidden for `idleMs` (default 30 min) and becomes visible
 * again, ONE lightweight publication check is made. If the publication changed since this page loaded, the page reloads
 * (filters live in the URL). No timers, no polling, at most one request per resume, and at most one reload per 10 minutes.
 */
export function watchPublication(loadedId, { idleMs = 30 * 60 * 1000, now = () => Date.now() } = {}) {
  if (!loadedId || typeof document === 'undefined') return;
  let hiddenAt = null; let busy = false;
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') { hiddenAt = now(); return; }
    if (hiddenAt == null || now() - hiddenAt < idleMs || busy) return;
    hiddenAt = null; busy = true;
    try {
      const live = await getPublication();
      if (live.publication_id === loadedId) return;
      let last = 0; try { last = Number(sessionStorage.getItem('dp-resume-reload')) || 0; } catch { /* storage unavailable */ }
      if (now() - last < 10 * 60 * 1000) return;
      try { sessionStorage.setItem('dp-resume-reload', String(now())); } catch { /* storage unavailable */ }
      location.reload();
    } catch { /* a failed check changes nothing; the next resume tries again */ }
    finally { busy = false; }
  });
}

const INDEX_FIELDS = 'product_id,brand_id,brand_name,name,category,formulation_id,publication_id';
const CACHE_PREFIX = 'dp-catalog-index:';

/**
 * Product index for the whole browsable catalog, cached per publication in sessionStorage (cleared when the tab closes).
 * If the publication cannot be checked but a cached copy exists, it is returned with stale: true.
 */
export async function loadIndex(signal) {
  let publication = null;
  try { publication = await getPublication(signal); }
  catch (e) {
    if (e && e.name === 'AbortError') throw e;
    const cached = readAnyCache();
    if (cached) return { ...cached, stale: true };
    throw e;
  }
  let key = CACHE_PREFIX + publication.publication_id;
  try {
    const hit = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (hit && Array.isArray(hit.products)) return { publication, products: hit.products, stale: false };
  } catch { /* storage unavailable or damaged: fetch */ }
  // Every row must belong to the publication this index is cached under; if the catalog rotated while the pages were read, start over once.
  let products = null;
  for (let attempt = 0; attempt < 2 && !products; attempt++) {
    const got = [];
    for (let offset = 0; ; offset += 1000) {
      const { rows } = await request('capability_products', `select=${INDEX_FIELDS}&${market}&ingredient_eligible=eq.true&order=brand_name.asc,name.asc,product_id.asc&limit=1000&offset=${offset}`, { signal });
      got.push(...rows);
      if (rows.length < 1000) break;
    }
    if (got.every((r) => r.publication_id === undefined || r.publication_id === publication.publication_id)) products = got.map(({ publication_id, ...rest }) => rest);
    else { publication = await getPublication(signal); key = CACHE_PREFIX + publication.publication_id; }
  }
  if (!products) throw new CatalogError('service', 'The catalog changed while it was being read. Please try again.');
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) { const k = sessionStorage.key(i); if (k && k.startsWith(CACHE_PREFIX)) sessionStorage.removeItem(k); }
    sessionStorage.setItem(key, JSON.stringify({ products }));
  } catch { /* quota: continue without cache */ }
  return { publication, products, stale: false };
}

function readAnyCache() {
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        const hit = JSON.parse(sessionStorage.getItem(k));
        if (hit && Array.isArray(hit.products)) return { publication: { publication_id: k.slice(CACHE_PREFIX.length) }, products: hit.products };
      }
    }
  } catch { /* ignore */ }
  return null;
}

/** Formulation ids whose declared ingredients contain the term. Capped: the result says when it was cut off. */
export async function searchIngredient(term, signal, { maxRows = 2000 } = {}) {
  const t = cleanTerm(term);
  if (t.length < 2) return { formulationIds: new Set(), truncated: false };
  const ids = new Set(); const page = Math.min(1000, maxRows); let fetched = 0; let truncated = false;
  for (let off = 0; ; off += page) {
    const { rows } = await request('ingredients', `select=formulation_id&raw_label=ilike.*${enc(t)}*&order=formulation_id.asc,ordinal.asc&limit=${page}&offset=${off}`, { signal });
    for (const r of rows) ids.add(r.formulation_id);
    fetched += rows.length;
    if (rows.length < page) break;
    if (fetched >= maxRows) { truncated = true; break; }
  }
  return { formulationIds: ids, truncated };
}

export async function getProducts(ids, signal) {
  const list = uuidList(ids);
  if (!list) return [];
  const { rows } = await request('capability_products', `select=${INDEX_FIELDS},market_code&${market}&product_id=in.(${list})`, { signal });
  return rows;
}

/** Verbatim declaration, ordered ingredient labels and sizes for one formulation. */
export async function getDeclaration(formulationId, signal) {
  if (!isUuid(formulationId)) throw new CatalogError('notfound', 'Unknown product.');
  const [decl, ing, variants] = await Promise.all([
    request('declarations', `select=declaration_text,completeness,verification_state,source_name,attribution,license_ref,reviewed_at&formulation_id=eq.${formulationId}&limit=1`, { signal }),
    request('ingredients', `select=ordinal,raw_label&formulation_id=eq.${formulationId}&order=ordinal.asc&limit=500`, { signal }),
    request('variants', `select=size_value,size_unit&formulation_id=eq.${formulationId}&${market}&limit=20`, { signal }),
  ]);
  return { declaration: decl.rows[0] || null, ingredients: ing.rows, sizes: variants.rows.filter((v) => v.size_value && v.size_unit) };
}

// ---- product images (published `product_images` view; same contract and rights rules as the app) ----
const IMG_CACHE = new Map(); // product_id -> { url, alt } | null
let imgBackoffUntil = 0;
const CRED_PARAM = /^(token|access_?token|id_?token|refresh_?token|api_?key|apikey|access_?key|key|secret|client_?secret|passw(or)?d|pwd|auth|authorization|sig|signature|session|session_?id|sid|cookie|jwt|bearer|credentials?)$|^x-amz-(signature|credential|security-token)$|^x-goog-(signature|credential)$|[_-](token|secret|password|signature)$/i;
/** Only a plain https URL without credentials, fragments or credential-like parameters is ever requested. */
export function safeImageUrl(value, allowHttp = false) {
  if (typeof value !== 'string' || !value || value.length > 2048) return null;
  try {
    const u = new URL(value);
    if ((u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) || !u.hostname || u.username || u.password || u.hash) return null;
    for (const k of u.searchParams.keys()) if (CRED_PARAM.test(k)) return null;
    return u.href;
  } catch { return null; }
}
/** One request per chunk of ids. Failure or an unpublished/slow view means "no images" (backs off), never an error shown to the visitor. */
export async function getImages(ids, signal) {
  const need = [...new Set(ids)].filter((id) => isUuid(id) && !IMG_CACHE.has(id));
  const out = new Map();
  if (need.length && Date.now() >= imgBackoffUntil) {
    for (let i = 0; i < need.length; i += 25) {
      const chunk = need.slice(i, i + 25);
      try {
        const { rows } = await request('product_images', `select=product_id,variant_id,position,image_url,image_source,rights_status,verified_at,rights_expires_at&product_id=in.(${chunk.join(',')})&order=product_id.asc,variant_id.asc.nullsfirst,position.asc&limit=200`, { signal });
        const now = Date.now(); const best = new Map();
        for (const r of rows) {
          const url = safeImageUrl(r.image_url, PREVIEW_ALLOW_HTTP);
          const pos = Number(r.position);
          if (!url || !['display_cache_ok', 'display_only'].includes(r.rights_status) || !Number.isInteger(pos) || pos < 0 || pos > 4 || !Number.isFinite(Date.parse(r.verified_at))) continue;
          if (r.rights_expires_at != null && !(Date.parse(r.rights_expires_at) > now)) continue;
          if (r.variant_id) continue; // product-level primary only on the website for now
          if (!best.has(r.product_id) || pos < best.get(r.product_id).pos) best.set(r.product_id, { url, pos, exp: r.rights_expires_at == null ? null : Date.parse(r.rights_expires_at) });
        }
        for (const id of chunk) IMG_CACHE.set(id, best.has(id) ? { url: best.get(id).url, exp: best.get(id).exp } : null);
      } catch (e) { if (e && e.name === 'AbortError') throw e; imgBackoffUntil = Date.now() + 2 * 60_000; break; }
    }
  }
  const t = Date.now();
  for (const id of ids) { const c = IMG_CACHE.get(id); if (c && (c.exp == null || c.exp > t)) out.set(id, c); } // rights expiry is re-checked on every use
  return out;
}
