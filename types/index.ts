export type TimeWindow = '1h' | '6h' | '24h';

export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  logoUrl: string | null;
}

export interface MarketData {
  priceUsd: number | null;
  priceChangePct: number | null;
  volumeUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  source: string;
  fetchedAt: string; // ISO timestamp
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
  explanation: string | null;
  trades: LargeTrade[];
  walletImpact: WalletImpact | null;
}
