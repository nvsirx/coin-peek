import type { AnalysisResult } from '@/types';

/**
 * AI "Why It Moved" explanation — Phase 6.
 *
 * The explanation must be grounded only in retrieved evidence
 * (price action, volume, large trades, wallet activity). If the
 * evidence is insufficient, it must say so explicitly and never
 * present correlation as confirmed causation.
 */
export type ExplanationInput = Pick<AnalysisResult, 'token' | 'window' | 'market' | 'trades'>;

export function isAiConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY);
}
