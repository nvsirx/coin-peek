'use client';

import { AlertCircle, Loader2, ScanSearch, Wallet } from 'lucide-react';
import type { TimeWindow } from '@/types';
import type { AnalysisStatus } from '@/hooks/useAnalysis';

const WINDOWS: { value: TimeWindow; label: string }[] = [
  { value: '1h', label: '1 hour' },
  { value: '6h', label: '6 hours' },
  { value: '24h', label: '24 hours' },
];

interface Props {
  address: string;
  onAddressChange: (v: string) => void;
  wallet: string;
  onWalletChange: (v: string) => void;
  window: TimeWindow;
  onWindowChange: (w: TimeWindow) => void;
  status: AnalysisStatus;
  error: string | null;
  onAnalyze: () => void;
}

export default function AnalyzerForm(p: Props) {
  const loading = p.status === 'loading';
  return (
    <div id="analyzer" className="rounded-2xl border border-line bg-panel p-5 shadow-[0_24px_60px_-28px_rgba(0,0,0,.9)] sm:p-6">
      <label htmlFor="token-address" className="text-sm font-medium">
        Solana token contract address
      </label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          id="token-address"
          value={p.address}
          onChange={(e) => p.onAddressChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && p.onAnalyze()}
          placeholder="e.g. EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-xl border border-line bg-navy px-4 py-3 font-mono text-sm text-white placeholder:text-muted/60 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
        />
        <button
          onClick={p.onAnalyze}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-3 font-semibold text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : <ScanSearch size={18} />}
          {loading ? 'Analyzing…' : 'Analyze'}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">Time window</span>
        <div className="inline-flex rounded-xl border border-line bg-navy p-1" role="tablist" aria-label="Time window">
          {WINDOWS.map((w) => (
            <button
              key={w.value}
              role="tab"
              aria-selected={p.window === w.value}
              onClick={() => p.onWindowChange(w.value)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition ${
                p.window === w.value ? 'bg-accent text-white' : 'text-muted hover:text-white'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      <label htmlFor="wallet-address" className="mt-5 block text-sm font-medium">
        <span className="flex items-center gap-2">
          <Wallet size={15} className="shrink-0 text-muted" />
          Your wallet
        </span>
        <span className="mt-0.5 block pl-[23px] font-normal text-muted sm:inline sm:pl-2">
          (optional — see your personal impact)
        </span>
      </label>
      <input
        id="wallet-address"
        value={p.wallet}
        onChange={(e) => p.onWalletChange(e.target.value)}
        placeholder="Optional Solana wallet address"
        spellCheck={false}
        autoComplete="off"
        className="mt-2 w-full rounded-xl border border-line bg-navy px-4 py-3 font-mono text-sm text-white placeholder:text-muted/60 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
      />

      {p.error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          {p.error}
        </p>
      )}
      <p className="mt-4 text-xs leading-relaxed text-muted">
        Read-only analysis. Coin Peek never asks for your private keys, seed phrase or wallet connection.
      </p>
    </div>
  );
}
