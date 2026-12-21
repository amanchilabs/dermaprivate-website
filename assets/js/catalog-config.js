// Public, read-only catalog access. The key is a publishable key: it is designed to be visible in the browser and can only read the
// anonymous catalog_public views. Never put a secret or service-role key in this file (tests/site-integrity.test.mjs rejects them).
export const CATALOG_URL = 'https://mhgmapmxxsmcthoctvuf.supabase.co';
export const CATALOG_KEY = 'sb_publishable_PWKuflL8oF4UlfbHyHDxWw_cUBP1ZGS';
export const CATALOG_MARKET = 'US';
export const COMMERCIAL_ENABLED = false;
// Which published offer contract the website reads. 'offers' is the accepted production contract today (price and destination share one 26 h window).
// 'price-independent' reads product_destinations / category_destination_counts (price may be stale or missing while the destination is still valid).
// Switch only after the catalog owner has accepted, migrated and published those views and the live readback is verified. Never auto-detected.
export const DESTINATION_CONTRACT = 'offers';
// Affiliate redirect hosts a tracked destination may point at. A destination is shown only when it is https on one of these hosts.
export const AFFILIATE_HOSTS = ['www.awin1.com', 'click.linksynergy.com'];
// Local preview only (scripts/preview-server.mjs serves a modified copy of this file): allows http for the preview host. Always false in the repo.
export const PREVIEW_ALLOW_HTTP = false;
