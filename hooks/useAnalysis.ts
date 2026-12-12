'use client';

import { useCallback, useState } from 'react';
import type { AnalysisResult, ApiErrorBody, TimeWindow } from '@/types';
import { isValidSolanaAddress } from '@/lib/solana/validate';

export type AnalysisStatus = 'idle' | 'loading' | 'error' | 'success';

/** Drives the analyzer: validates input, calls /api/analyze, surfaces API errors verbatim. */
export function useAnalysis() {
  const [address, setAddress] = useState('');
  const [wallet, setWallet] = useState('');
  const [window, setWindow] = useState<TimeWindow>('24h');
  const [status, setStatus] = useState<AnalysisStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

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
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: trimmed, window, wallet: wallet.trim() || undefined }),
      });
      const json = (await res.json().catch(() => null)) as AnalysisResult | ApiErrorBody | null;
      if (!res.ok || !json || 'error' in json) {
        const message = json && 'error' in json ? json.error.message
          : 'Analysis failed. Try again shortly.';
        setError(message);
        setStatus('error');
        return;
      }
      setResult(json);
      setStatus('success');
    } catch {
      setError('Could not reach the Coin Peek server. Check your connection and try again.');
      setStatus('error');
    }
  }, [address, wallet, window]);

  return {
    address, setAddress, wallet, setWallet, window, setWindow,
    status, error, result, analyze,
  };
}
