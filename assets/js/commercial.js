// Commercial (retailer) data for the website. Everything here fails closed: unless COMMERCIAL_ENABLED and every row passes
// the same freshness / eligibility rules as the app, nothing is shown. No URL is ever built here; only published
// destination URLs on approved affiliate hosts are used, exactly as published.
import { COMMERCIAL_ENABLED, CATALOG_MARKET, AFFILIATE_HOSTS, PREVIEW_ALLOW_HTTP, DESTINATION_CONTRACT } from './catalog-config.js';
import { request, isUuid } from './catalog.js';

export const commercialEnabled = () => COMMERCIAL_ENABLED === true;
export const FRESH_MS = 26 * 60 * 60 * 1000;
export const DEST_OBSERVED_MS = 48 * 60 * 60 * 1000; // price-independent contract: offer observation window
const priceIndependent = () => DESTINATION_CONTRACT === 'price-independent';
const t = (iso) => Date.parse(iso);
export const isFresh = (iso, now = Date.now()) => Number.isFinite(t(iso)) && now - t(iso) <= FRESH_MS && t(iso) - now <= 5 * 60 * 1000;
export const notExpired = (iso, now = Date.now()) => iso == null || (Number.isFinite(t(iso)) && t(iso) > now);
export function safeDestination(url) {
  try {
    const u = new URL(url);
    const okProto = u.protocol === 'https:' || (PREVIEW_ALLOW_HTTP && u.protocol === 'http:');
    if (!(okProto && AFFILIATE_HOSTS.includes(u.hostname) && !u.username && !u.password)) return null;
    if (!PREVIEW_ALLOW_HTTP && !trackedFormat(u)) return null;
    return u.href;
  } catch { return null; }
}
// Network-generated tracked formats only (as the app accepts them): Awin /cread.php with one numeric awinmid, one numeric awinaffid and one ued that decodes to https;
// Rakuten LinkShare /deeplink or /pclick.php. Anything else on an approved host is refused, never repaired.
function trackedFormat(u) {
  const one = (k) => { const v = u.searchParams.getAll(k); return v.length === 1 ? v[0] : null; };
  if (u.hostname === 'www.awin1.com' || u.hostname === 'awin1.com') {
    if (u.pathname !== '/cread.php') return false;
    const ued = one('ued'); if (!/^\d+$/.test(one('awinmid') || '') || !/^\d+$/.test(one('awinaffid') || '') || !ued) return false;
    try { return new URL(ued).protocol === 'https:'; } catch { return false; }
  }
  if (u.hostname === 'click.linksynergy.com') return u.pathname === '/deeplink' || u.pathname === '/pclick.php';
  return false;
}
export const money = (amount, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount));
export function ago(iso, now = Date.now()) {
  const h = Math.max(0, Math.round((now - t(iso)) / 3600000));
  return h < 1 ? 'less than an hour ago' : h === 1 ? '1 hour ago' : `${h} hours ago`;
}
const safeId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 80 && /^[\w.:-]+$/.test(v);
const COUNT_FIELDS = 'market_code,category,retailer_id,retailer_name,currency,product_count,publication_id,network,link_verified_at,link_expires_at';

/** Retailer category counts: { state: 'off'|'empty'|'stale'|'ok', rows } */
export async function loadRetailerCounts(publicationId, category, signal) {
  if (!commercialEnabled()) return { state: 'off', rows: [] };
  const cat = category ? `&category=eq.${encodeURIComponent(category)}` : '';
  let rows;
  if (priceIndependent()) {
    const r = await request('category_destination_counts', `select=market_code,category,retailer_id,retailer_name,product_count,publication_id,network,category_link_verified_at,category_link_expires_at&market_code=eq.${CATALOG_MARKET}&publication_id=eq.${encodeURIComponent(publicationId)}${cat}&order=retailer_name.asc,retailer_id.asc&limit=500`, { signal });
    rows = r.rows.map((x) => ({ ...x, currency: 'USD', link_verified_at: x.category_link_verified_at, link_expires_at: x.category_link_expires_at }));
  } else {
    rows = (await request('category_publisher_counts', `select=${COUNT_FIELDS}&market_code=eq.${CATALOG_MARKET}${cat}&order=retailer_name.asc,retailer_id.asc&limit=500`, { signal })).rows;
  }
  if (!rows.length) return { state: 'empty', rows: [] };
  const now = Date.now();
  const ok = rows.filter((r) => r.publication_id === publicationId && r.market_code === CATALOG_MARKET && safeId(r.retailer_id) && typeof r.retailer_name === 'string' && r.retailer_name.length > 0 &&
    ['awin', 'rakuten'].includes(r.network) && Number.isSafeInteger(Number(r.product_count)) && Number(r.product_count) >= 1 && isFresh(r.link_verified_at, now) && notExpired(r.link_expires_at, now));
  return ok.length ? { state: 'ok', rows: ok.map((r) => ({ ...r, product_count: Number(r.product_count) })) } : { state: 'stale', rows: [] };
}

/** Verified tracked destination per retailer for one category. Map retailer_id -> { url, verified, expires }. */
export async function loadDestinations(publicationId, category, signal) {
  if (!commercialEnabled()) return new Map();
  const { rows } = await request('category_destinations', `select=market_code,category,retailer_id,publication_id,destination_url,network,link_verified_at,link_expires_at&market_code=eq.${CATALOG_MARKET}&category=eq.${encodeURIComponent(category)}&limit=500`, { signal });
  const now = Date.now(); const out = new Map();
  for (const r of rows) {
    const url = safeDestination(r.destination_url);
    if (url && safeId(r.retailer_id) && r.publication_id === publicationId && isFresh(r.link_verified_at, now) && notExpired(r.link_expires_at, now)) out.set(r.retailer_id, { url, verified: r.link_verified_at, expires: r.link_expires_at });
  }
  return out;
}

const OFFER_FIELDS = 'publication_id,offer_id,product_id,retailer_id,retailer_name,network,destination_url,currency,price_amount,sale_price_amount,sale_valid_from,sale_valid_to,observed_at,expires_at,market_code,availability';
const DEST_FIELDS = 'publication_id,offer_id,product_id,retailer_id,retailer_name,network,destination_url,currency,price_amount,price_observed_at,observed_at,availability_date,expires_at,market_code,availability,ships_to';

/** Pure: turns product_destinations rows into website offers under the price-independent contract.
 *  Destination valid = active publication, market and shipping, in-stock with stock evidence <= 26 h, observation <= 48 h, unexpired, approved host.
 *  Price (never required): current <= 26 h, shown with a stale warning 26-48 h, hidden otherwise. A stale or missing price never hides a valid destination. */
export function normalizeProductDestinations(rows, publicationId, now = Date.now()) {
  const offers = []; const seen = new Set();
  for (const r of rows) {
    const url = safeDestination(r.destination_url);
    if (!url || r.publication_id !== publicationId || r.market_code !== CATALOG_MARKET || !safeId(r.retailer_id) || !r.retailer_name || seen.has(r.retailer_id)) continue;
    if (r.availability !== 'in_stock' || !Array.isArray(r.ships_to) || !r.ships_to.includes(CATALOG_MARKET)) continue;
    if (!isFresh(r.availability_date, now) || !notExpired(r.expires_at, now)) continue;
    if (!(Number.isFinite(t(r.observed_at)) && now - t(r.observed_at) <= DEST_OBSERVED_MS && t(r.observed_at) - now <= 5 * 60 * 1000)) continue;
    const price = Number(r.price_amount); const pAge = now - t(r.price_observed_at);
    const priceOk = r.currency === 'USD' && Number.isFinite(price) && price > 0 && Number.isFinite(pAge) && pAge >= -5 * 60 * 1000 && pAge <= DEST_OBSERVED_MS;
    const validUntil = Math.min(t(r.availability_date) + FRESH_MS, t(r.observed_at) + DEST_OBSERVED_MS, r.expires_at == null ? Infinity : t(r.expires_at));
    seen.add(r.retailer_id);
    offers.push({ id: r.offer_id, retailerId: r.retailer_id, retailer: r.retailer_name, url, price: priceOk ? price : null, priceStale: priceOk && pAge > FRESH_MS, priceUntil: priceOk ? t(r.price_observed_at) + DEST_OBSERVED_MS : 0, sale: null, currency: 'USD', observed: r.price_observed_at || r.observed_at, expires: r.expires_at, validUntil });
  }
  return offers;
}

/** Offers for one product: { state: 'off'|'empty'|'stale'|'ok', offers } */
export async function loadOffers(productId, publicationId, signal) {
  if (!commercialEnabled()) return { state: 'off', offers: [] };
  if (!isUuid(productId)) return { state: 'empty', offers: [] };
  if (priceIndependent()) {
    const { rows } = await request('product_destinations', `select=${DEST_FIELDS}&market_code=eq.${CATALOG_MARKET}&publication_id=eq.${encodeURIComponent(publicationId)}&product_id=eq.${productId}&limit=100`, { signal });
    if (!rows.length) return { state: 'empty', offers: [] };
    const offers = normalizeProductDestinations(rows, publicationId);
    return offers.length ? { state: 'ok', offers } : { state: 'stale', offers: [] };
  }
  const { rows } = await request('offers', `select=${OFFER_FIELDS}&market_code=eq.${CATALOG_MARKET}&product_id=eq.${productId}&limit=100`, { signal });
  if (!rows.length) return { state: 'empty', offers: [] };
  const now = Date.now();
  const offers = []; const seen = new Set();
  for (const r of rows) {
    // The retailer link is what matters: a price is shown only when it is present and current, and is never required.
    const url = safeDestination(r.destination_url);
    if (!url || r.publication_id !== publicationId || r.market_code !== CATALOG_MARKET || !safeId(r.retailer_id) || !r.retailer_name || seen.has(r.retailer_id)) continue;
    if (!isFresh(r.observed_at, now) || !notExpired(r.expires_at, now)) continue; // stale or expired tracked links are hidden
    const price = Number(r.price_amount); const priceOk = r.availability === 'in_stock' && r.currency === 'USD' && Number.isFinite(price) && price > 0; // a price is shown only for an in-stock offer
    const sale = Number(r.sale_price_amount);
    const saleLive = priceOk && Number.isFinite(sale) && sale > 0 && sale < price && (!r.sale_valid_from || t(r.sale_valid_from) <= now) && (!r.sale_valid_to || t(r.sale_valid_to) > now);
    seen.add(r.retailer_id);
    offers.push({ id: r.offer_id, retailerId: r.retailer_id, retailer: r.retailer_name, url, price: priceOk ? price : null, priceStale: false, priceUntil: t(r.observed_at) + FRESH_MS, sale: saleLive ? sale : null, currency: 'USD', observed: r.observed_at, expires: r.expires_at, validUntil: Math.min(t(r.observed_at) + FRESH_MS, r.expires_at == null ? Infinity : t(r.expires_at)) });
  }
  return offers.length ? { state: 'ok', offers } : { state: 'stale', offers: [] };
}
