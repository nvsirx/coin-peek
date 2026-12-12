'use client';

import { useState } from 'react';
import { Coins, ExternalLink } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';
import { shortenAddress, solscanAccountUrl } from '@/lib/solana/validate';
import { formatCompactUsd, formatCount, formatFetchedAt, formatPct, formatPriceUsd } from '@/lib/format';
import type { AnalysisResult, TimeWindow } from '@/types';

interface Props {
  result: AnalysisResult | null;
  window: TimeWindow;
}

export default function TokenOverview({ result, window }: Props) {
  const [logoFailed, setLogoFailed] = useState(false);
  if (!result) {
    return (
      <SectionCard icon={Coins} title="Token overview" subtitle="Live market data · CoinGecko onchain">
        <EmptyState
          icon={Coins}
          title="No token analyzed yet"
          message="Paste a Solana token contract address above and press Analyze. Price, volume, market cap and liquidity will appear here from live market data."
        />
      </SectionCard>
    );
  }
  const { token, market, topPool } = result;
  const change = market.priceChangePct;
  const metrics: { label: string; value: string; sub: string; tone?: string }[] = [
    { label: 'Current price', value: formatPriceUsd(market.priceUsd), sub: 'USD' },
    {
      label: `Price change (${window})`,
      value: formatPct(change),
      sub: topPool ? 'Most-liquid pool' : 'Unavailable',
      tone: change === null ? undefined : change >= 0 ? 'text-emerald-400' : 'text-red-400',
    },
    { label: `Volume (${window})`, value: formatCompactUsd(market.volumeUsd), sub: topPool ? 'Most-liquid pool' : 'Unavailable' },
    { label: 'Volume (24h, token)', value: formatCompactUsd(market.volume24hUsd), sub: 'All pools' },
    { label: 'Market cap', value: formatCompactUsd(market.marketCapUsd), sub: market.marketCapUsd === null ? 'Unavailable' : 'USD' },
    { label: 'Liquidity', value: formatCompactUsd(market.liquidityUsd), sub: 'Total pool reserves' },
    { label: 'FDV', value: formatCompactUsd(market.fdvUsd), sub: market.fdvUsd === null ? 'Unavailable' : 'Fully diluted' },
  ];
  return (
    <SectionCard icon={Coins} title="Token overview" subtitle={`Live market data · last ${result.window}`}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        {token.logoUrl && !logoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={token.logoUrl} alt="" width={40} height={40} onError={() => setLogoFailed(true)} className="h-10 w-10 rounded-full object-cover ring-1 ring-line" />
        ) : (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-panel-2 font-semibold text-muted ring-1 ring-line">
            {(token.symbol ?? '?').slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold leading-tight">
            {token.name ?? 'Unknown token'}{' '}
            {token.symbol && <span className="text-sm font-medium text-muted">{token.symbol.toUpperCase()}</span>}
          </p>
          <a
            href={solscanAccountUrl(token.address)}
            target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1 font-mono text-xs text-accent hover:underline"
          >
            {shortenAddress(token.address, 6)} <ExternalLink size={11} /> Solscan
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {metrics.map((m) => (
          <div key={m.label} className="rounded-xl border border-line bg-navy/60 p-4">
            <p className="text-[11px] uppercase tracking-wide text-muted">{m.label}</p>
            <p className={`mt-1.5 break-all text-base font-semibold leading-snug sm:text-lg ${m.tone ?? ''}`}>{m.value}</p>
            <p className="text-xs text-muted/80">{m.sub}</p>
          </div>
        ))}
      </div>

      {topPool && (
        <p className="mt-4 text-sm text-muted">
          Most-liquid pool:{' '}
          <span className="font-medium text-white">{topPool.name ?? 'Unknown pair'}</span>
          {topPool.dex && <> on <span className="font-medium text-white">{topPool.dex}</span></>}
          {' · '}reserves {formatCompactUsd(topPool.reserveUsd)}
          {' · '}<span className="text-emerald-400">{formatCount(topPool.buys)} buys</span>
          {' / '}<span className="text-red-400">{formatCount(topPool.sells)} sells</span> in {result.window}
        </p>
      )}
      <p className="mt-2 text-xs text-muted/80">
        Source: {market.source} · fetched {formatFetchedAt(market.fetchedAt)} · “—” means the provider
        does not report that metric, not zero.
      </p>
    </SectionCard>
  );
}
