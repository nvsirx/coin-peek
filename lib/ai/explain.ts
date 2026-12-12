/**
 * AI "Why It Moved" explanation service — Phase 5. SERVER-SIDE ONLY.
 *
 * Provider: any OpenAI-compatible chat-completions API.
 * Env: AI_API_KEY, AI_MODEL, AI_API_BASE (default https://api.openai.com/v1).
 *
 * The model receives ONLY structured, pre-calculated evidence (never a raw
 * trade dump, never unrestricted prompts) and must not invent numbers,
 * news or links. Evidence links are built by our code from real data.
 * When no key is configured, or the provider fails/returns an invalid
 * shape, a deterministic evidence summary generated from the same
 * calculations is used and labelled honestly — never as AI-generated.
 */
import type {
  EvidenceLink, ExplanationSections, HoldersBlock, MarketData, TimeWindow,
  TokenInfo, TopPool, TradesBlock,
} from '../../types';
import type { MovementResult } from '../analysis/movement';
import { formatCompactUsd, formatCount, formatPct, formatPriceUsd } from '../format';
import { shortenAddress, solscanAccountUrl, solscanTxUrl } from '../solana/validate';

export const INSUFFICIENT_SENTENCE =
  'Available data shows the movement, but does not establish a definitive cause.';

export interface ExplanationContext {
  token: TokenInfo;
  window: TimeWindow;
  market: MarketData;
  topPool: TopPool | null;
  tradesBlock: TradesBlock;
  holders: HoldersBlock;
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY?.trim() && process.env.AI_MODEL?.trim());
}

const WINDOW_LABEL: Record<TimeWindow, string> = {
  '1h': 'last hour', '6h': 'last 6 hours', '24h': 'last 24 hours',
};

function symbolOf(ctx: ExplanationContext): string {
  return ctx.token.symbol?.toUpperCase() ?? ctx.token.name ?? 'This token';
}

/** Deterministic A–E explanation from the calculations. No AI involved. */
export function fallbackExplanation(ctx: ExplanationContext, m: MovementResult): ExplanationSections {
  const c = m.calculations;
  const sym = symbolOf(ctx);
  const pricePct = c.priceChangePct ?? c.chartPriceChangePct;
  const insufficient = m.classifications.some((x) => x.id === 'insufficient-evidence');

  const whatHappened = pricePct === null
    ? `${sym} is trading at ${formatPriceUsd(ctx.market.priceUsd)}, but no reliable price change for the ${WINDOW_LABEL[ctx.window]} was retrieved, so the size of the move cannot be stated.`
    : `${sym} moved ${formatPct(pricePct)} over the ${WINDOW_LABEL[ctx.window]}, to ${formatPriceUsd(ctx.market.priceUsd)}${ctx.topPool?.name ? ` on its most-liquid pool (${ctx.topPool.name}${ctx.topPool.dex ? `, ${ctx.topPool.dex}` : ''})` : ''}. Classification: ${m.classifications.map((x) => x.label).join('; ')}.`;

  const evidenceParts: string[] = [];
  if (c.buyVolumeUsd !== null && c.sellVolumeUsd !== null) {
    evidenceParts.push(
      `Confirmed observation: ${formatCount(c.buyCount)} buys totalling ${formatCompactUsd(c.buyVolumeUsd)} vs ${formatCount(c.sellCount)} sells totalling ${formatCompactUsd(c.sellVolumeUsd)} in the retrieved sample (${formatCount(c.sampledTradeCount)} trades), a net ${c.netPressureUsd !== null && c.netPressureUsd >= 0 ? 'buying' : 'selling'} flow of ${formatCompactUsd(Math.abs(c.netPressureUsd ?? 0))}${c.netRatio !== null ? ` (${(c.netRatio * 100).toFixed(0)}% of sampled volume)` : ''}.`,
    );
  }
  if (c.volumeChangePct !== null) {
    evidenceParts.push(`Chart volume changed ${formatPct(c.volumeChangePct)} (${c.volumeChangeMethod}).`);
  }
  if (c.poolVolumeUsd !== null) {
    evidenceParts.push(`Most-liquid pool volume for the window: ${formatCompactUsd(c.poolVolumeUsd)}${c.volume24hUsd !== null ? `; token-wide 24h volume: ${formatCompactUsd(c.volume24hUsd)}` : ''}.`);
  }
  for (const cl of m.classifications) evidenceParts.push(`${cl.label}: ${cl.reason}`);
  const evidence = evidenceParts.length
    ? evidenceParts.join(' ')
    : 'No trading-activity evidence was retrieved for this window.';

  const walletParts: string[] = [];
  if (c.largestBuy?.amountUsd != null) {
    walletParts.push(`Largest sampled buy: ${formatCompactUsd(c.largestBuy.amountUsd)} by wallet ${shortenAddress(c.largestBuy.wallet)}.`);
  }
  if (c.largestSell?.amountUsd != null) {
    walletParts.push(`Largest sampled sell: ${formatCompactUsd(c.largestSell.amountUsd)} by wallet ${shortenAddress(c.largestSell.wallet)}.`);
  }
  if (c.largestNetBuyer) {
    walletParts.push(`Largest net-buying wallet in the sample net-bought ${formatCompactUsd(c.largestNetBuyer.netUsd)} (${c.largestNetBuyer.shareOfSampledVolumePct.toFixed(1)}% of sampled volume, ${c.largestNetBuyer.tradeCount} trades).`);
  }
  if (c.largestNetSeller) {
    walletParts.push(`Largest net-selling wallet net-sold ${formatCompactUsd(Math.abs(c.largestNetSeller.netUsd))} (${c.largestNetSeller.shareOfSampledVolumePct.toFixed(1)}% of sampled volume, ${c.largestNetSeller.tradeCount} trades).`);
  }
  if (c.uniqueBuyers !== null && c.uniqueSellers !== null) {
    walletParts.push(`${formatCount(c.uniqueBuyers)} unique buyers vs ${formatCount(c.uniqueSellers)} unique sellers in the sample.`);
  }
  if (c.top10HolderPct !== null) {
    walletParts.push(`Holder concentration: top holder ${c.topHolderPct?.toFixed(2)}% of supply, top ${Math.min(10, c.holderCountReported)} holders ${c.top10HolderPct.toFixed(2)}% combined.`);
  } else {
    walletParts.push('Holder concentration is unavailable right now, so large-holder positioning cannot be assessed.');
  }
  walletParts.push('Wallet activity happening during a move does not by itself prove that wallet caused the move, and a sampled wallet may be a router/aggregator rather than an end trader — identities are not verified.');
  const walletActivity = walletParts.join(' ');

  const uncertainParts: string[] = [];
  if (insufficient || m.confidence.level === 'Low') uncertainParts.push(INSUFFICIENT_SENTENCE);
  for (const r of m.insufficientReasons) uncertainParts.push(r);
  uncertainParts.push('No news or off-chain cause was checked; this reading covers retrieved market and on-chain evidence only. Correlation between trades and price is not confirmed causation.');
  const uncertain = uncertainParts.join(' ');

  const watchNext = [
    'Whether net buy/sell flow in the next window confirms or reverses this reading.',
    c.volumeChangePct !== null
      ? 'Whether volume keeps rising with the move or fades (fading volume makes reversals more likely).'
      : 'Whether trading volume picks up enough to support a clearer reading.',
    'Any single wallet again dominating sampled flow, and changes in top-holder concentration.',
    ctx.market.liquidityUsd !== null
      ? `Liquidity depth (currently ${formatCompactUsd(ctx.market.liquidityUsd)} reported) — thinner liquidity means larger swings per trade.`
      : 'Liquidity depth on the most-liquid pool.',
  ].join(' ');

  return { whatHappened, evidence, walletActivity, uncertain, watchNext };
}

function structuredEvidence(ctx: ExplanationContext, m: MovementResult) {
  const c = m.calculations;
  return {
    token: { name: ctx.token.name, symbol: ctx.token.symbol, address: ctx.token.address },
    window: ctx.window,
    priceUsd: ctx.market.priceUsd,
    priceChangePct: c.priceChangePct ?? c.chartPriceChangePct,
    pool: ctx.topPool ? { name: ctx.topPool.name, dex: ctx.topPool.dex, reserveUsd: ctx.topPool.reserveUsd } : null,
    poolVolumeUsd: c.poolVolumeUsd,
    volume24hUsd: c.volume24hUsd,
    volumeChangePct: c.volumeChangePct,
    liquidityUsd: c.liquidityUsd,
    marketCapUsd: ctx.market.marketCapUsd,
    trades: {
      sampled: c.sampledTradeCount, truncated: c.sampleTruncated,
      buyCount: c.buyCount, sellCount: c.sellCount,
      buyVolumeUsd: c.buyVolumeUsd, sellVolumeUsd: c.sellVolumeUsd,
      netPressureUsd: c.netPressureUsd, netRatio: c.netRatio,
      uniqueBuyers: c.uniqueBuyers, uniqueSellers: c.uniqueSellers,
      largestBuyUsd: c.largestBuy?.amountUsd ?? null,
      largestSellUsd: c.largestSell?.amountUsd ?? null,
      significantTradeCount: c.significantTradeCount,
    },
    largestNetBuyer: c.largestNetBuyer,
    largestNetSeller: c.largestNetSeller,
    holders: {
      available: ctx.holders.status === 'ok',
      topHolderPct: c.topHolderPct, top10HolderPct: c.top10HolderPct,
    },
    classifications: m.classifications,
    confidence: m.confidence,
    insufficientReasons: m.insufficientReasons,
    sources: { market: ctx.market.source, trades: ctx.tradesBlock.source, holders: ctx.holders.source },
  };
}

const SYSTEM_PROMPT = `You are Coin Peek's movement analyst. You explain why a Solana token moved using ONLY the structured evidence JSON provided.
Rules:
- Use only figures present in the evidence. Never invent numbers, news, events, identities or narratives.
- Distinguish confirmed observations, strongly supported explanations, possible contributing factors, and unknown causes.
- Never claim a wallet caused a price movement merely because it traded in the same period.
- Do not include URLs or citations; evidence links are rendered separately by the app.
- Keep it concise and readable for ordinary crypto users. This is not financial advice.
- If classifications include "insufficient-evidence" or confidence is Low, the uncertain section MUST include exactly: "${INSUFFICIENT_SENTENCE}"
Respond with ONLY a JSON object with string keys: whatHappened, evidence, walletActivity, uncertain, watchNext.
whatHappened = what happened; evidence = supporting evidence; walletActivity = wallet/trading activity that stands out; uncertain = what remains uncertain; watchNext = what to watch next.`;

function validateSections(v: unknown): ExplanationSections | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const keys = ['whatHappened', 'evidence', 'walletActivity', 'uncertain', 'watchNext'] as const;
  const out = {} as ExplanationSections;
  for (const k of keys) {
    const val = o[k];
    if (typeof val !== 'string' || val.trim().length < 10 || val.length > 4000) return null;
    if (/https?:\/\//i.test(val)) return null; // links are built by code, never by the model
    out[k] = val.trim();
  }
  return out;
}

export interface GeneratedExplanation {
  sections: ExplanationSections;
  generatedBy: 'ai' | 'evidence-fallback';
  label: string;
  model: string | null;
}

/** AI when configured and valid; deterministic evidence summary otherwise. */
export async function generateExplanation(
  ctx: ExplanationContext,
  m: MovementResult,
): Promise<GeneratedExplanation> {
  const fallback = (label: string): GeneratedExplanation => ({
    sections: fallbackExplanation(ctx, m),
    generatedBy: 'evidence-fallback',
    label,
    model: null,
  });
  if (!isAiConfigured()) return fallback('Evidence summary (AI not configured)');

  const apiKey = process.env.AI_API_KEY!.trim();
  const model = process.env.AI_MODEL!.trim();
  const base = (process.env.AI_API_BASE?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 900,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(structuredEvidence(ctx, m)) },
        ],
      }),
    });
    if (!res.ok) return fallback('AI unavailable — evidence summary');
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return fallback('AI unavailable — evidence summary');
    const sections = validateSections(JSON.parse(content));
    if (!sections) return fallback('AI unavailable — evidence summary');
    const needsSentence = m.confidence.level === 'Low'
      || m.classifications.some((x) => x.id === 'insufficient-evidence');
    if (needsSentence && !sections.uncertain.includes(INSUFFICIENT_SENTENCE)) {
      sections.uncertain = `${INSUFFICIENT_SENTENCE} ${sections.uncertain}`;
    }
    return { sections, generatedBy: 'ai', label: `AI explanation (${model})`, model };
  } catch {
    return fallback('AI unavailable — evidence summary');
  }
}

/** Evidence links built only from real retrieved data — never by the AI. */
export function buildEvidenceLinks(ctx: ExplanationContext, m: MovementResult): EvidenceLink[] {
  const links: EvidenceLink[] = [];
  const c = m.calculations;
  links.push({
    label: `Token on Solscan (${shortenAddress(ctx.token.address, 6)})`,
    url: `https://solscan.io/token/${ctx.token.address}`,
    kind: 'token',
  });
  if (ctx.market.source.startsWith('GeckoTerminal')) {
    links.push({
      label: 'Market data on GeckoTerminal',
      url: `https://www.geckoterminal.com/solana/tokens/${ctx.token.address}`,
      kind: 'market',
    });
  }
  if (ctx.topPool?.address) {
    links.push({
      label: `Most-liquid pool${ctx.topPool.name ? ` (${ctx.topPool.name})` : ''} on Solscan`,
      url: solscanAccountUrl(ctx.topPool.address),
      kind: 'pool',
    });
  }
  const addTrade = (t: typeof c.largestBuy, label: string) => {
    if (!t) return;
    if (t.signature) links.push({ label: `${label} transaction on Solscan`, url: solscanTxUrl(t.signature), kind: 'transaction' });
    if (t.wallet) links.push({ label: `${label} wallet ${shortenAddress(t.wallet)} on Solscan`, url: solscanAccountUrl(t.wallet), kind: 'wallet' });
  };
  addTrade(c.largestBuy, 'Largest sampled buy');
  addTrade(c.largestSell, 'Largest sampled sell');
  if (c.largestNetBuyer && c.largestNetBuyer.wallet !== c.largestBuy?.wallet) {
    links.push({
      label: `Largest net-buying wallet ${shortenAddress(c.largestNetBuyer.wallet)} on Solscan`,
      url: solscanAccountUrl(c.largestNetBuyer.wallet),
      kind: 'wallet',
    });
  }
  if (c.largestNetSeller && c.largestNetSeller.wallet !== c.largestSell?.wallet) {
    links.push({
      label: `Largest net-selling wallet ${shortenAddress(c.largestNetSeller.wallet)} on Solscan`,
      url: solscanAccountUrl(c.largestNetSeller.wallet),
      kind: 'wallet',
    });
  }
  if (ctx.holders.status === 'ok' && ctx.holders.holders[0]) {
    const top = ctx.holders.holders[0];
    const addr = top.owner ?? top.tokenAccount;
    if (addr) {
      links.push({
        label: `Largest holder ${shortenAddress(addr)} on Solscan (${ctx.holders.source})`,
        url: solscanAccountUrl(addr),
        kind: 'holders',
      });
    }
  }
  const seen = new Set<string>();
  return links.filter((l) => (seen.has(l.url) ? false : (seen.add(l.url), true)));
}
