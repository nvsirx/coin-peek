/**
 * CoinGecko onchain client — Phase 3. SERVER-SIDE ONLY.
 * Import this only from route handlers; the API key must never reach the browser.
 *
 * Primary: CoinGecko API ({COINGECKO_API_BASE}/onchain/...) with the API key
 * header matching the plan (Demo: x-cg-demo-api-key, Paid: x-cg-pro-api-key).
 * Fallback when no key is configured: GeckoTerminal's public API
 * (CoinGecko's onchain product, identical schema). The response `source`
 * field always states honestly which provider served the data.
 */
import type { AnalysisResult, ChartPoint, TimeWindow, TopPool } from '@/types';

export type ProviderErrorCode = 'TOKEN_NOT_FOUND' | 'RATE_LIMITED' | 'UPSTREAM_AUTH' | 'UPSTREAM_ERROR';

export class ProviderError extends Error {
  code: ProviderErrorCode;
  status: number;
  constructor(code: ProviderErrorCode, status: number, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface Provider {
  label: string;
  /** Base URL such that `${base}/networks/solana/...` is the onchain path. */
  onchainBase: string;
  headers: Record<string, string>;
}

export function isCoinGeckoConfigured(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY?.trim());
}

function resolveProvider(): Provider {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (key) {
    const base = (process.env.COINGECKO_API_BASE ?? 'https://api.coingecko.com/api/v3').replace(/\/$/, '');
    const header = base.includes('pro-api') ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
    return { label: 'CoinGecko API', onchainBase: `${base}/onchain`, headers: { [header]: key } };
  }
  return {
    label: 'GeckoTerminal public API (CoinGecko onchain, no key configured)',
    onchainBase: 'https://api.geckoterminal.com/api/v2',
    headers: {},
  };
}

/** Defensive number parsing: strings -> numbers, null/invalid -> null (never 0). */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

async function fetchJson(provider: Provider, path: string, retry = true): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${provider.onchainBase}${path}`, {
      headers: { Accept: 'application/json', ...provider.headers },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    throw new ProviderError('UPSTREAM_ERROR', 502, 'Could not reach the market-data provider. Check your connection and try again.');
  }
  if (res.status === 404) {
    throw new ProviderError('TOKEN_NOT_FOUND', 404, 'No market data found for this address. It may not be a Solana token, or it has no active liquidity pool yet.');
  }
  if (res.status === 429 && retry) {
    await new Promise((r) => setTimeout(r, 2000));
    return fetchJson(provider, path, false);
  }
  if (res.status === 429) {
    throw new ProviderError('RATE_LIMITED', 429, 'The market-data provider rate limit was hit. Wait a few seconds and try again.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new ProviderError('UPSTREAM_AUTH', 502, 'The market-data provider rejected the server API key. Check COINGECKO_API_KEY and COINGECKO_API_BASE match your plan.');
  }
  if (!res.ok) {
    throw new ProviderError('UPSTREAM_ERROR', 502, `Market-data provider returned an error (HTTP ${res.status}). Try again shortly.`);
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError('UPSTREAM_ERROR', 502, 'Market-data provider returned an unreadable response.');
  }
}

const WINDOW_KEY: Record<TimeWindow, 'h1' | 'h6' | 'h24'> = { '1h': 'h1', '6h': 'h6', '24h': 'h24' };
const OHLCV: Record<TimeWindow, string> = {
  '1h': 'minute?aggregate=1&limit=60',
  '6h': 'minute?aggregate=5&limit=72',
  '24h': 'hour?aggregate=1&limit=24',
};

interface ParsedPool {
  pool: TopPool;
  /** True when the analyzed token is the pool's quote token (prices must be inverted). */
  inverted: boolean;
  priceChangePct: number | null;
  volumeUsd: number | null;
}

function parseTopPool(included: unknown, address: string, window: TimeWindow): ParsedPool | null {
  if (!Array.isArray(included)) return null;
  const key = WINDOW_KEY[window];
  let best: ParsedPool | null = null;
  for (const item of included) {
    if (!isRecord(item) || item.type !== 'pool' || !isRecord(item.attributes)) continue;
    const a = item.attributes;
    const reserve = num(a.reserve_in_usd);
    const rel = isRecord(item.relationships) ? item.relationships : {};
    const baseId = isRecord(rel.base_token) && isRecord(rel.base_token.data) ? str(rel.base_token.data.id) : null;
    const dex = isRecord(rel.dex) && isRecord(rel.dex.data) ? str(rel.dex.data.id) : null;
    const inverted = baseId !== null && baseId !== `solana_${address}`;
    const rawChange = isRecord(a.price_change_percentage) ? num(a.price_change_percentage[key]) : null;
    // Pool % change is the base token's USD change. When our token is the
    // quote, its own USD change cannot be derived from it — report null.
    const priceChangePct = inverted ? null : rawChange;
    const tx = isRecord(a.transactions) && isRecord(a.transactions[key]) ? a.transactions[key] : {};
    const buys = num(tx.buys);
    const sells = num(tx.sells);
    const candidate: ParsedPool = {
      pool: {
        address: str(item.id)?.replace(/^solana_/, '') ?? '',
        name: str(a.name),
        dex,
        reserveUsd: reserve,
        buys: inverted ? sells : buys,
        sells: inverted ? buys : sells,
      },
      inverted,
      priceChangePct,
      volumeUsd: isRecord(a.volume_usd) ? num(a.volume_usd[key]) : null,
    };
    // Prefer pools where the analyzed token is the base token: only those give
    // its USD price change and OHLCV series. A quote-side pool still gives
    // real volume and trade counts, but its price series is the other token's.
    const better = !best
      || (best.inverted && !candidate.inverted)
      || (best.inverted === candidate.inverted && (reserve ?? -1) > (best.pool.reserveUsd ?? -1));
    if (better) best = candidate;
  }
  return best;
}

async function fetchChart(provider: Provider, pool: ParsedPool, window: TimeWindow): Promise<ChartPoint[]> {
  try {
    const json = await fetchJson(provider, `/networks/solana/pools/${pool.pool.address}/ohlcv/${OHLCV[window]}`);
    const list = isRecord(json) && isRecord(json.data) && isRecord(json.data.attributes)
      ? json.data.attributes.ohlcv_list : null;
    if (!Array.isArray(list)) return [];
    const points: ChartPoint[] = [];
    for (const row of list) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const t = num(row[0]);
      const close = num(row[4]);
      if (t === null || close === null || close <= 0) continue;
      points.push({
        t,
        priceUsd: close,
        volumeUsd: num(row[5]),
      });
    }
    return points.sort((x, y) => x.t - y.t);
  } catch {
    return []; // Chart is supplementary; metrics above still stand on their own.
  }
}

const cache = new Map<string, { at: number; result: AnalysisResult }>();
const CACHE_TTL_MS = 30_000;

export async function analyzeToken(address: string, window: TimeWindow): Promise<AnalysisResult> {
  const cacheKey = `${address}:${window}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;
  const result = await analyzeTokenUncached(address, window);
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}

async function analyzeTokenUncached(address: string, window: TimeWindow): Promise<AnalysisResult> {
  const provider = resolveProvider();
  const json = await fetchJson(provider, `/networks/solana/tokens/${address}?include=top_pools`);
  const data = isRecord(json) ? json.data : null;
  if (!isRecord(data) || !isRecord(data.attributes)) {
    throw new ProviderError('TOKEN_NOT_FOUND', 404, 'No market data found for this address. It may not be a Solana token, or it has no active liquidity pool yet.');
  }
  const a = data.attributes;
  const top = parseTopPool(isRecord(json) ? json.included : null, address, window);
  const chart = top && !top.inverted && top.pool.address ? await fetchChart(provider, top, window) : [];

  return {
    token: {
      address,
      name: str(a.name),
      symbol: str(a.symbol),
      logoUrl: str(a.image_url),
    },
    window,
    market: {
      priceUsd: num(a.price_usd),
      priceChangePct: top?.priceChangePct ?? null,
      volumeUsd: top?.volumeUsd ?? null,
      volume24hUsd: isRecord(a.volume_usd) ? num(a.volume_usd.h24) : null,
      marketCapUsd: num(a.market_cap_usd),
      fdvUsd: num(a.fdv_usd),
      liquidityUsd: num(a.total_reserve_in_usd),
      source: provider.label,
      fetchedAt: new Date().toISOString(),
    },
    topPool: top?.pool ?? null,
    chart,
    explanation: null,
    trades: [],
    walletImpact: null,
  };
}
