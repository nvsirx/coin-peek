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
  trades: LargeTrade[];
  walletImpact: WalletImpact | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
