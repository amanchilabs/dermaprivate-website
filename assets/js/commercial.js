// Commercial (retailer) data for the website. Everything here fails closed: unless COMMERCIAL_ENABLED and every row passes
// the same freshness / eligibility rules as the app, nothing is shown. No URL is ever built here; only published
// destination URLs on approved affiliate hosts are used, exactly as published.
import { COMMERCIAL_ENABLED, CATALOG_MARKET, AFFILIATE_HOSTS, PREVIEW_ALLOW_HTTP } from './catalog-config.js';
import { request, isUuid } from './catalog.js';

export const commercialEnabled = () => COMMERCIAL_ENABLED === true;
export const FRESH_MS = 26 * 60 * 60 * 1000;
const t = (iso) => Date.parse(iso);
export const isFresh = (iso, now = Date.now()) => Number.isFinite(t(iso)) && now - t(iso) <= FRESH_MS && t(iso) - now <= 5 * 60 * 1000;
export const notExpired = (iso, now = Date.now()) => iso == null || (Number.isFinite(t(iso)) && t(iso) > now);
export function safeDestination(url) {
  try {
    const u = new URL(url);
    const okProto = u.protocol === 'https:' || (PREVIEW_ALLOW_HTTP && u.protocol === 'http:');
    return okProto && AFFILIATE_HOSTS.includes(u.hostname) && !u.username && !u.password ? u.href : null;
  } catch { return null; }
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
  const { rows } = await request('category_publisher_counts', `select=${COUNT_FIELDS}&market_code=eq.${CATALOG_MARKET}${cat}&order=retailer_name.asc,retailer_id.asc&limit=500`, { signal });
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
/** Offers for one product: { state: 'off'|'empty'|'stale'|'ok', offers } */
export async function loadOffers(productId, publicationId, signal) {
  if (!commercialEnabled()) return { state: 'off', offers: [] };
  if (!isUuid(productId)) return { state: 'empty', offers: [] };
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
    offers.push({ id: r.offer_id, retailerId: r.retailer_id, retailer: r.retailer_name, url, price: priceOk ? price : null, sale: saleLive ? sale : null, currency: 'USD', observed: r.observed_at, expires: r.expires_at });
  }
  return offers.length ? { state: 'ok', offers } : { state: 'stale', offers: [] };
}
