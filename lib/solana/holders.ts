/**
 * Largest token holders via Solana JSON-RPC. SERVER-SIDE ONLY.
 *
 * getTokenLargestAccounts returns the 20 largest SPL token accounts for a
 * mint; getTokenSupply gives total supply for % calculations;
 * getMultipleAccounts (jsonParsed) resolves each token account's owner.
 * Holders are balances, NOT recent traders — the UI keeps them separate.
 *
 * The public RPC rate-limits getTokenLargestAccounts aggressively, so this
 * retries with backoff, caches successes for 5 minutes, and reports a typed
 * partial failure ("unavailable") instead of ever inventing holders.
 */
import type { Holder, HoldersBlock } from '@/types';

export const LARGE_HOLDER_THRESHOLD_PCT = 1;
const SOURCE = 'Solana RPC (getTokenLargestAccounts)';
const CACHE_TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; block: HoldersBlock }>();

function rpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

class RpcError extends Error {
  rateLimited: boolean;
  constructor(message: string, rateLimited = false) {
    super(message);
    this.rateLimited = rateLimited;
  }
}

async function rpc(method: string, params: unknown[], retries = 2): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(rpcUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    throw new RpcError('Could not reach the Solana RPC endpoint.');
  }
  const json: unknown = await res.json().catch(() => null);
  const err = isRecord(json) && isRecord(json.error) ? json.error : null;
  const rateLimited = res.status === 429 || err?.code === 429;
  if (rateLimited && retries > 0) {
    await new Promise((r) => setTimeout(r, retries === 2 ? 1500 : 3500));
    return rpc(method, params, retries - 1);
  }
  if (rateLimited) throw new RpcError('Solana RPC rate limit hit.', true);
  if (!res.ok || err || !isRecord(json) || !('result' in json)) {
    throw new RpcError(`Solana RPC ${method} failed${err?.message ? `: ${String(err.message)}` : ''}.`);
  }
  return json.result;
}

function unavailable(note: string): HoldersBlock {
  return {
    status: 'unavailable',
    holders: [],
    totalSupply: null,
    largeThresholdPct: LARGE_HOLDER_THRESHOLD_PCT,
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
    dataUpdatedAt: null,
    note,
  };
}

export async function fetchHolders(mint: string): Promise<HoldersBlock> {
  const hit = cache.get(mint);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.block;

  let largest: { address: string; uiAmount: number | null }[];
  try {
    const result = await rpc('getTokenLargestAccounts', [mint]);
    const value = isRecord(result) && Array.isArray(result.value) ? result.value : null;
    if (!value) return unavailable('Solana RPC returned no largest-account data for this mint.');
    largest = value
      .filter(isRecord)
      .map((v) => ({ address: typeof v.address === 'string' ? v.address : '', uiAmount: num(v.uiAmount) }))
      .filter((v) => v.address !== '')
      .slice(0, 10);
    if (largest.length === 0) return unavailable('No token accounts were returned for this mint.');
  } catch (e) {
    const rate = e instanceof RpcError && e.rateLimited;
    return unavailable(rate
      ? 'Holder data unavailable right now: the public Solana RPC is rate-limiting largest-account queries. This does not mean the token has no holders — try again shortly, or configure a dedicated SOLANA_RPC_URL.'
      : 'Holder data unavailable: the Solana RPC request failed. This does not mean the token has no holders.');
  }

  // Supply and owners are enrichments: failures degrade fields, not the block.
  let totalSupply: number | null = null;
  try {
    const supply = await rpc('getTokenSupply', [mint], 1);
    totalSupply = isRecord(supply) && isRecord(supply.value) ? num(supply.value.uiAmount) : null;
  } catch { /* pctOfSupply stays null */ }

  const owners = new Map<string, string>();
  try {
    const accounts = await rpc('getMultipleAccounts', [largest.map((l) => l.address), { encoding: 'jsonParsed' }], 1);
    const values = isRecord(accounts) && Array.isArray(accounts.value) ? accounts.value : [];
    values.forEach((v, i) => {
      const info = isRecord(v) && isRecord(v.data) && isRecord(v.data.parsed) && isRecord(v.data.parsed.info)
        ? v.data.parsed.info : null;
      if (info && typeof info.owner === 'string') owners.set(largest[i].address, info.owner);
    });
  } catch { /* owner stays null, token account still linked */ }

  const holders: Holder[] = largest.map((l, i) => {
    const pct = l.uiAmount !== null && totalSupply !== null && totalSupply > 0
      ? (l.uiAmount / totalSupply) * 100 : null;
    return {
      rank: i + 1,
      tokenAccount: l.address,
      owner: owners.get(l.address) ?? null,
      balanceToken: l.uiAmount,
      pctOfSupply: pct,
      valueUsd: null,
      label: null,
      isLarge: pct !== null && pct >= LARGE_HOLDER_THRESHOLD_PCT,
    };
  });

  const block: HoldersBlock = {
    status: 'ok',
    holders,
    totalSupply,
    largeThresholdPct: LARGE_HOLDER_THRESHOLD_PCT,
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
    dataUpdatedAt: null,
    note: totalSupply === null
      ? 'Total supply could not be fetched, so % of supply is unavailable.'
      : owners.size < largest.length
        ? 'Some owner wallets could not be resolved; those rows link the token account itself.'
        : null,
  };
  cache.set(mint, { at: Date.now(), block });
  return block;
}
