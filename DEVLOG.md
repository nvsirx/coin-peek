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
