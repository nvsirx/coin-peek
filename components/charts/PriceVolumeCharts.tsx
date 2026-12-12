import { BarChart3 } from 'lucide-react';
import SectionCard from '@/components/dashboard/SectionCard';
import type { TimeWindow } from '@/types';

/** Chart shell with grid only — real series arrive with CoinGecko in Phase 3. */
function ChartShell({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-line bg-navy/60 p-4">
      <p className="mb-3 text-sm font-medium">{label}</p>
      <div className="relative h-40 overflow-hidden rounded-lg">
        <svg className="h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 40" aria-hidden>
          {[8, 16, 24, 32].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="#1e2a4a" strokeWidth="0.4" />
          ))}
          {[20, 40, 60, 80].map((x) => (
            <line key={x} x1={x} x2={x} y1="0" y2="40" stroke="#16203c" strokeWidth="0.4" />
          ))}
        </svg>
        <p className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted">
          Chart appears once live data is connected
        </p>
      </div>
    </div>
  );
}

export default function PriceVolumeCharts({ window }: { window: TimeWindow }) {
  return (
    <SectionCard icon={BarChart3} title="Price & volume" subtitle={`Selected window: last ${window}`}>
      <div className="grid gap-4 md:grid-cols-2">
        <ChartShell label="Price (USD)" />
        <ChartShell label="Trading volume (USD)" />
      </div>
    </SectionCard>
  );
}
