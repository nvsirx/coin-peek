import { Coins } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';
import { shortenAddress, solscanAccountUrl } from '@/lib/solana/validate';
import type { AnalysisStatus } from '@/hooks/useAnalysis';
import type { TimeWindow } from '@/types';

const METRICS = ['Current price', 'Price change', 'Trading volume', 'Market cap', 'Liquidity'];

interface Props {
  status: AnalysisStatus;
  analyzedAddress: string | null;
  window: TimeWindow;
}

export default function TokenOverview({ status, analyzedAddress, window }: Props) {
  return (
    <SectionCard icon={Coins} title="Token overview" subtitle={`Live market data · last ${window} · source: CoinGecko`}>
      {status === 'awaiting-data' && analyzedAddress ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Address accepted:{' '}
            <a className="font-mono text-accent hover:underline" href={solscanAccountUrl(analyzedAddress)} target="_blank" rel="noreferrer">
              {shortenAddress(analyzedAddress, 6)}
            </a>{' '}
            — view on Solscan. Live CoinGecko data connects in Phase 3; nothing below is estimated or invented.
          </p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {METRICS.map((m) => (
              <div key={m} className="rounded-xl border border-line bg-navy/60 p-4">
                <p className="text-xs uppercase tracking-wide text-muted">{m}</p>
                <p className="mt-1.5 text-lg font-semibold text-muted">—</p>
                <p className="text-xs text-muted/80">Not connected yet</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={Coins}
          title="No token analyzed yet"
          message="Paste a Solana token contract address above and press Analyze. Price, volume, market cap and liquidity will appear here from CoinGecko."
        />
      )}
    </SectionCard>
  );
}
