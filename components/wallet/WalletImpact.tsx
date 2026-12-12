'use client';

import { ExternalLink, Info, Wallet } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';
import { shortenAddress, solscanAccountUrl } from '@/lib/solana/validate';
import {
  formatCompactAmount, formatCompactUsd, formatCount, formatFetchedAt,
  formatPct, formatPriceUsd,
} from '@/lib/format';
import type { AnalysisResult, TimeWindow } from '@/types';

function Stat({ label, value, tone, sub }: { label: string; value: string; tone?: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-navy/60 p-3.5">
      <p className="text-[11px] uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-base font-semibold ${tone ?? ''}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function signedUsd(v: number | null): string {
  if (v === null) return '—';
  return `${v >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(v))}`;
}

export default function WalletImpact({ result, window }: { result: AnalysisResult | null; window: TimeWindow }) {
  if (!result || !result.walletImpact) {
    return (
      <SectionCard
        icon={Wallet}
        title="Your wallet impact"
        subtitle="Optional — add a wallet address above to see what this move meant for you"
      >
        <EmptyState
          icon={Wallet}
          title="No wallet checked"
          message="Add a wallet address (read-only — never a private key or seed phrase) and Coin Peek checks whether it holds this token, what the holding is worth now, and — only when transaction history proves it — how its value changed over the selected window."
        />
      </SectionCard>
    );
  }

  const w = result.walletImpact;
  const symbol = result.token.symbol?.toUpperCase() ?? 'tokens';
  const h = w.historical;
  const tone = (v: number | null) => (v === null ? '' : v >= 0 ? 'text-emerald-400' : 'text-red-400');

  return (
    <SectionCard
      icon={Wallet}
      title="Your wallet impact"
      subtitle={`Read-only exposure to ${symbol} · last ${window}`}
    >
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Wallet</span>
        <a
          href={solscanAccountUrl(w.wallet)} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-1 font-mono text-accent hover:underline"
        >
          {shortenAddress(w.wallet, 6)} <ExternalLink size={13} />
        </a>
        {w.status === 'ok' && (
          <span className="rounded-md bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
            Holds {symbol}
          </span>
        )}
        {w.status === 'not-holding' && (
          <span className="rounded-md bg-panel-2 px-2 py-0.5 text-xs font-medium text-muted">
            Does not currently hold {symbol}
          </span>
        )}
        {w.status === 'invalid' && (
          <span className="rounded-md bg-red-400/15 px-2 py-0.5 text-xs font-semibold text-red-400">
            Invalid wallet address
          </span>
        )}
        {w.status === 'unavailable' && (
          <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-400">
            Holdings unavailable
          </span>
        )}
      </p>

      {w.note && <p className="mt-3 text-sm leading-relaxed text-muted">{w.note}</p>}

      {(w.status === 'ok' || w.status === 'not-holding') && (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat
            label={`Balance (${symbol})`}
            value={formatCompactAmount(w.balanceToken)}
            sub={w.decimals !== null ? `${w.decimals} decimals · ${formatCount(w.accountCount)} token account${w.accountCount === 1 ? '' : 's'}` : undefined}
          />
          <Stat label="Current value" value={formatCompactUsd(w.currentValueUsd)} sub={`at ${formatPriceUsd(w.currentPriceUsd)}`} />
          <Stat
            label={`Value ${window} ago`}
            value={h.status === 'proven-unchanged' || h.status === 'reconstructed'
              ? formatCompactUsd(h.valueAtWindowStartUsd) : 'Unavailable'}
            sub={h.balanceAtWindowStart !== null
              ? `${formatCompactAmount(h.balanceAtWindowStart)} ${symbol} at ${formatPriceUsd(w.windowStartPriceUsd)}`
              : undefined}
          />
          <Stat
            label={`Impact (${window})`}
            value={h.valueChangeUsd !== null ? signedUsd(h.valueChangeUsd) : 'Unavailable'}
            tone={tone(h.valueChangeUsd)}
            sub={h.valueChangePct !== null ? formatPct(h.valueChangePct) : undefined}
          />
        </div>
      )}

      {(h.status === 'proven-unchanged' || h.status === 'reconstructed') && (
        <div className="mt-4 rounded-xl border border-line bg-navy/60 p-4">
          <p className="text-sm font-semibold">
            {h.status === 'proven-unchanged' ? 'Balance proven unchanged' : 'Starting balance reconstructed'}
          </p>
          {h.method && <p className="mt-1 text-sm leading-relaxed text-muted">{h.method}</p>}
          {h.status === 'reconstructed' && (
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
              <Stat label="Balance change" value={`${(h.balanceChangeToken ?? 0) >= 0 ? '+' : '−'}${formatCompactAmount(Math.abs(h.balanceChangeToken ?? 0))} ${symbol}`} />
              <Stat label="Price effect" value={signedUsd(h.priceEffectUsd)} tone={tone(h.priceEffectUsd)} sub="on starting balance" />
              <Stat label="Balance effect" value={signedUsd(h.balanceEffectUsd)} tone={tone(h.balanceEffectUsd)} sub="net tokens added/removed at current price" />
            </div>
          )}
          {h.note && <p className="mt-2 text-xs leading-relaxed text-muted">{h.note}</p>}
        </div>
      )}

      {(h.status === 'unavailable' || h.status === 'not-applicable') && h.note && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-navy/60 p-4 text-sm leading-relaxed text-muted">
          <Info size={16} className="mt-0.5 shrink-0 text-accent" />
          <span>{h.note}</span>
        </p>
      )}

      {w.illustrative && (
        <div className="mt-3 rounded-xl border border-dashed border-amber-400/40 bg-amber-400/5 p-4">
          <p className="text-sm font-semibold text-amber-300">
            Illustrative price effect: {signedUsd(w.illustrative.valueChangeUsd)}
            {w.illustrative.valueChangePct !== null && ` (${formatPct(w.illustrative.valueChangePct)})`}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">{w.illustrative.label}</p>
        </div>
      )}

      {w.tokenAccounts.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Token accounts</h3>
          <ul className="mt-2 space-y-1.5">
            {w.tokenAccounts.map((a) => (
              <li key={a.address} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-navy/60 px-3 py-2 text-sm">
                <a href={solscanAccountUrl(a.address)} target="_blank" rel="noreferrer"
                   className="inline-flex items-center gap-1 font-mono text-accent hover:underline">
                  {shortenAddress(a.address, 6)} <ExternalLink size={12} />
                </a>
                <span className="text-muted">
                  {formatCompactAmount(a.balanceToken)} {symbol}
                  {a.program?.startsWith('Tokenz') ? ' · Token-2022' : ' · SPL Token'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs leading-relaxed text-muted/80">
        Methodology: current holdings are read from Solana RPC; historical impact is shown only when
        signature history proves the balance was unchanged, or the starting balance can be read from
        pre-transaction balances. Today&apos;s balance is never assumed to be the past balance, and no
        entry price or cost basis is invented. {w.priceMethod ?? ''} Source: {w.source} · fetched {formatFetchedAt(w.fetchedAt)}.
        Read-only analysis — no wallet connection, signing, private keys or seed phrases, ever.
      </p>
    </SectionCard>
  );
}
