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
