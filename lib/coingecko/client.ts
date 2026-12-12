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
import type { ActivitySummary, AnalysisResult, ChartPoint, HoldersBlock, LargeTrade, TimeWindow, TopPool, TradesBlock } from '@/types';
import { fetchHolders } from '@/lib/solana/holders';
import { fetchWalletImpact } from '@/lib/solana/walletImpact';
import { COINGECKO_HOLDERS_SOURCE, LARGE_HOLDER_THRESHOLD_PCT, parseTopHolders } from '@/lib/coingecko/topHolders';
import { calculateMovement } from '@/lib/analysis/movement';
import { buildEvidenceLinks, generateExplanation } from '@/lib/ai/explain';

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
  /** 'coingecko' only when an API key is configured; top_holders needs it. */
  kind: 'coingecko' | 'geckoterminal';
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
    return { kind: 'coingecko', label: 'CoinGecko API', onchainBase: `${base}/onchain`, headers: { [header]: key } };
  }
  return {
    kind: 'geckoterminal',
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


const WINDOW_MS: Record<TimeWindow, number> = { '1h': 3_600_000, '6h': 21_600_000, '24h': 86_400_000 };
/** Provider returns at most ~300 recent trades per pool. */
const TRADE_SAMPLE_CAP = 300;

function usd(v: number): string {
  return `$${Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(v)}`;
}

/**
 * Largest recent trades on the most-liquid pool + activity summary.
 * Direction comes ONLY from the provider's `kind` field (swap evidence
 * relative to the analyzed token via the `token=` parameter). Missing or
 * unknown kinds stay direction=null — never guessed.
 */
async function fetchTradesBlock(
  provider: Provider,
  top: ParsedPool | null,
  address: string,
  window: TimeWindow,
): Promise<{ block: TradesBlock; sampled: LargeTrade[] }> {
  const base: TradesBlock = {
    status: 'unavailable',
    trades: [],
    activity: null,
    poolName: top?.pool.name ?? null,
    source: provider.label,
    fetchedAt: new Date().toISOString(),
    note: null,
  };
  if (!top?.pool.address) {
    return { block: { ...base, note: 'No active liquidity pool was found, so recent trades are unavailable.' }, sampled: [] };
  }
  let rows: unknown[];
  try {
    const json = await fetchJson(
      provider,
      `/networks/solana/pools/${top.pool.address}/trades?token=${address}`,
    );
    rows = isRecord(json) && Array.isArray(json.data) ? json.data : [];
  } catch {
    return { block: { ...base, note: 'Recent trades could not be fetched from the provider right now. This does not mean there was no trading.' }, sampled: [] };
  }

  const now = Date.now();
  const windowStart = now - WINDOW_MS[window];
  const parsed: LargeTrade[] = [];
  let oldestReturned = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    if (!isRecord(row) || !isRecord(row.attributes)) continue;
    const a = row.attributes;
    const ts = typeof a.block_timestamp === 'string' ? Date.parse(a.block_timestamp) : NaN;
    if (Number.isNaN(ts)) continue;
    oldestReturned = Math.min(oldestReturned, ts);
    if (ts < windowStart) continue;
    const kind = a.kind === 'buy' || a.kind === 'sell' ? a.kind : null;
    const amountToken = a.from_token_address === address
      ? num(a.from_token_amount)
      : a.to_token_address === address ? num(a.to_token_amount) : null;
    parsed.push({
      signature: str(a.tx_hash) ?? '',
      wallet: str(a.tx_from_address) ?? '',
      direction: kind,
      amountToken,
      amountUsd: num(a.volume_in_usd),
      timestamp: new Date(ts).toISOString(),
    });
  }

  const truncated = rows.length >= TRADE_SAMPLE_CAP && oldestReturned > windowStart;
  if (parsed.length === 0) {
    return {
      block: {
        ...base,
        status: 'empty',
        note: `No trades on this pool were returned inside the last ${window}. That is an empty sample from this pool, not proof of zero activity chain-wide.`,
      },
      sampled: [],
    };
  }

  const buys = parsed.filter((t) => t.direction === 'buy');
  const sells = parsed.filter((t) => t.direction === 'sell');
  const sum = (ts: LargeTrade[]) => ts.reduce((acc, t) => acc + (t.amountUsd ?? 0), 0);
  const buyVolumeUsd = sum(buys);
  const sellVolumeUsd = sum(sells);
  const net = buyVolumeUsd - sellVolumeUsd;
  const times = parsed.map((t) => Date.parse(t.timestamp));
  const pattern = net > 0
    ? `Net buying in the retrieved sample: ${usd(buyVolumeUsd)} of buys vs ${usd(sellVolumeUsd)} of sells across ${parsed.length} trades`
    : net < 0
      ? `Net selling in the retrieved sample: ${usd(sellVolumeUsd)} of sells vs ${usd(buyVolumeUsd)} of buys across ${parsed.length} trades`
      : `Buy and sell volume were balanced in the retrieved sample (${usd(buyVolumeUsd)} each side, ${parsed.length} trades)`;
  const activity: ActivitySummary = {
    tradeCount: parsed.length,
    buyCount: buys.length,
    sellCount: sells.length,
    unknownCount: parsed.length - buys.length - sells.length,
    buyVolumeUsd,
    sellVolumeUsd,
    netVolumeUsd: net,
    uniqueBuyers: new Set(buys.map((t) => t.wallet).filter(Boolean)).size,
    uniqueSellers: new Set(sells.map((t) => t.wallet).filter(Boolean)).size,
    largestBuyUsd: buys.length ? Math.max(...buys.map((t) => t.amountUsd ?? 0)) : null,
    largestSellUsd: sells.length ? Math.max(...sells.map((t) => t.amountUsd ?? 0)) : null,
    truncated,
    sampleFrom: new Date(Math.min(...times)).toISOString(),
    sampleTo: new Date(Math.max(...times)).toISOString(),
    summary: `${pattern} on the most-liquid pool. This describes retrieved trades only — it does not prove why the price moved or where it goes next.`,
  };

  const largest = [...parsed]
    .sort((x, y) => (y.amountUsd ?? -1) - (x.amountUsd ?? -1))
    .slice(0, 10);

  return {
    block: {
      ...base,
      status: 'ok',
      trades: largest,
      activity,
      note: truncated
        ? `Sample truncated: the provider returns at most ${TRADE_SAMPLE_CAP} recent trades, which does not reach back the full ${window} for this pool. Figures cover the retrieved sample only.`
        : null,
    },
    sampled: parsed,
  };
}

const holdersCache = new Map<string, { at: number; block: HoldersBlock }>();
const HOLDERS_CACHE_TTL_MS = 5 * 60_000;

/**
 * Largest holders, source order:
 * 1. CoinGecko onchain top_holders (Analyst key configured) — primary.
 * 2. Solana RPC getTokenLargestAccounts — fallback (public RPC rate-limits
 *    this hard, hence the order).
 * The block's `source` always names whichever source actually served the
 * data; if both fail, the typed unavailable state says so.
 */
async function fetchHoldersBlock(provider: Provider, address: string): Promise<HoldersBlock> {
  const hit = holdersCache.get(address);
  if (hit && Date.now() - hit.at < HOLDERS_CACHE_TTL_MS) return hit.block;

  let coinGeckoNote: string | null = null;
  if (provider.kind === 'coingecko') {
    try {
      const json = await fetchJson(provider, `/networks/solana/tokens/${address}/top_holders`);
      const parsed = parseTopHolders(json);
      if (parsed) {
        const block: HoldersBlock = {
          status: 'ok',
          holders: parsed.holders,
          totalSupply: null,
          largeThresholdPct: LARGE_HOLDER_THRESHOLD_PCT,
          source: COINGECKO_HOLDERS_SOURCE,
          fetchedAt: new Date().toISOString(),
          dataUpdatedAt: parsed.dataUpdatedAt,
          note: null,
        };
        holdersCache.set(address, { at: Date.now(), block });
        return block;
      }
      coinGeckoNote = 'CoinGecko returned no usable holder rows for this token.';
    } catch {
      coinGeckoNote = 'CoinGecko top holders could not be fetched right now.';
    }
  }

  const rpcBlock = await fetchHolders(address);
  if (rpcBlock.status === 'ok') {
    if (coinGeckoNote) {
      return { ...rpcBlock, note: [coinGeckoNote, rpcBlock.note].filter(Boolean).join(' ') };
    }
    return rpcBlock;
  }
  if (coinGeckoNote) {
    return {
      ...rpcBlock,
      source: `${COINGECKO_HOLDERS_SOURCE} + Solana RPC (both unavailable)`,
      note: `${coinGeckoNote} ${rpcBlock.note ?? ''}`.trim(),
    };
  }
  return rpcBlock;
}

const cache = new Map<string, { at: number; result: AnalysisResult }>();
const CACHE_TTL_MS = 30_000;

export async function analyzeToken(address: string, window: TimeWindow, wallet?: string): Promise<AnalysisResult> {
  const cacheKey = `${address}:${window}:${wallet ?? ''}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;
  const result = await analyzeTokenUncached(address, window, wallet);
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}

async function analyzeTokenUncached(address: string, window: TimeWindow, wallet?: string): Promise<AnalysisResult> {
  const provider = resolveProvider();
  const json = await fetchJson(provider, `/networks/solana/tokens/${address}?include=top_pools`);
  const data = isRecord(json) ? json.data : null;
  if (!isRecord(data) || !isRecord(data.attributes)) {
    throw new ProviderError('TOKEN_NOT_FOUND', 404, 'No market data found for this address. It may not be a Solana token, or it has no active liquidity pool yet.');
  }
  const a = data.attributes;
  const top = parseTopPool(isRecord(json) ? json.included : null, address, window);
  const [chart, tradesResult, holders] = await Promise.all([
    top && !top.inverted && top.pool.address ? fetchChart(provider, top, window) : Promise.resolve([] as ChartPoint[]),
    fetchTradesBlock(provider, top, address, window),
    fetchHoldersBlock(provider, address),
  ]);

  const tradesBlock = tradesResult.block;
  const token = {
    address,
    name: str(a.name),
    symbol: str(a.symbol),
    logoUrl: str(a.image_url),
  };
  const market = {
    priceUsd: num(a.price_usd),
    priceChangePct: top?.priceChangePct ?? null,
    volumeUsd: top?.volumeUsd ?? null,
    volume24hUsd: isRecord(a.volume_usd) ? num(a.volume_usd.h24) : null,
    marketCapUsd: num(a.market_cap_usd),
    fdvUsd: num(a.fdv_usd),
    liquidityUsd: num(a.total_reserve_in_usd),
    source: provider.label,
    fetchedAt: new Date().toISOString(),
  };
  const topPool = top?.pool ?? null;
  const movementResult = calculateMovement({
    window, market, topPool, chart, tradesBlock,
    sampledTrades: tradesResult.sampled, holders,
  });
  const ctx = { token, window, market, topPool, tradesBlock, holders };
  const [generated, walletImpact] = await Promise.all([
    generateExplanation(ctx, movementResult),
    wallet
      ? fetchWalletImpact({
          wallet, mint: address, window,
          currentPriceUsd: market.priceUsd,
          priceChangePct: market.priceChangePct,
          chartStartPriceUsd: chart.length > 0 ? chart[0].priceUsd : null,
        })
      : Promise.resolve(null),
  ]);
  return {
    token,
    window,
    market,
    topPool,
    chart,
    explanation: generated.sections.whatHappened,
    movement: {
      calculations: movementResult.calculations,
      classifications: movementResult.classifications,
      confidence: movementResult.confidence,
      explanation: generated,
      evidenceLinks: buildEvidenceLinks(ctx, movementResult),
      freshness: {
        marketFetchedAt: market.fetchedAt,
        tradesFetchedAt: tradesBlock.fetchedAt,
        holdersFetchedAt: holders.fetchedAt,
        holdersDataUpdatedAt: holders.dataUpdatedAt,
      },
      insufficientReasons: movementResult.insufficientReasons,
    },
    trades: tradesBlock.trades,
    holders,
    tradesBlock,
    walletImpact,
  };
}
