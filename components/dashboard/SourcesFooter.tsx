import { Database, ExternalLink, ShieldCheck } from 'lucide-react';

const SOURCES = [
  { name: 'CoinGecko API', role: 'Price, volume, market cap (primary market data)', href: 'https://www.coingecko.com/en/api' },
  { name: 'Solana RPC', role: 'On-chain transactions and wallet balances', href: 'https://solana.com/docs/rpc' },
  { name: 'Solscan', role: 'Independent verification for every wallet and transaction', href: 'https://solscan.io' },
];

export default function SourcesFooter() {
  return (
    <footer id="sources" className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-violet/15 text-violet ring-1 ring-violet/30">
          <Database size={17} />
        </span>
        <h2 className="font-semibold tracking-tight">Data sources & verification</h2>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-3">
        {SOURCES.map((s) => (
          <li key={s.name} className="rounded-xl border border-line bg-navy/60 p-4">
            <a href={s.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">
              {s.name} <ExternalLink size={13} />
            </a>
            <p className="mt-1 text-sm leading-relaxed text-muted">{s.role}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm font-medium text-white">
        Data by CoinGecko API
        <span className="font-normal text-muted">
          {' '}— market and onchain data via CoinGecko (GeckoTerminal onchain fallback when no API key is configured);
          Solana RPC for wallet holdings. Every block labels its actual source.
        </span>
      </p>
      <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-muted">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-400" />
        Every metric shows its source and fetch time. Unavailable data is labelled as unavailable — never shown as zero,
        and never filled in with invented numbers. Coin Peek is an analysis tool, not financial advice.
      </p>
    </footer>
  );
}
