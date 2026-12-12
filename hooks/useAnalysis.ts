'use client';

import { useCallback, useState } from 'react';
import type { TimeWindow } from '@/types';
import { isValidSolanaAddress } from '@/lib/solana/validate';

export type AnalysisStatus = 'idle' | 'loading' | 'error' | 'awaiting-data';

/**
 * Phase 2 state machine: validates input and drives loading / error /
 * empty states. Phase 3 replaces the simulated wait with a real
 * /api/analyze call — no market data is invented in the meantime.
 */
export function useAnalysis() {
  const [address, setAddress] = useState('');
  const [wallet, setWallet] = useState('');
  const [window, setWindow] = useState<TimeWindow>('24h');
  const [status, setStatus] = useState<AnalysisStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [analyzedAddress, setAnalyzedAddress] = useState<string | null>(null);

  const analyze = useCallback(async () => {
    const trimmed = address.trim();
    if (!trimmed) {
      setError('Paste a Solana token contract address first.');
      setStatus('error');
      return;
    }
    if (!isValidSolanaAddress(trimmed)) {
      setError('That does not look like a valid Solana address (32–44 base58 characters). Check for missing or extra characters.');
      setStatus('error');
      return;
    }
    if (wallet.trim() && !isValidSolanaAddress(wallet.trim())) {
      setError('The optional wallet address is not a valid Solana address. Fix it or leave it empty.');
      setStatus('error');
      return;
    }
    setError(null);
    setStatus('loading');
    // Phase 3: POST /api/analyze here. For now we surface the honest
    // empty state so the full interface can be reviewed end to end.
    await new Promise((resolve) => setTimeout(resolve, 900));
    setAnalyzedAddress(trimmed);
    setStatus('awaiting-data');
  }, [address, wallet]);

  return {
    address, setAddress, wallet, setWallet, window, setWindow,
    status, error, analyzedAddress, analyze,
  };
}
