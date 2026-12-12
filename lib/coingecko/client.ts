/**
 * CoinGecko integration — Phase 3.
 *
 * Server-side only: the API key must never reach the browser.
 * Until Phase 3 lands, this module only reports whether the
 * integration is configured. It never returns invented data.
 */
export function isCoinGeckoConfigured(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY);
}

export function coinGeckoBaseUrl(): string {
  return process.env.COINGECKO_API_BASE ?? 'https://api.coingecko.com/api/v3';
}
