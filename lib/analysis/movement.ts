/**
 * Movement calculation engine — Phase 5. Pure and testable.
 *
 * Everything here is computed ONLY from data already retrieved in
 * Phases 3/4 (market, chart OHLCV, sampled pool trades, holders).
 * Missing inputs produce nulls and "insufficient evidence", never
 * invented values. Pool selection (Phase 3) uses ONE most-liquid pool
 * where the token is the base token, so pool volume is never
 * double-counted across pools; token-wide 24h volume is reported
 * separately and labelled as such.
 */
import type {
  ChartPoint, EvidenceConfidence, HoldersBlock, LargeTrade, MarketData,
  MovementCalculations, MovementClassification, TimeWindow, TopPool,
  TradesBlock, WalletNetActivity,
} from '../../types';
import { formatCompactUsd, formatPct } from '../format';

/** Classification thresholds — stated in the UI footnote, never hidden. */
export const THRESHOLDS = {
  /** Net ratio |net|/(buy+sell) at/above this = strong pressure. */
  strongPressureNetRatio: 0.2,
  strongPressureMinTrades: 20,
  /** |price change| at/above this + volume surge = high-volume breakout. */
  breakoutPricePct: 5,
  breakoutVolumeChangePct: 50,
  /** |price change| at/above this on falling volume = low-volume move. */
  lowVolumePricePct: 3,
  /** Single-wallet net flow share of sampled volume for whale labels. */
  whaleSharePct: 10,
  whaleMinNetUsd: 1000,
  /** Below this many sampled trades, evidence is insufficient. */
  minTradesForEvidence: 10,
  /** Below this sampled buy+sell USD volume, activity is too small to characterise. */
  minSampledVolumeUsd: 100,
  /** Strong-pressure labels also need at least this sampled USD volume. */
  strongPressureMinSampledUsd: 500,
  /** A trade at/above this share of sampled volume is "significant". */
  significantShare: 0.05,
} as const;

export interface MovementInput {
  window: TimeWindow;
  market: MarketData;
  topPool: TopPool | null;
  chart: ChartPoint[];
  tradesBlock: TradesBlock;
  /** Full retrieved trade sample for the window (not just top 10). */
  sampledTrades: LargeTrade[];
  holders: HoldersBlock;
}

export interface MovementResult {
  calculations: MovementCalculations;
  classifications: MovementClassification[];
  confidence: EvidenceConfidence;
  insufficientReasons: string[];
}

function chartPriceChangePct(chart: ChartPoint[]): number | null {
  if (chart.length < 2) return null;
  const first = chart[0].priceUsd;
  const last = chart[chart.length - 1].priceUsd;
  if (!(first > 0) || !(last > 0)) return null;
  return ((last - first) / first) * 100;
}

/** Second-half vs first-half OHLCV volume. Null when the series is too short. */
function volumeChange(chart: ChartPoint[]): { pct: number | null; method: string | null } {
  const vols = chart.map((c) => c.volumeUsd).filter((v): v is number => v !== null && v >= 0);
  if (vols.length < 4 || vols.length < chart.length / 2) return { pct: null, method: null };
  const mid = Math.floor(vols.length / 2);
  const first = vols.slice(0, mid).reduce((a, b) => a + b, 0);
  const second = vols.slice(mid).reduce((a, b) => a + b, 0);
  if (!(first > 0)) return { pct: null, method: null };
  return {
    pct: ((second - first) / first) * 100,
    method: `second-half vs first-half volume across ${vols.length} chart candles in the window`,
  };
}

function walletNetActivity(sampled: LargeTrade[], sampledVolume: number): {
  buyer: WalletNetActivity | null; seller: WalletNetActivity | null;
} {
  const byWallet = new Map<string, { buy: number; sell: number; count: number }>();
  for (const t of sampled) {
    if (!t.wallet || t.amountUsd === null || !t.direction) continue;
    const e = byWallet.get(t.wallet) ?? { buy: 0, sell: 0, count: 0 };
    if (t.direction === 'buy') e.buy += t.amountUsd; else e.sell += t.amountUsd;
    e.count += 1;
    byWallet.set(t.wallet, e);
  }
  let buyer: WalletNetActivity | null = null;
  let seller: WalletNetActivity | null = null;
  for (const [wallet, e] of byWallet) {
    const net = e.buy - e.sell;
    const entry: WalletNetActivity = {
      wallet, netUsd: net, buyUsd: e.buy, sellUsd: e.sell, tradeCount: e.count,
      shareOfSampledVolumePct: sampledVolume > 0 ? (Math.abs(net) / sampledVolume) * 100 : 0,
    };
    if (net > 0 && (!buyer || net > buyer.netUsd)) buyer = entry;
    if (net < 0 && (!seller || net < seller.netUsd)) seller = entry;
  }
  return { buyer, seller };
}

export function calculateMovement(input: MovementInput): MovementResult {
  const { market, chart, tradesBlock, sampledTrades, holders } = input;
  const activity = tradesBlock.activity;
  const sampled = sampledTrades.length > 0 ? sampledTrades : tradesBlock.trades;

  const buys = sampled.filter((t) => t.direction === 'buy');
  const sells = sampled.filter((t) => t.direction === 'sell');
  const sumUsd = (ts: LargeTrade[]) => ts.reduce((a, t) => a + (t.amountUsd ?? 0), 0);
  // Prefer the Phase 4 activity aggregates (computed over the full sample);
  // fall back to computing from whatever trades we were given.
  const buyVolumeUsd = activity?.buyVolumeUsd ?? (sampled.length ? sumUsd(buys) : null);
  const sellVolumeUsd = activity?.sellVolumeUsd ?? (sampled.length ? sumUsd(sells) : null);
  const sampledVolume = (buyVolumeUsd ?? 0) + (sellVolumeUsd ?? 0);
  const netPressureUsd = buyVolumeUsd !== null && sellVolumeUsd !== null
    ? buyVolumeUsd - sellVolumeUsd : null;
  const netRatio = netPressureUsd !== null && sampledVolume > 0
    ? Math.abs(netPressureUsd) / sampledVolume : null;
  const tradeCount = activity?.tradeCount ?? sampled.length;

  const largestOf = (ts: LargeTrade[]): LargeTrade | null =>
    ts.length ? [...ts].sort((a, b) => (b.amountUsd ?? -1) - (a.amountUsd ?? -1))[0] : null;
  const significantThresholdUsd = sampledVolume > 0
    ? sampledVolume * THRESHOLDS.significantShare : null;
  const significantTradeCount = significantThresholdUsd !== null && sampled.length
    ? sampled.filter((t) => (t.amountUsd ?? 0) >= significantThresholdUsd).length : null;

  const { buyer, seller } = walletNetActivity(sampled, sampledVolume);
  const vc = volumeChange(chart);
  const holderPcts = holders.status === 'ok'
    ? holders.holders.map((h) => h.pctOfSupply).filter((v): v is number => v !== null)
    : [];

  const calculations: MovementCalculations = {
    priceChangePct: market.priceChangePct,
    chartPriceChangePct: chartPriceChangePct(chart),
    volumeChangePct: vc.pct,
    volumeChangeMethod: vc.method,
    poolVolumeUsd: market.volumeUsd,
    volume24hUsd: market.volume24hUsd,
    liquidityUsd: market.liquidityUsd,
    buyCount: activity?.buyCount ?? (sampled.length ? buys.length : null),
    sellCount: activity?.sellCount ?? (sampled.length ? sells.length : null),
    buyVolumeUsd,
    sellVolumeUsd,
    netPressureUsd,
    netRatio,
    uniqueBuyers: activity?.uniqueBuyers ?? (sampled.length
      ? new Set(buys.map((t) => t.wallet).filter(Boolean)).size : null),
    uniqueSellers: activity?.uniqueSellers ?? (sampled.length
      ? new Set(sells.map((t) => t.wallet).filter(Boolean)).size : null),
    sampledTradeCount: tradeCount,
    sampleTruncated: activity?.truncated ?? false,
    significantThresholdUsd,
    significantTradeCount,
    largestBuy: largestOf(buys),
    largestSell: largestOf(sells),
    largestNetBuyer: buyer,
    largestNetSeller: seller,
    topHolderPct: holderPcts.length ? Math.max(...holderPcts) : null,
    top10HolderPct: holderPcts.length
      ? holderPcts.slice(0, 10).reduce((a, b) => a + b, 0) : null,
    holderCountReported: holders.status === 'ok' ? holders.holders.length : 0,
  };

  const pricePct = calculations.priceChangePct ?? calculations.chartPriceChangePct;
  const insufficientReasons: string[] = [];
  if (pricePct === null) {
    insufficientReasons.push('No window price change is available (the most-liquid pool may quote this token as the pair side, or the pool is too new).');
  }
  if (tradesBlock.status !== 'ok') {
    insufficientReasons.push(tradesBlock.status === 'empty'
      ? 'No trades were returned on the most-liquid pool inside this window — low activity, a new pool, or trading happening on other pools.'
      : 'Recent trades could not be retrieved, so trading activity cannot be assessed.');
  } else if (tradeCount < THRESHOLDS.minTradesForEvidence) {
    insufficientReasons.push(`Only ${tradeCount} trades were sampled in this window (minimum ${THRESHOLDS.minTradesForEvidence} for a supported reading).`);
  }
  if (calculations.sampleTruncated) {
    insufficientReasons.push('The trade sample is truncated by the provider cap and does not cover the full window.');
  }
  if (holders.status !== 'ok') {
    insufficientReasons.push('Holder concentration is unavailable from both CoinGecko top holders and Solana RPC right now.');
  }
  if (tradesBlock.status === 'ok' && sampledVolume < THRESHOLDS.minSampledVolumeUsd) {
    insufficientReasons.push(`Sampled trading volume is only ${formatCompactUsd(sampledVolume)} — too small to characterise pressure reliably (new or illiquid token).`);
  }
  if (market.liquidityUsd !== null && market.liquidityUsd < 1000) {
    insufficientReasons.push(`Reported liquidity is very low (${formatCompactUsd(market.liquidityUsd)}), so small trades can move the price a lot.`);
  }

  const classifications = classify(calculations, pricePct, tradeCount, tradesBlock.status, sampledVolume);
  const confidence = scoreConfidence(input, calculations, pricePct, tradeCount);
  return { calculations, classifications, confidence, insufficientReasons };
}

function classify(
  c: MovementCalculations,
  pricePct: number | null,
  tradeCount: number,
  tradesStatus: TradesBlock['status'],
  sampledVolume: number,
): MovementClassification[] {
  const T = THRESHOLDS;
  if (pricePct === null || tradesStatus !== 'ok' || tradeCount < T.minTradesForEvidence
      || sampledVolume < T.minSampledVolumeUsd) {
    return [{
      id: 'insufficient-evidence',
      label: 'Insufficient evidence',
      reason: pricePct === null
        ? 'No reliable window price change was retrieved, so the movement itself cannot be characterised.'
        : sampledVolume < T.minSampledVolumeUsd
          ? `Sampled trading volume is only ${formatCompactUsd(sampledVolume)} (minimum ${formatCompactUsd(T.minSampledVolumeUsd)}), so no pressure reading is supported.`
          : `Only ${tradeCount} sampled trades in the window (minimum ${T.minTradesForEvidence}), so no pressure reading is supported.`,
    }];
  }
  const out: MovementClassification[] = [];
  if (c.netRatio !== null && c.netPressureUsd !== null
      && c.netRatio >= T.strongPressureNetRatio && tradeCount >= T.strongPressureMinTrades
      && sampledVolume >= T.strongPressureMinSampledUsd) {
    const buying = c.netPressureUsd > 0;
    out.push({
      id: buying ? 'strong-buying-pressure' : 'strong-selling-pressure',
      label: buying ? 'Strong buying pressure' : 'Strong selling pressure',
      reason: `Net ${buying ? 'buying' : 'selling'} of ${formatCompactUsd(Math.abs(c.netPressureUsd))} is ${(c.netRatio * 100).toFixed(0)}% of sampled volume (threshold ${T.strongPressureNetRatio * 100}%) across ${tradeCount} trades.`,
    });
  }
  if (Math.abs(pricePct) >= T.breakoutPricePct
      && c.volumeChangePct !== null && c.volumeChangePct >= T.breakoutVolumeChangePct) {
    out.push({
      id: 'high-volume-breakout',
      label: 'High-volume breakout',
      reason: `Price moved ${formatPct(pricePct)} while chart volume rose ${formatPct(c.volumeChangePct)} (${c.volumeChangeMethod}).`,
    });
  }
  if (Math.abs(pricePct) >= T.lowVolumePricePct
      && c.volumeChangePct !== null && c.volumeChangePct < 0) {
    out.push({
      id: 'low-volume-price-movement',
      label: 'Low-volume price movement',
      reason: `Price moved ${formatPct(pricePct)} while chart volume fell ${formatPct(c.volumeChangePct)} (${c.volumeChangeMethod}) — moves on thinning volume are easier to reverse.`,
    });
  }
  const whale = (w: WalletNetActivity | null, kind: 'accumulation' | 'distribution') => {
    if (w && w.shareOfSampledVolumePct >= T.whaleSharePct && Math.abs(w.netUsd) >= T.whaleMinNetUsd) {
      out.push({
        id: kind === 'accumulation' ? 'whale-accumulation' : 'whale-distribution',
        label: kind === 'accumulation' ? 'Whale accumulation' : 'Whale distribution',
        reason: `One wallet net-${kind === 'accumulation' ? 'bought' : 'sold'} ${formatCompactUsd(Math.abs(w.netUsd))}, ${w.shareOfSampledVolumePct.toFixed(1)}% of sampled volume (threshold ${T.whaleSharePct}% and ${formatCompactUsd(T.whaleMinNetUsd)}). This is large-wallet activity in the sample (the wallet may be a router/aggregator; identity is not verified); it does not prove the wallet caused the price move.`,
      });
    }
  };
  whale(c.largestNetBuyer, 'accumulation');
  whale(c.largestNetSeller, 'distribution');

  if (out.length === 0) {
    out.push({
      id: 'mixed-market-activity',
      label: 'Mixed market activity',
      reason: c.netRatio !== null
        ? `Net flow was ${(c.netRatio * 100).toFixed(0)}% of sampled volume across ${tradeCount} trades — below the ${T.strongPressureNetRatio * 100}% strong-pressure threshold, with no other supported signal.`
        : `Evidence is present across ${tradeCount} trades but no classification threshold was met.`,
    });
  }
  return out;
}

function scoreConfidence(
  input: MovementInput,
  c: MovementCalculations,
  pricePct: number | null,
  tradeCount: number,
): EvidenceConfidence {
  const reasons: string[] = [];
  let score = 0;
  const maxScore = 8;
  if (pricePct !== null) { score += 2; reasons.push('Window price change retrieved.'); }
  else reasons.push('No window price change retrieved.');
  if (input.chart.length >= 8) { score += 1; reasons.push(`Price/volume chart series present (${input.chart.length} candles).`); }
  else reasons.push('Chart series missing or very short.');
  if (input.tradesBlock.status === 'ok' && tradeCount >= 20) {
    score += 2; reasons.push(`${tradeCount} trades sampled in window.`);
  } else if (input.tradesBlock.status === 'ok' && tradeCount >= THRESHOLDS.minTradesForEvidence) {
    score += 1; reasons.push(`Only ${tradeCount} trades sampled in window.`);
  } else reasons.push('Trade sample missing or below the minimum for a supported reading.');
  if (input.tradesBlock.status === 'ok' && !c.sampleTruncated) {
    score += 1; reasons.push('Trade sample covers the full window.');
  } else if (c.sampleTruncated) reasons.push('Trade sample truncated before the window start.');
  if (input.holders.status === 'ok') { score += 1; reasons.push('Holder concentration retrieved.'); }
  else reasons.push('Holder concentration unavailable.');
  if (c.poolVolumeUsd !== null || c.volume24hUsd !== null) {
    score += 1; reasons.push('Trading volume retrieved.');
  } else reasons.push('Trading volume unavailable.');

  const sampledVolume = (c.buyVolumeUsd ?? 0) + (c.sellVolumeUsd ?? 0);
  const insufficient = pricePct === null || tradeCount < THRESHOLDS.minTradesForEvidence
    || sampledVolume < THRESHOLDS.minSampledVolumeUsd;
  let level: EvidenceConfidence['level'] = insufficient || score <= 3 ? 'Low' : score >= 6 ? 'High' : 'Medium';
  if (level === 'High' && (c.liquidityUsd === null || c.liquidityUsd < 1000)) {
    level = 'Medium';
    reasons.push('Confidence capped at Medium: liquidity is unreported or very low.');
  }
  if (level === 'High' && c.sampleTruncated) {
    level = 'Medium';
    reasons.push('Confidence capped at Medium: trade sample does not cover the full window.');
  }
  return { level, score, maxScore, reasons };
}
