'use client';

import Header from '@/components/dashboard/Header';
import AnalyzerForm from '@/components/dashboard/AnalyzerForm';
import SourcesFooter from '@/components/dashboard/SourcesFooter';
import TokenOverview from '@/components/token/TokenOverview';
import WhyItMoved from '@/components/token/WhyItMoved';
import BiggestTrades from '@/components/token/BiggestTrades';
import PriceVolumeCharts from '@/components/charts/PriceVolumeCharts';
import WalletImpact from '@/components/wallet/WalletImpact';
import { useAnalysis } from '@/hooks/useAnalysis';

export default function Home() {
  const a = useAnalysis();
  return (
    <div className="min-h-screen bg-[radial-gradient(900px_420px_at_50%_-120px,rgba(91,140,255,.16),transparent_65%)]">
      <Header />
      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <section className="pb-8 pt-12 text-center sm:pt-16">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
            Solana token movement analyzer
          </p>
          <h1 className="mx-auto mt-3 max-w-2xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Every token move has a story.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            Discover why Solana tokens move, backed by live market data and on-chain evidence.
          </p>
        </section>

        <AnalyzerForm
          address={a.address}
          onAddressChange={a.setAddress}
          wallet={a.wallet}
          onWalletChange={a.setWallet}
          window={a.window}
          onWindowChange={a.setWindow}
          status={a.status}
          error={a.error}
          onAnalyze={a.analyze}
        />

        <div className="mt-6 grid gap-6">
          <TokenOverview result={a.result} window={a.window} />
          <PriceVolumeCharts result={a.result} window={a.window} />
          <WhyItMoved result={a.result} />
          <BiggestTrades result={a.result} />
          <WalletImpact result={a.result} window={a.window} />
          <SourcesFooter />
        </div>
      </main>
    </div>
  );
}
