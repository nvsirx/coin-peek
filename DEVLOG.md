# Coin Peek — Dev Log

## 2026-12-12 — Phase 1 + 2 (foundation & UI)

- Project scaffolded manually (Next.js App Router, TypeScript strict, Tailwind v4, Lucide).
- Modular structure: `components/{dashboard,token,charts,wallet}`, `lib/{api,coingecko,solana,ai}`, `types/`, `hooks/`.
- Full responsive dashboard: header, hero, analyzer form (address + 1h/6h/24h + optional wallet),
  token overview, price/volume chart shells, Why It Moved, biggest wallets & trades,
  wallet impact, data sources footer.
- Solana address format validation (base58, 32–44 chars) with clear error messages.
- Loading, error and empty states throughout. **No fake data anywhere** — metrics show
  "Not connected yet" until Phase 3 wires CoinGecko.
- README, `.env.example`, `.gitignore` in place. Git initialized with initial commit.
- GitHub: `gh` CLI is not authenticated on this machine, so the public repo still
  needs creating/pushing (commands in the Phase 1+2 report).

### Next
- Phase 3: CoinGecko integration (needs API key in `.env.local` / host env).
- Phase 4: Solana RPC trades/wallets. Phase 5: movement calculations.
- Phase 6: AI explanation. Phase 7: wallet impact. Phase 8: test + demo.

## 2026-12-12 — Phase 3 (CoinGecko integration)

- Server-side `POST /api/analyze` with address/window/wallet validation and typed
  errors (invalid address 400, token not found 404, rate limited 429, upstream 502).
- `lib/coingecko/client.ts`: CoinGecko onchain token + top-pools endpoint and pool
  OHLCV (1h = 1m×60, 6h = 5m×72, 24h = 1h×24). Key header chosen from plan base
  (Demo `x-cg-demo-api-key`, Paid `x-cg-pro-api-key`). No key configured → honest
  GeckoTerminal public fallback, labelled in the UI source line. 30s in-memory
  cache + one 429 retry to respect rate limits.
- Defensive parsing: string numbers converted, nulls stay null (rendered "—", never 0).
- Pool selection prefers pools where the token is the base token (only those give
  its USD % change/OHLCV); quote-side pools contribute volume and swapped
  buys/sells only, with % change reported unavailable rather than derived wrongly.
- UI wired to live data: logo/name/symbol, 7 metric cards (sub-cent price precision,
  green/red % change, compact USD), most-liquid pool line, real SVG price + volume
  charts with high/low and peak labels, source + fetched timestamp.
- Live-tested via the GeckoTerminal fallback (no CoinGecko key on this machine yet):
  USDC 24h and BONK 1h/6h/24h returned real values; invalid address → 400;
  unknown address → 404; rate limit → typed 429. CoinGecko-key path is implemented
  but NOT yet live-tested — needs the key in `.env.local` / host env.
- Screenshots: `screenshots/phase3-desktop.png`, `screenshots/phase3-mobile.png`
  (gitignored).

## 2026-12-12 — Phase 4 (Solana wallet & transaction intelligence)

- Pool trades: `GET /networks/solana/pools/{pool}/trades?token={mint}` on the
  same key-first CoinGecko / GeckoTerminal-fallback provider as Phase 3.
  Direction only from provider `kind`; unknown stays unlabelled. Window-filtered,
  top 10 by USD, wallet + tx Solscan links. Activity summary from retrieved
  trades only (buy/sell volume, net flow, unique buyers/sellers, largest
  buy/sell) with explicit truncation disclosure at the ~300-trade cap.
- Holders: `lib/solana/holders.ts` — Solana RPC `getTokenLargestAccounts` +
  `getTokenSupply` + `getMultipleAccounts` owner resolution; top 10, % of
  supply, "large holder" only at ≥1% of supply; 5-min cache, 429 backoff,
  typed unavailable state (never zero/invented). Holders ≠ traders in UI copy.
- Live tests (GeckoTerminal fallback; no CoinGecko key on this machine):
  BONK 1h = 207 trades sampled, net +$515 buy flow; 6h/24h samples truncated
  at 300 trades (~100 min of pool history) and disclosed as such. USDC 24h =
  95 trades on MONERO/USDC pool, net +$42.9K. Top BONK trade: $242.05 sell,
  128.7M BONK, tx 3GhpfjUY…kc33W.
- **Holders could not be live-verified tonight**: public Solana RPC returns
  429 ("Too many requests for a specific RPC call") for
  `getTokenLargestAccounts` from this IP on every attempt (supply call worked
  once). UI shows the honest unavailable state. Fix: dedicated
  `SOLANA_RPC_URL` (e.g. free Helius) in host env at deploy; code path is
  complete and degrades gracefully until then.
- Screenshots: `screenshots/phase4-desktop.png`, `screenshots/phase4-mobile.png`
  (gitignored). Typecheck + production build pass.

## 2026-12-12 — Phase 4 patch: CoinGecko top holders primary

- Holders source order flipped: CoinGecko onchain
  `GET /onchain/networks/solana/tokens/{address}/top_holders` is now primary
  when `COINGECKO_API_KEY` is configured (Analyst plan), because public
  Solana RPC rate-limits `getTokenLargestAccounts`. Solana RPC holders remain
  the fallback; both failing keeps the typed unavailable state. The UI source
  line always names the source that actually served the data, plus the
  provider's `last_updated_at` when CoinGecko serves it.
- Endpoint verified live with the real Analyst key (BONK rank-1 10.6207% of
  supply, USDC rank-1 21.6586%; labels mostly null, shown only when the
  provider supplies one). The key lives in secure storage / host env, never
  in this repo or the app env on the dev machine.
- Parser (`lib/coingecko/topHolders.ts`) is pure and fixture-tested:
  `npm run test:holders` (16 checks: string numbers, nulls stay null,
  invalid addresses dropped, ≥1% large-holder rule, label handling).
  Fixture lives only in `scripts/test-top-holders.ts`, never shipped to users.
- Holder rows now also show USD value (≈) when CoinGecko reports it.
- Local verification without a key: BONK/USDC analysis still works via the
  GeckoTerminal fallback with holders in the honest RPC/unavailable state;
  typecheck + production build pass.

## 2026-12-12 — Phase 5: movement calculation + AI explanation engine

- `lib/analysis/movement.ts` (pure, fixture-tested): price change, chart
  volume change (second-half vs first-half OHLCV volume, method labelled,
  null when series too short), buy/sell counts + USD, net pressure + net
  ratio, unique buyers/sellers, significant trades (≥5% of sampled volume),
  largest buy/sell, largest net-buying/selling wallets, top-1/top-10 holder
  concentration. Confidence = deterministic evidence-completeness score
  (x/8 with reasons, capped at Medium when sample truncated or liquidity
  unreported/very low, Low when evidence insufficient) — not a probability.
- Classifications with stated thresholds (UI footnote): strong buying/selling
  pressure (net ratio ≥20%, ≥20 trades, ≥$500 sampled), high-volume breakout
  (|price| ≥5% + volume change ≥+50%), low-volume movement (|price| ≥3% on
  falling volume), whale accumulation/distribution (one wallet net flow ≥10%
  of sampled volume and ≥$1,000; router/aggregator caveat shown), mixed
  activity, insufficient evidence (<10 trades, <$100 sampled volume, or no
  price change). Multiple may apply; none assigned from missing data.
- `lib/ai/explain.ts`: OpenAI-compatible chat completions, server-side,
  structured evidence JSON only, A–E sections, causality rules in the system
  prompt, output shape-validated (URLs rejected — links are code-built),
  15s timeout. No key / provider failure / invalid output -> deterministic
  evidence summary from the same calculations, labelled "Evidence summary
  (AI not configured)" / "AI unavailable — evidence summary". Insufficient
  evidence always includes: "Available data shows the movement, but does not
  establish a definitive cause."
- No token whitelist: any Solana mint resolves dynamically via CoinGecko
  onchain (GeckoTerminal fallback locally). Pool selection unchanged from
  Phase 3: one most-liquid base-token pool, no volume double-counting.
- Tests: `npm run test:movement` 20/20 (synthetic fixtures only). Live matrix
  (GeckoTerminal fallback, holders unavailable via public RPC 429): BONK
  1h/6h/24h whale accumulation (one wallet 35.9% of sampled volume 24h),
  USDC + wrapped SOL insufficient evidence (quote-side most-liquid pool, no
  window price change — disclosed, not derived), JUP high-volume breakout +
  whale distribution, WIF whale accumulation, RAY strong selling pressure,
  newly launched CONCENTRIC (-93.35%, $0.12 sampled volume) correctly
  insufficient evidence / Low confidence. Unknown address -> typed
  TOKEN_NOT_FOUND. Evidence links verified against returned trades/wallets.
  Typecheck + production build pass. Screenshots phase5-desktop/mobile
  (gitignored).
- Limitations: AI path untested live (no AI key on this machine); holders
  still unavailable locally (RPC 429, no CoinGecko key in app env) so
  concentration is null in local tests; Token-2022 supported by the same
  mint-address provider/RPC path but not separately live-verified; sampled
  wallets may be routers/aggregators (caveat shown, identities never guessed).

## 2026-12-12 — Phase 6 (wallet impact analysis)

- `lib/solana/walletImpact.ts`: holdings via `getTokenAccountsByOwner` mint
  filter (program-agnostic), with explicit SPL Token + Token-2022 programId
  scans as fallback when the mint filter returns nothing; multiple token
  accounts for the mint are summed, decimals/account count reported.
- Historical impact, three honest states: **proven-unchanged** (signature
  history: no successful tx on the wallet's token account(s) in window),
  **reconstructed** (starting balance from `preTokenBalances` of the earliest
  in-window tx per account; change split into price effect + balance
  effect), **unavailable** (typed reason; current holdings still shown, plus
  a dashed-amber illustrative price effect on the current balance, labelled
  as not actual gain/loss). Current balance is never assumed to be the past
  balance; no entry price/cost basis invented. Window-start price from the
  chart's first point, else derived from pool % change (method labelled).
- Invalid optional wallet no longer fails the request: token analysis
  proceeds and the wallet block returns a typed `invalid` state.
- Live tests (public RPC): BONK top-holder wallet `51yZyD…bmQU5j` (owner,
  resolved from CoinGecko top holders) 9.35T BONK / $17.64M, proven-unchanged
  1h (+$21.8K) and 24h (-$27.8K); recent BONK trader wallets reconstructed
  (buyer balance +754M BONK in 1h; seller sold to zero, -$83.86); USDC top
  holder 1.836B USDC across 6 token accounts summed, historical unavailable
  (>5 accounts reconstruction cap, disclosed); derived non-holder address ->
  not-holding; invalid wallet -> typed state, token analysis unaffected; no
  wallet -> walletImpact null. Note: the System Program address actually
  holds 64,069.79 BONK (someone sent it there) — a reminder that "unlikely
  holder" assumptions are not data.
- Unit tests `npm run test:wallet` 22/22 (multi-account summing incl.
  Token-2022 program, decimals, proven-unchanged/balance-changed/from-zero
  maths, start-price derivation, preTokenBalances extraction incl.
  created-in-tx = 0). Typecheck + production build pass. Screenshots
  phase6-desktop/mobile (gitignored), QA'd visually.
- Limitations: public RPC can 429 signature-history lookups (typed
  unavailable + illustrative figure); reconstruction capped at 5 token
  accounts and 500 signatures/account; closed token accounts are not
  tracked, so a wallet that sold everything and closed its account reads as
  not-holding with historical impact not-applicable; Token-2022 holdings use
  the same RPC paths (programId scan) but no live Token-2022 wallet was
  separately verified tonight.

## 2026-12-12 — Phase 7 pre-deployment audit (deployment pending owner steps)

- Secret scan: no key-shaped strings in tracked files; only `.env.example`
  (blank placeholders) is tracked; `.env.local` gitignored; no NEXT_PUBLIC
  variables, so no credential can reach the browser bundle. All env reads are
  server-side (`COINGECKO_API_KEY`, `COINGECKO_API_BASE`, `SOLANA_RPC_URL`,
  `AI_API_KEY`, `AI_MODEL`, `AI_API_BASE`).
- `railway.json` added (Nixpacks, build/start commands, restart on failure);
  `engines.node >= 20` pinned. Typecheck + production build pass.
- Deployment itself requires the owner's Railway account: connect the GitHub
  repo, paste env vars in the Railway dashboard, generate a domain. Production
  test matrix runs against the live URL once it exists; nothing is claimed
  verified in production until then.

## 2026-12-12 — Phase 7: production deployment live + final audit

- Deployed on Railway from the GitHub repo; production URL
  https://coinpeek.up.railway.app (domain renamed from the generated
  coin-peek-production subdomain before any submission link existed).
  Owner configured env vars in the Railway dashboard (CoinGecko Analyst key +
  pro-api base); no credentials in code, chat or Git.
- Production verification (parent-run against the live URL): homepage 200;
  6-token matrix (BONK, USDC, wSOL, JUP, WIF, RAY) across 1h/6h/24h windows
  returned live price/volume with source labels "CoinGecko API" and holders
  "CoinGecko onchain top holders" (10 holders each) — i.e. the authenticated
  CoinGecko path is serving production, not the GeckoTerminal fallback.
  Invalid token address -> typed 400; invalid wallet -> typed wallet-block
  state with token analysis unaffected. Wallet impact verified in production:
  BONK top-holder wallet proven-unchanged (9.35T BONK, ~$17.6M) on the 1h
  window; one 24h wallet-history lookup returned unavailable and was
  disclosed as such rather than estimated.
- Final presentation patch: explicit "Data by CoinGecko API" attribution in
  the sources footer (worded to stay honest in GeckoTerminal fallback mode,
  where per-block source labels already name the actual source); README live
  URL, "How CoinGecko API is used" + "How Solana is used" sections, and
  embedded screenshots (docs/screenshots/, tracked; screenshots/ stays
  gitignored).
- Known limitations in production: no AI key configured, so explanations are
  the deterministic evidence summary, labelled as such (AI path implemented,
  activates with AI_API_KEY/AI_MODEL); wallet history depends on Solana RPC
  rate limits unless a dedicated SOLANA_RPC_URL is set; quote-side tokens
  (e.g. USDC, wSOL top pools) have no provider window price change and are
  reported as insufficient evidence for that metric rather than derived;
  trade samples cap at ~300 with truncation disclosed.
