/**
 * Parser for CoinGecko onchain top holders:
 * GET {base}/onchain/networks/solana/tokens/{address}/top_holders
 * (Analyst plan and above; verified live 2026-12-12 for BONK and USDC.)
 *
 * Response shape:
 * { data: { id, type: "top_holder", attributes: {
 *     last_updated_at: ISO string,
 *     holders: [{ rank, address, label, amount, percentage, value }] } } }
 * amount/percentage/value arrive as strings; label is usually null and is
 * shown only when the provider supplies it — identities are never invented.
 *
 * Pure module (no env, no fetch) so it can be fixture-tested; the fetch
 * itself lives in lib/coingecko/client.ts (server-side only).
 */
import type { Holder } from '../../types';
import { isValidSolanaAddress } from '../solana/validate';

export const COINGECKO_HOLDERS_SOURCE = 'CoinGecko onchain top holders';
/** A holder is labelled "large" only at or above this % of total supply. */
export const LARGE_HOLDER_THRESHOLD_PCT = 1;

export interface ParsedTopHolders {
  holders: Holder[];
  /** Provider's last_updated_at, when present and parseable. */
  dataUpdatedAt: string | null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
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
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

/**
 * Parse a top_holders response. Returns null when the payload has no usable
 * holder rows (caller then falls back to Solana RPC holders).
 * Rows with an invalid address are dropped rather than linked.
 */
export function parseTopHolders(json: unknown, limit = 10): ParsedTopHolders | null {
  const attrs = isRecord(json) && isRecord(json.data) && isRecord(json.data.attributes)
    ? json.data.attributes
    : null;
  if (!attrs || !Array.isArray(attrs.holders)) return null;

  const holders: Holder[] = [];
  for (const row of attrs.holders) {
    if (!isRecord(row)) continue;
    const address = str(row.address);
    if (!address || !isValidSolanaAddress(address)) continue;
    const pct = num(row.percentage);
    holders.push({
      rank: num(row.rank) ?? holders.length + 1,
      tokenAccount: null,
      owner: address,
      balanceToken: num(row.amount),
      pctOfSupply: pct,
      valueUsd: num(row.value),
      label: str(row.label),
      isLarge: pct !== null && pct >= LARGE_HOLDER_THRESHOLD_PCT,
    });
    if (holders.length >= limit) break;
  }
  if (holders.length === 0) return null;

  const updated = str(attrs.last_updated_at);
  const dataUpdatedAt = updated && !Number.isNaN(Date.parse(updated))
    ? new Date(updated).toISOString()
    : null;
  return { holders, dataUpdatedAt };
}
