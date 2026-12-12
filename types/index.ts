export type TimeWindow = '1h' | '6h' | '24h';

export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  logoUrl: string | null;
}

export interface TopPool {
  address: string;
  name: string | null;
  dex: string | null;
  reserveUsd: number | null;
  /** Buys/sells of the analyzed token in this pool over the window. */
  buys: number | null;
  sells: number | null;
}

export interface MarketData {
  priceUsd: number | null;
  /** % change over the selected window, from the most-liquid pool. */
  priceChangePct: number | null;
  /** Trading volume (USD) in the most-liquid pool over the selected window. */
  volumeUsd: number | null;
  /** Token-wide 24h volume (USD) when the provider reports it. */
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  /** Exactly which provider served this data, e.g. "CoinGecko API" or the GeckoTerminal fallback. */
  source: string;
  fetchedAt: string; // ISO timestamp
}

export interface ChartPoint {
  /** Unix seconds. */
  t: number;
  priceUsd: number;
  volumeUsd: number | null;
}

export interface LargeTrade {
  signature: string;
  wallet: string;
  /** Only set when buy/sell direction is reliably identifiable. */
  direction: 'buy' | 'sell' | null;
  amountToken: number | null;
  amountUsd: number | null;
  timestamp: string; // ISO timestamp
}

export interface Holder {
  rank: number;
  /** The SPL token account holding the balance (Solana RPC source only; null for CoinGecko top holders). */
  tokenAccount: string | null;
  /** Holder/owner wallet address, when the source provides or resolves it. */
  owner: string | null;
  balanceToken: number | null;
  pctOfSupply: number | null;
  /** USD value of the balance when the source reports it (CoinGecko top holders). */
  valueUsd: number | null;
  /** Provider-supplied label only (e.g. CoinGecko's); never an invented identity. */
  label: string | null;
  /** True only at/above the stated large-holder threshold (see HoldersBlock). */
  isLarge: boolean;
}

export interface HoldersBlock {
  status: 'ok' | 'unavailable';
  holders: Holder[];
  totalSupply: number | null;
  /** A holder is labelled "large" only at or above this % of total supply. */
  largeThresholdPct: number;
  source: string;
  fetchedAt: string;
  /** Provider's own data timestamp (CoinGecko last_updated_at), when reported. */
  dataUpdatedAt: string | null;
  /** Why data is unavailable / partial. Null when complete. */
  note: string | null;
}

export interface ActivitySummary {
  tradeCount: number;
  buyCount: number;
  sellCount: number;
  unknownCount: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  netVolumeUsd: number;
  uniqueBuyers: number;
  uniqueSellers: number;
  largestBuyUsd: number | null;
  largestSellUsd: number | null;
  /** True when the provider's ~300-trade sample ends before the window start. */
  truncated: boolean;
  sampleFrom: string | null;
  sampleTo: string | null;
  /** Plain-language description of the retrieved evidence only. */
  summary: string;
}

export interface TradesBlock {
  status: 'ok' | 'empty' | 'unavailable';
  /** Largest trades in the window, USD-descending (max 10). */
  trades: LargeTrade[];
  activity: ActivitySummary | null;
  poolName: string | null;
  source: string;
  fetchedAt: string;
  note: string | null;
}

export interface WalletImpact {
  wallet: string;
  tokenBalance: number | null;
  valueChangeUsd: number | null;
  valueChangePct: number | null;
  /** Explains estimation limits when historical data is unavailable. */
  note: string;
}

export interface AnalysisResult {
  token: TokenInfo;
  window: TimeWindow;
  market: MarketData;
  topPool: TopPool | null;
  chart: ChartPoint[];
  explanation: string | null;
  /** Largest recent trades (same list as tradesBlock.trades, kept for convenience). */
  trades: LargeTrade[];
  holders: HoldersBlock;
  tradesBlock: TradesBlock;
  walletImpact: WalletImpact | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
