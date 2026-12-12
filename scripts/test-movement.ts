/**
 * Fixture tests for the Phase 5 movement engine + fallback explanation.
 * Run: npm run test:movement
 *
 * ALL data below is synthetic test fixture data — this file is never
 * imported by the app and no fixture value is ever displayed to users.
 */
import { calculateMovement, type MovementInput } from '../lib/analysis/movement';
import { fallbackExplanation, INSUFFICIENT_SENTENCE } from '../lib/ai/explain';
import type { ChartPoint, LargeTrade } from '../types';

let failures = 0;
function check(name: string, cond: boolean) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures += 1;
}

let sig = 0;
function trade(direction: 'buy' | 'sell', usd: number, wallet: string): LargeTrade {
  sig += 1;
  return {
    signature: `fixture-sig-${sig}`,
    wallet,
    direction,
    amountToken: usd * 1000,
    amountUsd: usd,
    timestamp: new Date(Date.now() - sig * 60_000).toISOString(),
  };
}
function chart(priceStart: number, priceEnd: number, volFirst: number, volSecond: number): ChartPoint[] {
  const pts: ChartPoint[] = [];
  for (let i = 0; i < 24; i++) {
    pts.push({
      t: 1_700_000_000 + i * 3600,
      priceUsd: priceStart + ((priceEnd - priceStart) * i) / 23,
      volumeUsd: i < 12 ? volFirst : volSecond,
    });
  }
  return pts;
}
function input(over: Partial<MovementInput> & { sampledTrades: LargeTrade[] }): MovementInput {
  const sampled = over.sampledTrades;
  const buys = sampled.filter((t) => t.direction === 'buy');
  const sells = sampled.filter((t) => t.direction === 'sell');
  const sum = (ts: LargeTrade[]) => ts.reduce((a, t) => a + (t.amountUsd ?? 0), 0);
  return {
    window: '24h',
    market: {
      priceUsd: 1, priceChangePct: 2, volumeUsd: 100_000, volume24hUsd: 200_000,
      marketCapUsd: 10_000_000, fdvUsd: null, liquidityUsd: 500_000,
      source: 'fixture', fetchedAt: new Date().toISOString(),
    },
    topPool: { address: 'fixturepool', name: 'FIX/SOL', dex: 'fixturedex', reserveUsd: 500_000, buys: buys.length, sells: sells.length },
    chart: chart(1, 1.02, 1000, 1100),
    tradesBlock: {
      status: sampled.length ? 'ok' : 'empty',
      trades: [...sampled].sort((a, b) => (b.amountUsd ?? 0) - (a.amountUsd ?? 0)).slice(0, 10),
      activity: sampled.length ? {
        tradeCount: sampled.length, buyCount: buys.length, sellCount: sells.length, unknownCount: 0,
        buyVolumeUsd: sum(buys), sellVolumeUsd: sum(sells), netVolumeUsd: sum(buys) - sum(sells),
        uniqueBuyers: new Set(buys.map((t) => t.wallet)).size,
        uniqueSellers: new Set(sells.map((t) => t.wallet)).size,
        largestBuyUsd: buys.length ? Math.max(...buys.map((t) => t.amountUsd ?? 0)) : null,
        largestSellUsd: sells.length ? Math.max(...sells.map((t) => t.amountUsd ?? 0)) : null,
        truncated: false, sampleFrom: null, sampleTo: null, summary: 'fixture',
      } : null,
      poolName: 'FIX/SOL', source: 'fixture', fetchedAt: new Date().toISOString(), note: null,
    },
    holders: {
      status: 'ok',
      holders: [1, 2, 3].map((rank) => ({
        rank, tokenAccount: null, owner: `fixturewallet${rank}`, balanceToken: 1000,
        pctOfSupply: [8, 5, 3][rank - 1], valueUsd: null, label: null, isLarge: true,
      })),
      totalSupply: null, largeThresholdPct: 1, source: 'fixture',
      fetchedAt: new Date().toISOString(), dataUpdatedAt: null, note: null,
    },
    ...over,
  };
}
const ids = (r: ReturnType<typeof calculateMovement>) => r.classifications.map((c) => c.id);

// 1. Strong buying: 30 buys $100 vs 10 sells $50 -> net ratio 0.43
{
  const sampled = [
    ...Array.from({ length: 30 }, (_, i) => trade('buy', 100, `buyer${i % 10}`)),
    ...Array.from({ length: 10 }, (_, i) => trade('sell', 50, `seller${i % 5}`)),
  ];
  const r = calculateMovement(input({ sampledTrades: sampled }));
  check('strong buying classified', ids(r).includes('strong-buying-pressure'));
  check('net pressure math', r.calculations.netPressureUsd === 2500);
  check('confidence High with full evidence', r.confidence.level === 'High');
}

// 2. Strong selling mirror
{
  const sampled = [
    ...Array.from({ length: 10 }, (_, i) => trade('buy', 50, `buyer${i % 5}`)),
    ...Array.from({ length: 30 }, (_, i) => trade('sell', 100, `seller${i % 10}`)),
  ];
  const r = calculateMovement(input({
    sampledTrades: sampled,
    market: { ...input({ sampledTrades: [] }).market, priceChangePct: -6 },
  }));
  check('strong selling classified', ids(r).includes('strong-selling-pressure'));
}

// 3. Whale accumulation: one wallet net-buys $5,000 of $15,000 sampled (33%)
{
  const sampled = [
    trade('buy', 5000, 'bigwallet'),
    ...Array.from({ length: 20 }, (_, i) => trade('buy', 250, `buyer${i}`)),
    ...Array.from({ length: 20 }, (_, i) => trade('sell', 250, `seller${i}`)),
  ];
  const r = calculateMovement(input({ sampledTrades: sampled }));
  check('whale accumulation classified', ids(r).includes('whale-accumulation'));
  check('largest net buyer identified', r.calculations.largestNetBuyer?.wallet === 'bigwallet');
  check('significant trades counted (>=5% of sampled)', (r.calculations.significantTradeCount ?? 0) >= 1);
}

// 4. Low-volume price movement: +8% price, chart volume halves
{
  const sampled = [
    ...Array.from({ length: 15 }, (_, i) => trade('buy', 100, `buyer${i}`)),
    ...Array.from({ length: 15 }, (_, i) => trade('sell', 95, `seller${i}`)),
  ];
  const base = input({ sampledTrades: sampled });
  const r = calculateMovement({
    ...base,
    market: { ...base.market, priceChangePct: 8 },
    chart: chart(1, 1.08, 2000, 1000),
  });
  check('low-volume movement classified', ids(r).includes('low-volume-price-movement'));
  check('volume change computed -50%', Math.abs((r.calculations.volumeChangePct ?? 0) + 50) < 0.01);
}

// 5. High-volume breakout: +9% price, chart volume +100%
{
  const sampled = [
    ...Array.from({ length: 20 }, (_, i) => trade('buy', 150, `buyer${i}`)),
    ...Array.from({ length: 20 }, (_, i) => trade('sell', 100, `seller${i}`)),
  ];
  const base = input({ sampledTrades: sampled });
  const r = calculateMovement({
    ...base,
    market: { ...base.market, priceChangePct: 9 },
    chart: chart(1, 1.09, 1000, 2000),
  });
  check('high-volume breakout classified', ids(r).includes('high-volume-breakout'));
}

// 6. Insufficient evidence: 3 trades only + fallback sentence
{
  const sampled = [trade('buy', 10, 'a'), trade('sell', 5, 'b'), trade('buy', 7, 'c')];
  const inp = input({ sampledTrades: sampled });
  const r = calculateMovement(inp);
  check('insufficient evidence classified', ids(r).includes('insufficient-evidence'));
  check('confidence Low', r.confidence.level === 'Low');
  const sections = fallbackExplanation(
    {
      token: { address: 'fixture', name: 'Fixture', symbol: 'FIX', logoUrl: null },
      window: '24h', market: inp.market, topPool: inp.topPool,
      tradesBlock: inp.tradesBlock, holders: inp.holders,
    },
    r,
  );
  check('fallback includes exact insufficient sentence', sections.uncertain.includes(INSUFFICIENT_SENTENCE));
  check('fallback has all A-E sections', Object.values(sections).every((s) => s.length > 10));
}

// 7. Truncated sample disclosed + confidence reduced
{
  const sampled = [
    ...Array.from({ length: 30 }, (_, i) => trade('buy', 100, `buyer${i % 10}`)),
    ...Array.from({ length: 10 }, (_, i) => trade('sell', 50, `seller${i % 5}`)),
  ];
  const inp = input({ sampledTrades: sampled });
  inp.tradesBlock.activity!.truncated = true;
  const r = calculateMovement(inp);
  check('truncation flagged in calculations', r.calculations.sampleTruncated === true);
  check('truncation in insufficient reasons', r.insufficientReasons.some((x) => x.includes('truncated')));
  check('confidence not High when truncated+holders ok', r.confidence.score < r.confidence.maxScore);
}

// 8. Missing price change -> insufficient, nulls stay null
{
  const sampled = Array.from({ length: 30 }, (_, i) => trade('buy', 100, `buyer${i}`));
  const base = input({ sampledTrades: sampled });
  const r = calculateMovement({
    ...base,
    market: { ...base.market, priceChangePct: null },
    chart: [],
  });
  check('no price change -> insufficient', ids(r).includes('insufficient-evidence'));
  check('volume change null without chart', r.calculations.volumeChangePct === null);
}

// 9. Tiny sampled volume -> insufficient even with many trades
{
  const sampled = [
    ...Array.from({ length: 15 }, (_, i) => trade('buy', 0.01, `buyer${i}`)),
    ...Array.from({ length: 15 }, (_, i) => trade('sell', 0.02, `seller${i}`)),
  ];
  const r = calculateMovement(input({ sampledTrades: sampled }));
  check('tiny sampled volume -> insufficient', ids(r).includes('insufficient-evidence'));
  check('tiny volume confidence Low', r.confidence.level === 'Low');
}

console.log(failures === 0 ? '\nAll movement tests passed.' : `\n${failures} test(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
