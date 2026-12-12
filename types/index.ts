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

export interface WalletTokenAccount {
  address: string;
  balanceToken: number;
  decimals: number;
  /** Token program that owns the account (SPL Token or Token-2022). */
  program: string | null;
}

export type HistoricalImpactStatus =
  | 'proven-unchanged'
  | 'reconstructed'
  | 'unavailable'
  | 'not-applicable';

export interface WalletImpactBlock {
  status: 'ok' | 'not-holding' | 'unavailable' | 'invalid';
  wallet: string;
  mint: string;
  /** True/false when holdings were actually read; null when unavailable/invalid. */
  holds: boolean | null;
  balanceToken: number | null;
  decimals: number | null;
  accountCount: number;
  tokenAccounts: WalletTokenAccount[];
  currentPriceUsd: number | null;
  currentValueUsd: number | null;
  windowStartPriceUsd: number | null;
  /** How the window-start price was derived. */
  priceMethod: string | null;
  historical: {
    status: HistoricalImpactStatus;
    balanceAtWindowStart: number | null;
    valueAtWindowStartUsd: number | null;
    valueChangeUsd: number | null;
    valueChangePct: number | null;
    balanceChangeToken: number | null;
    /** Portion of the change from price movement on the starting balance. */
    priceEffectUsd: number | null;
    /** Portion from balance changes, valued at the current price. */
    balanceEffectUsd: number | null;
    method: string | null;
    note: string | null;
  };
  /**
   * Illustrative ONLY, present when actual historical impact is unavailable:
   * the price effect the current balance would have seen if held unchanged.
   * Never the user's actual gain/loss.
   */
  illustrative: { valueChangeUsd: number; valueChangePct: number | null; label: string } | null;
  source: string;
  fetchedAt: string;
  note: string | null;
}

export interface AnalysisResult {
  token: TokenInfo;
  window: TimeWindow;
  market: MarketData;
  topPool: TopPool | null;
  chart: ChartPoint[];
  explanation: string | null;
  movement: MovementBlock;
  /** Largest recent trades (same list as tradesBlock.trades, kept for convenience). */
  trades: LargeTrade[];
  holders: HoldersBlock;
  tradesBlock: TradesBlock;
  walletImpact: WalletImpactBlock | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

/* ---- Phase 5: movement calculation + explanation ---- */

export type ClassificationId =
  | 'strong-buying-pressure'
  | 'strong-selling-pressure'
  | 'high-volume-breakout'
  | 'low-volume-price-movement'
  | 'whale-accumulation'
  | 'whale-distribution'
  | 'mixed-market-activity'
  | 'insufficient-evidence';

export interface MovementClassification {
  id: ClassificationId;
  label: string;
  /** Why this classification was assigned, with the numbers behind it. */
  reason: string;
}

export interface WalletNetActivity {
  wallet: string;
  netUsd: number;
  buyUsd: number;
  sellUsd: number;
  tradeCount: number;
  /** |net| as % of sampled buy+sell volume. */
  shareOfSampledVolumePct: number;
}

export interface MovementCalculations {
  priceChangePct: number | null;
  /** Price change derived from the OHLCV chart series, when available. */
  chartPriceChangePct: number | null;
  /** Second-half vs first-half chart volume change %; null if series too short. */
  volumeChangePct: number | null;
  volumeChangeMethod: string | null;
  poolVolumeUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  buyCount: number | null;
  sellCount: number | null;
  buyVolumeUsd: number | null;
  sellVolumeUsd: number | null;
  netPressureUsd: number | null;
  /** |net| / (buy+sell) sampled volume, 0..1. */
  netRatio: number | null;
  uniqueBuyers: number | null;
  uniqueSellers: number | null;
  sampledTradeCount: number;
  sampleTruncated: boolean;
  /** A sampled trade at/above this USD size counts as significant (5% of sampled volume). */
  significantThresholdUsd: number | null;
  significantTradeCount: number | null;
  largestBuy: LargeTrade | null;
  largestSell: LargeTrade | null;
  largestNetBuyer: WalletNetActivity | null;
  largestNetSeller: WalletNetActivity | null;
  topHolderPct: number | null;
  top10HolderPct: number | null;
  holderCountReported: number;
}

export interface EvidenceConfidence {
  level: 'High' | 'Medium' | 'Low';
  /** Deterministic completeness score, not a probability. */
  score: number;
  maxScore: number;
  reasons: string[];
}

export interface ExplanationSections {
  whatHappened: string;
  evidence: string;
  walletActivity: string;
  uncertain: string;
  watchNext: string;
}

export interface EvidenceLink {
  label: string;
  url: string;
  kind: 'market' | 'pool' | 'transaction' | 'wallet' | 'holders' | 'token';
}

export interface MovementBlock {
  calculations: MovementCalculations;
  classifications: MovementClassification[];
  confidence: EvidenceConfidence;
  explanation: {
    sections: ExplanationSections;
    generatedBy: 'ai' | 'evidence-fallback';
    /** Human label shown in UI, e.g. "Evidence summary (AI not configured)". */
    label: string;
    model: string | null;
  };
  evidenceLinks: EvidenceLink[];
  freshness: {
    marketFetchedAt: string;
    tradesFetchedAt: string;
    holdersFetchedAt: string;
    holdersDataUpdatedAt: string | null;
  };
  /** Plain reasons evidence is thin (empty when evidence is complete). */
  insufficientReasons: string[];
}
