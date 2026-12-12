'use client';

import { ExternalLink, Sparkles } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';
import { formatCompactUsd, formatCount, formatFetchedAt, formatPct } from '@/lib/format';
import { THRESHOLDS } from '@/lib/analysis/movement';
import type { AnalysisResult } from '@/types';

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-line bg-navy/60 p-3.5">
      <p className="text-[11px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-base font-semibold ${tone ?? ''}`}>{value}</p>
    </div>
  );
}

const SECTIONS = [
  ['whatHappened', 'What happened'],
  ['evidence', 'Evidence'],
  ['walletActivity', 'Wallet & trading activity'],
  ['uncertain', 'What remains uncertain'],
  ['watchNext', 'What to watch next'],
] as const;

export default function WhyItMoved({ result }: { result: AnalysisResult | null }) {
  if (!result) {
    return (
      <SectionCard
        icon={Sparkles}
        title="Why it moved"
        subtitle="Evidence-backed explanation — confirmed observations separated from uncertainty"
      >
        <EmptyState
          icon={Sparkles}
          title="Explanation will appear here"
          message="After analysis, Coin Peek calculates price, volume, buy/sell pressure, large-wallet activity and holder concentration, then explains the move from that evidence only. If the evidence is insufficient, it says so plainly."
        />
      </SectionCard>
    );
  }

  const m = result.movement;
  const c = m.calculations;
  const confTone = m.confidence.level === 'High'
    ? 'bg-emerald-400/15 text-emerald-400'
    : m.confidence.level === 'Medium'
      ? 'bg-amber-400/15 text-amber-300'
      : 'bg-red-400/15 text-red-300';

  return (
    <SectionCard
      icon={Sparkles}
      title="Why it moved"
      subtitle={`${m.explanation.label} · last ${result.window} · confidence reflects evidence completeness, not a probability`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {m.classifications.map((cl) => (
          <span
            key={cl.id}
            title={cl.reason}
            className="rounded-full bg-violet/20 px-3 py-1 text-xs font-semibold text-violet"
          >
            {cl.label}
          </span>
        ))}
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${confTone}`}>
          Confidence: {m.confidence.level} ({m.confidence.score}/{m.confidence.maxScore} evidence)
        </span>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-muted">
        {m.classifications.map((cl) => (
          <li key={cl.id}><span className="font-medium text-white">{cl.label}:</span> {cl.reason}</li>
        ))}
      </ul>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label={`Price change (${result.window})`}
          value={formatPct(c.priceChangePct ?? c.chartPriceChangePct)}
          tone={(c.priceChangePct ?? c.chartPriceChangePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}
        />
        <Stat label="Volume change (chart)" value={formatPct(c.volumeChangePct)} />
        <Stat
          label="Net flow (sample)"
          value={c.netPressureUsd === null ? '—'
            : `${c.netPressureUsd >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(c.netPressureUsd))}`}
          tone={(c.netPressureUsd ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}
        />
        <Stat
          label="Net ratio"
          value={c.netRatio === null ? '—' : `${(c.netRatio * 100).toFixed(0)}% of sampled volume`}
        />
        <Stat label="Buys / sells" value={`${formatCount(c.buyCount)} / ${formatCount(c.sellCount)}`} />
        <Stat label="Unique buyers / sellers" value={`${formatCount(c.uniqueBuyers)} / ${formatCount(c.uniqueSellers)}`} />
        <Stat label="Significant trades" value={formatCount(c.significantTradeCount)} />
        <Stat
          label="Top-10 holder share"
          value={c.top10HolderPct === null ? 'Unavailable' : `${c.top10HolderPct.toFixed(2)}%`}
        />
      </div>
      {c.volumeChangeMethod && (
        <p className="mt-2 text-xs text-muted/80">Volume change method: {c.volumeChangeMethod}.</p>
      )}

      <div className="mt-5 space-y-4">
        {SECTIONS.map(([key, label]) => (
          <div key={key}>
            <h3 className="text-sm font-semibold">{label}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">{m.explanation.sections[key]}</p>
          </div>
        ))}
      </div>

      {m.insufficientReasons.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3">
          <p className="text-sm font-medium text-amber-200">Evidence limits</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-amber-100/90">
            {m.insufficientReasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      )}

      <h3 className="mt-5 text-sm font-semibold">Supporting evidence</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {m.evidenceLinks.map((l) => (
          <li key={l.url}>
            <a
              href={l.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-navy/60 px-3 py-1.5 text-xs text-accent transition hover:border-accent/60"
            >
              {l.label} <ExternalLink size={11} />
            </a>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-xs leading-relaxed text-muted/80">
        Confidence basis: {m.confidence.reasons.join(' ')}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted/80">
        Thresholds: strong pressure = net flow ≥{THRESHOLDS.strongPressureNetRatio * 100}% of sampled
        volume across ≥{THRESHOLDS.strongPressureMinTrades} trades; whale labels = one wallet net flow
        ≥{THRESHOLDS.whaleSharePct}% of sampled volume and ≥{formatCompactUsd(THRESHOLDS.whaleMinNetUsd)};
        significant trade = ≥{THRESHOLDS.significantShare * 100}% of sampled volume;
        insufficient evidence = fewer than {THRESHOLDS.minTradesForEvidence} sampled trades or no price change.
      </p>
      <p className="mt-1 text-xs text-muted/80">
        Data freshness: market fetched {formatFetchedAt(m.freshness.marketFetchedAt)} · trades fetched{' '}
        {formatFetchedAt(m.freshness.tradesFetchedAt)} · holders fetched {formatFetchedAt(m.freshness.holdersFetchedAt)}
        {m.freshness.holdersDataUpdatedAt && <> (holder data updated {formatFetchedAt(m.freshness.holdersDataUpdatedAt)})</>}.
        Sources: {result.market.source}; holders: {result.holders.source}.
      </p>
    </SectionCard>
  );
}
