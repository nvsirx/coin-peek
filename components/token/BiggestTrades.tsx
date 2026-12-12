'use client';

import { ArrowLeftRight, ExternalLink } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';
import { shortenAddress, solscanAccountUrl, solscanTxUrl } from '@/lib/solana/validate';
import {
  formatCompactAmount, formatCompactUsd, formatCount, formatFetchedAt,
  formatSupplyPct, formatTimestamp,
} from '@/lib/format';
import type { AnalysisResult, LargeTrade } from '@/types';

function DirectionBadge({ trade }: { trade: LargeTrade }) {
  if (trade.direction === 'buy') {
    return <span className="rounded-md bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">BUY</span>;
  }
  if (trade.direction === 'sell') {
    return <span className="rounded-md bg-red-400/15 px-2 py-0.5 text-xs font-semibold text-red-400">SELL</span>;
  }
  return <span className="rounded-md bg-panel-2 px-2 py-0.5 text-xs font-medium text-muted">Direction unknown</span>;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-line bg-navy/60 p-3.5">
      <p className="text-[11px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-base font-semibold ${tone ?? ''}`}>{value}</p>
    </div>
  );
}

export default function BiggestTrades({ result }: { result: AnalysisResult | null }) {
  if (!result) {
    return (
      <SectionCard
        icon={ArrowLeftRight}
        title="Biggest wallets & trades"
        subtitle="Largest holders and recent trades, each linked to its real Solscan page"
      >
        <EmptyState
          icon={ArrowLeftRight}
          title="No wallet data loaded yet"
          message="After analysis, the largest token holders (balances) and the largest recent trades on the most-liquid pool appear here. Buys and sells are only labelled from actual swap evidence."
        />
      </SectionCard>
    );
  }

  const { holders, tradesBlock, token } = result;
  const symbol = token.symbol?.toUpperCase() ?? 'tokens';
  const a = tradesBlock.activity;

  return (
    <SectionCard
      icon={ArrowLeftRight}
      title="Biggest wallets & trades"
      subtitle={`Holders are balances; trades are swaps on the most-liquid pool · last ${result.window}`}
    >
      {/* ---- Activity summary ---- */}
      <h3 className="text-sm font-semibold">Wallet activity in window</h3>
      {a ? (
        <>
          <p className="mt-2 text-sm leading-relaxed text-muted">{a.summary}</p>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Buy volume (sample)" value={formatCompactUsd(a.buyVolumeUsd)} tone="text-emerald-400" />
            <Stat label="Sell volume (sample)" value={formatCompactUsd(a.sellVolumeUsd)} tone="text-red-400" />
            <Stat
              label="Net flow (sample)"
              value={`${a.netVolumeUsd >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(a.netVolumeUsd))}`}
              tone={a.netVolumeUsd >= 0 ? 'text-emerald-400' : 'text-red-400'}
            />
            <Stat label="Trades sampled" value={formatCount(a.tradeCount)} />
            <Stat label="Buys / unique buyers" value={`${formatCount(a.buyCount)} / ${formatCount(a.uniqueBuyers)}`} />
            <Stat label="Sells / unique sellers" value={`${formatCount(a.sellCount)} / ${formatCount(a.uniqueSellers)}`} />
            <Stat label="Largest single buy" value={formatCompactUsd(a.largestBuyUsd)} />
            <Stat label="Largest single sell" value={formatCompactUsd(a.largestSellUsd)} />
          </div>
          {a.sampleFrom && a.sampleTo && (
            <p className="mt-2 text-xs text-muted/80">
              Sample covers {formatTimestamp(a.sampleFrom)} – {formatTimestamp(a.sampleTo)}
              {tradesBlock.poolName && <> on {tradesBlock.poolName}</>}.
            </p>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">{tradesBlock.note ?? 'Activity summary unavailable.'}</p>
      )}
      {a && tradesBlock.note && <p className="mt-2 text-xs text-amber-300/90">{tradesBlock.note}</p>}

      {/* ---- Largest trades ---- */}
      <h3 className="mt-6 text-sm font-semibold">Largest recent trades (most-liquid pool)</h3>
      {tradesBlock.trades.length > 0 ? (
        <ul className="mt-3 divide-y divide-line/70 rounded-xl border border-line bg-navy/40">
          {tradesBlock.trades.map((t, i) => (
            <li key={`${t.signature}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
              <DirectionBadge trade={t} />
              <span className="font-semibold">{formatCompactUsd(t.amountUsd)}</span>
              <span className="text-muted">{formatCompactAmount(t.amountToken)} {symbol}</span>
              {t.wallet && (
                <a href={solscanAccountUrl(t.wallet)} target="_blank" rel="noreferrer"
                   className="font-mono text-xs text-accent hover:underline">
                  {shortenAddress(t.wallet)}
                </a>
              )}
              <span className="text-xs text-muted">{formatTimestamp(t.timestamp)}</span>
              {t.signature && (
                <a href={solscanTxUrl(t.signature)} target="_blank" rel="noreferrer"
                   className="ml-auto inline-flex items-center gap-1 text-xs text-accent hover:underline">
                  Tx <ExternalLink size={11} />
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">
          {tradesBlock.status === 'empty'
            ? 'No trades in this pool were returned inside the selected window — an empty sample, not proof of zero activity chain-wide.'
            : 'Trade list unavailable right now.'}
        </p>
      )}
      <p className="mt-2 text-xs text-muted/80">
        Trades source: {tradesBlock.source} · fetched {formatFetchedAt(tradesBlock.fetchedAt)}.
        Buy/sell labels come from the provider’s swap classification; large transfers are never
        assumed to be buys or sells.
      </p>

      {/* ---- Largest holders ---- */}
      <h3 className="mt-6 text-sm font-semibold">
        Largest holders <span className="font-normal text-muted">(balances, not recent traders)</span>
      </h3>
      {holders.status === 'ok' ? (
        <>
          <ul className="mt-3 divide-y divide-line/70 rounded-xl border border-line bg-navy/40">
            {holders.holders.map((h) => {
              const linkAddress = h.owner ?? h.tokenAccount;
              return (
              <li key={`${h.rank}-${linkAddress ?? 'unknown'}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
                <span className="w-6 text-muted">#{h.rank}</span>
                {linkAddress ? (
                  <a
                    href={solscanAccountUrl(linkAddress)}
                    target="_blank" rel="noreferrer"
                    className="font-mono text-xs text-accent hover:underline"
                  >
                    {shortenAddress(linkAddress, 6)}
                  </a>
                ) : (
                  <span className="text-xs text-muted">Address unavailable</span>
                )}
                {!h.owner && h.tokenAccount && <span className="text-xs text-muted">(token account; owner unresolved)</span>}
                {h.label && (
                  <span className="rounded-md bg-panel-2 px-2 py-0.5 text-xs font-medium text-muted">
                    {h.label}
                  </span>
                )}
                {h.isLarge && (
                  <span className="rounded-md bg-violet/20 px-2 py-0.5 text-xs font-semibold text-violet">
                    Large holder ≥{holders.largeThresholdPct}% of supply
                  </span>
                )}
                <span className="ml-auto font-semibold">
                  {formatCompactAmount(h.balanceToken)} {symbol}
                </span>
                {h.valueUsd !== null && (
                  <span className="text-muted">≈ {formatCompactUsd(h.valueUsd)}</span>
                )}
                <span className="w-20 text-right text-muted">{formatSupplyPct(h.pctOfSupply)} supply</span>
              </li>
              );
            })}
          </ul>
          {holders.note && <p className="mt-2 text-xs text-amber-300/90">{holders.note}</p>}
        </>
      ) : (
        <p className="mt-2 rounded-xl border border-dashed border-line bg-navy/50 px-4 py-4 text-sm text-muted">
          {holders.note ?? 'Holder data unavailable right now.'}
        </p>
      )}
      <p className="mt-2 text-xs text-muted/80">
        Holders source: {holders.source}
        {holders.dataUpdatedAt && <> · data updated {formatFetchedAt(holders.dataUpdatedAt)}</>}
        {' '}· fetched {formatFetchedAt(holders.fetchedAt)}.
        “Large holder” means ≥{holders.largeThresholdPct}% of total supply — no wallet identities are guessed.
      </p>
    </SectionCard>
  );
}
