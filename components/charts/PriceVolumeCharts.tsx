import { BarChart3 } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import EmptyState from '@/components/dashboard/EmptyState';
import { formatCompactUsd, formatPriceUsd, formatTime } from '@/lib/format';
import type { AnalysisResult, ChartPoint, TimeWindow } from '@/types';

const W = 600;
const H = 180;
const PAD = 8;

function PriceChart({ points }: { points: ChartPoint[] }) {
  const prices = points.map((p) => p.priceUsd);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || max * 0.01 || 1;
  const x = (i: number) => PAD + (i / Math.max(points.length - 1, 1)) * (W - PAD * 2);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);
  const line = points.map((p, i) => `${x(i)},${y(p.priceUsd)}`).join(' ');
  const rising = prices[prices.length - 1] >= prices[0];
  const stroke = rising ? '#34d399' : '#f87171';
  return (
    <div className="rounded-xl border border-line bg-navy/60 p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Price (USD)</p>
        <p className="text-xs text-muted">High {formatPriceUsd(max)} · Low {formatPriceUsd(min)}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label="Price chart">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="#1e2a4a" strokeWidth="1" />
        ))}
        <polygon points={`${PAD},${H - PAD} ${line} ${W - PAD},${H - PAD}`} fill={stroke} opacity="0.12" />
        <polyline points={line} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>{formatTime(points[0].t)}</span>
        <span>{formatTime(points[points.length - 1].t)}</span>
      </div>
    </div>
  );
}

function VolumeChart({ points }: { points: ChartPoint[] }) {
  const vols = points.map((p) => p.volumeUsd ?? 0);
  const max = Math.max(...vols);
  const barW = (W - PAD * 2) / points.length;
  return (
    <div className="rounded-xl border border-line bg-navy/60 p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Trading volume (USD)</p>
        <p className="text-xs text-muted">Peak {formatCompactUsd(max || null)}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label="Volume chart">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="#1e2a4a" strokeWidth="1" />
        ))}
        {points.map((p, i) => {
          const h = max > 0 ? ((p.volumeUsd ?? 0) / max) * (H - PAD * 2) : 0;
          return (
            <rect
              key={p.t}
              x={PAD + i * barW + 0.5}
              y={H - PAD - h}
              width={Math.max(barW - 1, 1)}
              height={h}
              fill="#5b8cff"
              opacity="0.75"
            />
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>{formatTime(points[0].t)}</span>
        <span>{formatTime(points[points.length - 1].t)}</span>
      </div>
    </div>
  );
}

interface Props {
  result: AnalysisResult | null;
  window: TimeWindow;
}

export default function PriceVolumeCharts({ result, window }: Props) {
  const points = result?.chart ?? [];
  return (
    <SectionCard
      icon={BarChart3}
      title="Price & volume"
      subtitle={result?.topPool?.name
        ? `Most-liquid pool (${result.topPool.name}) · last ${result.window}`
        : `Selected window: last ${window}`}
    >
      {points.length >= 2 ? (
        <div className="grid gap-4 md:grid-cols-2">
          <PriceChart points={points} />
          <VolumeChart points={points} />
        </div>
      ) : (
        <EmptyState
          icon={BarChart3}
          title={result ? 'No chart data for this window' : 'Charts appear after analysis'}
          message={result
            ? 'The provider returned no OHLCV series for this pool and window. The metrics above still stand; nothing is drawn from invented points.'
            : 'Real price and volume series from the token’s most-liquid pool will be charted here.'}
        />
      )}
    </SectionCard>
  );
}
