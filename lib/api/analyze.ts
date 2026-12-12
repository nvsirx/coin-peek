import type { TimeWindow } from '@/types';

/**
 * Client-side call to our own /api/analyze route (Phase 3+).
 * The browser never talks to CoinGecko or Solana providers directly,
 * so API keys stay on the server.
 */
export interface AnalyzeRequest {
  address: string;
  window: TimeWindow;
  wallet?: string;
}
