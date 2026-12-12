/**
 * Wallet impact analysis via Solana JSON-RPC. SERVER-SIDE ONLY, read-only.
 *
 * Holdings: getTokenAccountsByOwner with a mint filter (program-agnostic:
 * matches SPL Token and Token-2022 accounts for the mint). If that returns
 * nothing, both token programs are also scanned by programId and filtered
 * client-side, so Token-2022 holdings are not missed. Multiple token
 * accounts for the same mint are summed.
 *
 * Historical impact honesty rules:
 * - The current balance is NEVER assumed to be the past balance.
 * - "proven-unchanged": signature history shows no successful transaction
 *   on any of the wallet's token accounts for this mint during the window,
 *   so the balance demonstrably did not change.
 * - "reconstructed": transactions exist in the window; the balance at the
 *   window start is read from preTokenBalances of the earliest in-window
 *   transaction per account.
 * - "unavailable": RPC limits or missing data prevent reconstruction. Only
 *   current holdings are shown, plus a clearly-labelled illustrative price
 *   effect on the current balance (never presented as actual gain/loss).
 * - No entry price or cost basis is ever invented.
 */
import type { TimeWindow, WalletImpactBlock, WalletTokenAccount } from '../../types';
import { isValidSolanaAddress } from './validate';

export const SPL_TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const SOURCE = 'Solana RPC (getTokenAccountsByOwner)';
const WINDOW_SECONDS: Record<TimeWindow, number> = { '1h': 3600, '6h': 21600, '24h': 86400 };
const SIG_PAGE = 100;
const SIG_MAX_PAGES = 5;
const MAX_ACCOUNTS_FOR_HISTORY = 5;
const cache = new Map<string, { at: number; block: WalletImpactBlock }>();
const CACHE_TTL_MS = 60_000;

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

/* ---------- pure parsing / maths (unit-tested) ---------- */

/** Parse a getTokenAccountsByOwner result value into accounts for `mint`. */
export function parseTokenAccounts(value: unknown, mint: string): WalletTokenAccount[] {
  if (!Array.isArray(value)) return [];
  const out: WalletTokenAccount[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.pubkey !== 'string') continue;
    const account = isRecord(entry.account) ? entry.account : null;
    const data = account && isRecord(account.data) ? account.data : null;
    const parsed = data && isRecord(data.parsed) ? data.parsed : null;
    const info = parsed && isRecord(parsed.info) ? parsed.info : null;
    if (!info || info.mint !== mint) continue;
    const tokenAmount = isRecord(info.tokenAmount) ? info.tokenAmount : null;
    const uiAmount = tokenAmount ? num(tokenAmount.uiAmount) : null;
    const decimals = tokenAmount ? num(tokenAmount.decimals) : null;
    if (uiAmount === null || decimals === null) continue;
    out.push({
      address: entry.pubkey,
      balanceToken: uiAmount,
      decimals,
      program: account && typeof account.owner === 'string' ? account.owner : null,
    });
  }
  return out;
}

export function sumBalances(accounts: WalletTokenAccount[]): number {
  return accounts.reduce((sum, a) => sum + a.balanceToken, 0);
}

export interface ImpactMaths {
  valueAtWindowStartUsd: number;
  currentValueUsd: number;
  valueChangeUsd: number;
  valueChangePct: number | null;
  balanceChangeToken: number;
  priceEffectUsd: number;
  balanceEffectUsd: number;
}

/**
 * Impact from ACTUAL starting/current balances and prices.
 * priceEffect + balanceEffect === valueChange (identity, by construction).
 */
export function computeImpactMaths(args: {
  balanceAtWindowStart: number;
  currentBalance: number;
  priceAtWindowStart: number;
  currentPrice: number;
}): ImpactMaths {
  const valueAtWindowStartUsd = args.balanceAtWindowStart * args.priceAtWindowStart;
  const currentValueUsd = args.currentBalance * args.currentPrice;
  const valueChangeUsd = currentValueUsd - valueAtWindowStartUsd;
  return {
    valueAtWindowStartUsd,
    currentValueUsd,
    valueChangeUsd,
    valueChangePct: valueAtWindowStartUsd > 0 ? (valueChangeUsd / valueAtWindowStartUsd) * 100 : null,
    balanceChangeToken: args.currentBalance - args.balanceAtWindowStart,
    priceEffectUsd: args.balanceAtWindowStart * (args.currentPrice - args.priceAtWindowStart),
    balanceEffectUsd: (args.currentBalance - args.balanceAtWindowStart) * args.currentPrice,
  };
}

/** Derive window-start price from current price + % change. Null if not derivable. */
export function deriveStartPrice(currentPrice: number | null, priceChangePct: number | null): number | null {
  if (currentPrice === null || priceChangePct === null) return null;
  const factor = 1 + priceChangePct / 100;
  if (factor <= 0) return null;
  return currentPrice / factor;
}

/* ---------- RPC fetching ---------- */

async function fetchAccounts(wallet: string, mint: string): Promise<WalletTokenAccount[]> {
  const byMint = await rpc('getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed' }]);
  const value = isRecord(byMint) ? byMint.value : null;
  const accounts = parseTokenAccounts(value, mint);
  if (accounts.length > 0) return accounts;
  // Mint filter found nothing: scan both token programs explicitly so
  // Token-2022 accounts are covered even if the mint filter missed them.
  const found: WalletTokenAccount[] = [];
  for (const programId of [SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const byProgram = await rpc('getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }], 1);
    found.push(...parseTokenAccounts(isRecord(byProgram) ? byProgram.value : null, mint));
  }
  return found;
}

interface SigInfo { signature: string; blockTime: number | null; err: unknown }

async function fetchSignatures(account: string, windowStart: number): Promise<{ sigs: SigInfo[]; complete: boolean }> {
  const sigs: SigInfo[] = [];
  let before: string | undefined;
  for (let page = 0; page < SIG_MAX_PAGES; page++) {
    const params: Record<string, unknown> = { limit: SIG_PAGE };
    if (before) params.before = before;
    const result = await rpc('getSignaturesForAddress', [account, params], 1);
    if (!Array.isArray(result)) throw new RpcError('Unexpected signature history response.');
    const batch: SigInfo[] = result.filter(isRecord).map((s) => ({
      signature: typeof s.signature === 'string' ? s.signature : '',
      blockTime: num(s.blockTime),
      err: s.err ?? null,
    })).filter((s) => s.signature !== '');
    sigs.push(...batch);
    if (batch.length < SIG_PAGE) return { sigs, complete: true };
    const oldest = batch[batch.length - 1];
    if (oldest.blockTime !== null && oldest.blockTime < windowStart) return { sigs, complete: false };
    before = oldest.signature;
  }
  return { sigs, complete: false };
}

/** Pre-transaction balance of `account` for `mint` from a parsed transaction. */
export function preBalanceFromTx(tx: unknown, account: string, mint: string): number | null {
  if (!isRecord(tx) || !isRecord(tx.meta) || !isRecord(tx.transaction)) return null;
  const message = isRecord(tx.transaction.message) ? tx.transaction.message : null;
  const keys = message && Array.isArray(message.accountKeys) ? message.accountKeys : [];
  const keyList = keys.map((k) => (typeof k === 'string' ? k : isRecord(k) && typeof k.pubkey === 'string' ? k.pubkey : ''));
  const idx = keyList.indexOf(account);
  if (idx < 0) return null;
  const pre = Array.isArray(tx.meta.preTokenBalances) ? tx.meta.preTokenBalances : [];
  const post = Array.isArray(tx.meta.postTokenBalances) ? tx.meta.postTokenBalances : [];
  for (const entry of pre) {
    if (!isRecord(entry) || entry.accountIndex !== idx || entry.mint !== mint) continue;
    const amount = isRecord(entry.uiTokenAmount) ? num(entry.uiTokenAmount.uiAmount) : null;
    return amount;
  }
  // Account absent pre-tx but present post-tx: it was created/first funded
  // in this transaction, so its prior balance was 0.
  const inPost = post.some((e) => isRecord(e) && e.accountIndex === idx && e.mint === mint);
  return inPost ? 0 : null;
}

function baseBlock(wallet: string, mint: string): WalletImpactBlock {
  return {
    status: 'unavailable', wallet, mint, holds: null,
    balanceToken: null, decimals: null, accountCount: 0, tokenAccounts: [],
    currentPriceUsd: null, currentValueUsd: null,
    windowStartPriceUsd: null, priceMethod: null,
    historical: {
      status: 'unavailable', balanceAtWindowStart: null, valueAtWindowStartUsd: null,
      valueChangeUsd: null, valueChangePct: null, balanceChangeToken: null,
      priceEffectUsd: null, balanceEffectUsd: null, method: null, note: null,
    },
    illustrative: null, source: SOURCE, fetchedAt: new Date().toISOString(), note: null,
  };
}

export async function fetchWalletImpact(args: {
  wallet: string;
  mint: string;
  window: TimeWindow;
  currentPriceUsd: number | null;
  priceChangePct: number | null;
  chartStartPriceUsd: number | null;
}): Promise<WalletImpactBlock> {
  const { wallet, mint, window } = args;
  const block = baseBlock(wallet, mint);
  if (!isValidSolanaAddress(wallet)) {
    return { ...block, status: 'invalid', note: 'That wallet address is not a valid Solana address (32–44 base58 characters). Token analysis above is unaffected.' };
  }
  const cacheKey = `${wallet}:${mint}:${window}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.block;

  block.currentPriceUsd = args.currentPriceUsd;
  if (args.chartStartPriceUsd !== null) {
    block.windowStartPriceUsd = args.chartStartPriceUsd;
    block.priceMethod = 'First price point of the window chart (most-liquid pool OHLCV).';
  } else {
    block.windowStartPriceUsd = deriveStartPrice(args.currentPriceUsd, args.priceChangePct);
    block.priceMethod = block.windowStartPriceUsd !== null
      ? 'Derived from current price and the pool-reported % change for the window.'
      : null;
  }

  let accounts: WalletTokenAccount[];
  try {
    accounts = await fetchAccounts(wallet, mint);
  } catch (e) {
    const rate = e instanceof RpcError && e.rateLimited;
    return {
      ...block,
      note: rate
        ? 'Wallet holdings unavailable right now: the Solana RPC is rate-limiting requests. This does not mean the wallet holds nothing — try again shortly, or configure a dedicated SOLANA_RPC_URL.'
        : 'Wallet holdings unavailable: the Solana RPC request failed. This does not mean the wallet holds nothing.',
    };
  }

  block.tokenAccounts = accounts;
  block.accountCount = accounts.length;
  block.decimals = accounts[0]?.decimals ?? null;
  block.balanceToken = sumBalances(accounts);
  block.holds = block.balanceToken > 0;
  block.currentValueUsd = args.currentPriceUsd !== null ? block.balanceToken * args.currentPriceUsd : null;

  const finish = (b: WalletImpactBlock) => { cache.set(cacheKey, { at: Date.now(), block: b }); return b; };

  if (accounts.length === 0) {
    block.status = 'not-holding';
    block.historical = {
      ...block.historical, status: 'not-applicable',
      note: 'This wallet currently holds none of this token, so there is no current exposure. Historical impact is not shown: the wallet may have held and sold earlier, and closed token accounts are not tracked here.',
    };
    return finish(block);
  }
  block.status = 'ok';

  // Illustrative figure prepared now; only surfaced if historical is unavailable.
  const illustrative = block.balanceToken > 0 && args.currentPriceUsd !== null && block.windowStartPriceUsd !== null
    ? {
        valueChangeUsd: block.balanceToken * (args.currentPriceUsd - block.windowStartPriceUsd),
        valueChangePct: args.priceChangePct,
        label: 'Illustrative only: price effect on your CURRENT balance if it had been held unchanged through the whole window. This is not your actual gain or loss.',
      }
    : null;

  const unavailableHistorical = (note: string): WalletImpactBlock => {
    block.historical = { ...block.historical, status: 'unavailable', note };
    block.illustrative = illustrative;
    return finish(block);
  };

  if (args.currentPriceUsd === null || block.windowStartPriceUsd === null) {
    return unavailableHistorical('Historical impact unavailable: no reliable price for the start of this window was retrieved, so a past value cannot be calculated honestly.');
  }
  if (accounts.length > MAX_ACCOUNTS_FOR_HISTORY) {
    return unavailableHistorical(`Historical impact unavailable: this wallet has ${accounts.length} token accounts for this mint, more than the ${MAX_ACCOUNTS_FOR_HISTORY} that can be reconstructed reliably in one request. Current holdings above are complete.`);
  }

  const windowStart = Math.floor(Date.now() / 1000) - WINDOW_SECONDS[window];
  try {
    let startBalance = 0;
    let anyInWindow = false;
    for (const account of accounts) {
      const { sigs, complete } = await fetchSignatures(account.address, windowStart);
      if (sigs.some((s) => s.blockTime === null)) {
        return unavailableHistorical('Historical impact unavailable: some transaction timestamps could not be read, so window activity cannot be established reliably.');
      }
      const inWindow = sigs.filter((s) => s.err === null && (s.blockTime as number) >= windowStart);
      const reachedBeforeWindow = complete || sigs.some((s) => (s.blockTime as number) < windowStart);
      if (inWindow.length === 0) {
        if (!reachedBeforeWindow) {
          return unavailableHistorical('Historical impact unavailable: this token account has too much recent activity to page back to the start of the window within request limits.');
        }
        startBalance += account.balanceToken; // proven unchanged for this account
        continue;
      }
      anyInWindow = true;
      const earliest = inWindow[inWindow.length - 1];
      const tx = await rpc('getTransaction', [earliest.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }], 1);
      const pre = preBalanceFromTx(tx, account.address, mint);
      if (pre === null) {
        return unavailableHistorical('Historical impact unavailable: the earliest in-window transaction did not report a readable prior balance for this token account.');
      }
      startBalance += pre;
    }

    const maths = computeImpactMaths({
      balanceAtWindowStart: startBalance,
      currentBalance: block.balanceToken,
      priceAtWindowStart: block.windowStartPriceUsd,
      currentPrice: args.currentPriceUsd,
    });
    block.historical = {
      status: anyInWindow ? 'reconstructed' : 'proven-unchanged',
      balanceAtWindowStart: startBalance,
      valueAtWindowStartUsd: maths.valueAtWindowStartUsd,
      valueChangeUsd: maths.valueChangeUsd,
      valueChangePct: maths.valueChangePct,
      balanceChangeToken: maths.balanceChangeToken,
      priceEffectUsd: maths.priceEffectUsd,
      balanceEffectUsd: maths.balanceEffectUsd,
      method: anyInWindow
        ? 'Starting balance read from pre-transaction token balances of the earliest in-window transaction per token account (Solana RPC getTransaction).'
        : 'Signature history shows no successful transaction on this wallet\u2019s token account(s) for this mint during the window, so the balance demonstrably did not change.',
      note: anyInWindow
        ? 'Balance changed during the window; the change is split into price effect (on the starting balance) and balance effect (net tokens added/removed, valued at the current price). This is not a cost-basis or profit calculation.'
        : null,
    };
    return finish(block);
  } catch (e) {
    const rate = e instanceof RpcError && e.rateLimited;
    return unavailableHistorical(rate
      ? 'Historical impact unavailable right now: the Solana RPC rate-limited the signature-history lookup. Current holdings above are complete; try again shortly for the historical reconstruction.'
      : 'Historical impact unavailable: transaction history could not be retrieved from the Solana RPC. Current holdings above are complete.');
  }
}
