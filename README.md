# Coin Peek

**Every token move has a story.**

**Live app: https://coinpeek.up.railway.app**

Coin Peek is an evidence-backed Solana token movement analyzer. Paste a Solana token
contract address, pick a time window (1h, 6h or 24h), and get a clear,
data-backed explanation of why that token's price moved — using live market
data, real wallet activity and verifiable transaction links.

![Coin Peek dashboard — BONK analysis with wallet impact](docs/screenshots/phase6-desktop.png)

![Coin Peek "Why It Moved" movement explanation](docs/screenshots/phase5-desktop.png)

<img src="docs/screenshots/phase6-mobile.png" alt="Coin Peek on mobile" width="360" />

> Status: **Live in production on Railway** (live market data + wallet/trade
> intelligence + movement explanation + wallet impact).
> Paste a Solana token address and Coin Peek fetches real price, % change, volume,
> market cap, FDV, liquidity, OHLCV charts, the largest recent trades and wallet
> activity on the most-liquid pool, and the largest holders (CoinGecko
> onchain top holders when an Analyst key is configured, Solana RPC fallback).
> Add an optional wallet address to see its current exposure to the token and,
> only when transaction history proves it, how that holding's value changed
> over the selected window.
> No market data is faked at any phase: unavailable data is always labelled
> unavailable, never shown as zero or invented.

## Main features

- **Token analysis** — paste any Solana token contract address, choose 1h / 6h / 24h.
- **Live market data** — price, % change, volume, market cap and liquidity via CoinGecko.
- **"Why It Moved"** — a movement calculation engine (price/volume change,
  buy/sell counts and USD flow, net pressure ratio, unique buyers/sellers,
  significant trades, largest net-buying/selling wallets, holder
  concentration) plus threshold-based classifications (strong buying/selling
  pressure, high-volume breakout, low-volume movement, whale
  accumulation/distribution, mixed activity, insufficient evidence — every
  threshold is stated in the UI) and an A–E explanation (what happened,
  evidence, wallet activity, uncertainty, what to watch). With `AI_API_KEY` +
  `AI_MODEL` set, a server-side OpenAI-compatible model writes the explanation
  from structured evidence only; without a key (or on provider failure) a
  deterministic evidence summary from the same calculations is shown and
  labelled as such — never passed off as AI. Confidence reflects evidence
  completeness, not a probability. Evidence links (Solscan token/pool/wallet/
  tx, provider market page) are built by code from real retrieved data.
  Any Solana mint (SPL or Token-2022) with an active pool resolves dynamically
  via CoinGecko onchain endpoints — there is no token whitelist. Pool
  selection uses ONE most-liquid pool where the token is the base token, so
  pool volume is never double-counted; token-wide 24h volume is reported
  separately. Illiquid/new tokens get explicit insufficient-evidence states,
  not errors or zeros.
- **Biggest wallets & trades** — largest holders (balances; primary source
  CoinGecko onchain `top_holders` when a CoinGecko Analyst key is configured,
  Solana RPC `getTokenLargestAccounts` as fallback — the UI always names the
  source that served the data; "large" = ≥1% of supply, provider labels shown
  only when supplied, never guessed identities) kept distinct from the
  largest recent trades on the most-liquid pool, with buy/sell labels only from
  provider swap evidence, amounts, timestamps and Solscan wallet/tx links.
  Activity summary (net buy/sell flow, unique buyers/sellers) describes the
  retrieved sample only and discloses when the provider's ~300-trade sample is
  truncated before the window start.
- **Optional wallet impact** — add a wallet (read-only; never keys, seed
  phrases or signing) to see whether it holds the token: balance summed
  across all its token accounts for the mint (SPL Token and Token-2022),
  decimals, current USD value, and historical impact for the window only when
  it can be proven — signature history showing the balance was unchanged, or
  the starting balance read from pre-transaction token balances of the
  earliest in-window transaction (split into price effect vs balance effect).
  Today's balance is never assumed to be the past balance and no entry price
  is invented. When reconstruction is unavailable, current holdings are shown
  with the reason, plus a clearly-labelled illustrative price effect on the
  current balance that is never presented as actual gain/loss. An invalid
  wallet address is reported in the wallet section without failing the token
  analysis.

## How CoinGecko API is used

CoinGecko is the core data provider; every market number in the app comes
from its **onchain** endpoints, called server-side only (`lib/coingecko/`) so
the API key never reaches the browser. With an Analyst (paid-plan) key the
base is `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key`
header (Demo keys use `https://api.coingecko.com/api/v3` +
`x-cg-demo-api-key`; the header is chosen from the configured base):

- `GET /onchain/networks/solana/tokens/{address}?include=top_pools` — resolves
  any SPL or Token-2022 mint dynamically (no whitelist): name, symbol, logo,
  price, market cap, FDV, total liquidity, 24h volume, and the token's top
  DEX pools with per-window price change, volume and buy/sell counts. Coin
  Peek selects ONE most-liquid pool where the token is the base token, so pool
  volume is never double-counted; token-wide 24h volume is shown separately.
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/{minute|hour}` — price and
  volume chart series for the selected 1h/6h/24h window.
- `GET /onchain/networks/solana/pools/{pool}/trades?token={mint}` — largest
  recent trades with evidence-based buy/sell direction, wallet addresses,
  amounts, timestamps and transaction hashes (linked to Solscan). The
  ~300-trade sample cap is disclosed whenever it truncates the window.
- `GET /onchain/networks/solana/tokens/{address}/top_holders` — largest
  holders with rank, balance, % of supply, USD value and update timestamp
  (Analyst plan and above; Solana RPC is the fallback, and the UI names
  whichever source actually served the data).

These feed the movement calculation engine (net buy/sell flow, pressure
ratio, unique buyers/sellers, significant trades, holder concentration) and
the "Why It Moved" explanation, which is generated from that structured
evidence only. If no CoinGecko key is configured, the same calls fall back to
GeckoTerminal's public API (CoinGecko's onchain product, identical schema)
and every block is labelled with that source instead — the app never claims
authenticated CoinGecko data it didn't fetch. Production runs with the
Analyst key configured, and the source labels read "CoinGecko API" /
"CoinGecko onchain top holders". **Data by CoinGecko API.**

## How Solana is used

Solana RPC (`lib/solana/`, `SOLANA_RPC_URL`, read-only — never keys, seed
phrases or signing) provides the wallet layer CoinGecko doesn't:

- `getTokenAccountsByOwner` (mint-filtered, jsonParsed) for a wallet's
  holdings of the analysed token, with explicit SPL Token
  (`Tokenkeg…`) and Token-2022 (`TokenzQd…`) program scans as fallback;
  multiple token accounts for one mint are summed, with decimals and
  per-account Solscan links.
- `getSignaturesForAddress` + `getTransaction` (`preTokenBalances`) to prove
  or reconstruct the wallet's balance at the start of the window — today's
  balance is never assumed to be the past balance, and no entry price is
  invented. When reconstruction is unavailable, that is stated plainly.
- `getTokenLargestAccounts` + `getTokenSupply` + `getMultipleAccounts`
  (owner resolution) as the largest-holders fallback when CoinGecko
  `top_holders` is unavailable.
- Address validation (base58 format) before any lookup, and Solscan links
  for every token, pool, wallet and transaction so users can verify each
  claim independently.

## Built during Long Tail (from 1 December 2026)

Coin Peek was built from scratch during the Long Tail build window
(1–15 December 2026); no part of it existed before 1 December. All work was
completed and deployed on 12 December 2026 in staged phases: project
foundation and responsive dashboard, CoinGecko onchain market-data
integration, Solana wallet and transaction intelligence, a movement
calculation and classification engine with evidence-linked explanations,
wallet impact analysis with historical balance reconstruction, and production
deployment on Railway with the authenticated CoinGecko API path verified live
at https://coinpeek.up.railway.app.

Explanations in production are currently deterministic evidence summaries
generated from the calculated metrics and labelled as such in the UI. An
OpenAI-compatible AI provider integration is implemented server-side
(structured evidence in, shape-validated sections out, evidence links built
by code) and activates when `AI_API_KEY`/`AI_MODEL` are configured; until
then no explanation is presented as AI-generated.

## Technology stack

- [Next.js](https://nextjs.org) (App Router) + React + TypeScript (strict)
- [Tailwind CSS](https://tailwindcss.com) v4
- [CoinGecko API](https://www.coingecko.com/en/api) — primary market-data provider
- Solana RPC — on-chain transactions and balances
- AI API abstraction (`lib/ai/`) for evidence-grounded explanations
- [Lucide](https://lucide.dev) icons

## Project structure

```
app/                  Routes and global styles
components/
  dashboard/          Header, analyzer form, section cards, sources footer
  token/              Token overview, Why It Moved, biggest trades
  charts/             Price & volume charts
  wallet/             Wallet impact
lib/
  api/                Client calls to our own API routes
  coingecko/          CoinGecko integration (server-side only)
  solana/             Address validation, Solscan links, RPC access
  ai/                 Explanation engine (evidence-only)
types/                Shared TypeScript types
hooks/                React hooks (analysis state machine)
public/               Static assets
```

## Installation

Requirements: Node.js 20+ and npm.

```bash
git clone https://github.com/nvsirx/coin-peek.git
cd coin-peek
npm install
cp .env.example .env.local   # then fill in your keys (see below)
npm run dev                  # http://localhost:3000
```

## Environment variables

All keys are **server-side only** and must never be committed. Copy
`.env.example` to `.env.local`:

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | CoinGecko API key (Demo or Pro/Analyst plan) |
| `COINGECKO_API_BASE` | `https://api.coingecko.com/api/v3` (Demo) or `https://pro-api.coingecko.com/api/v3` (Pro/Analyst) |
| `SOLANA_RPC_URL` | Solana RPC endpoint (public default provided; a dedicated provider is recommended) |
| `AI_API_KEY` | AI provider key for explanations (Phase 5; optional — evidence-summary fallback without it) |
| `AI_MODEL` | AI model name (Phase 5) |
| `AI_API_BASE` | OpenAI-compatible API base (default `https://api.openai.com/v1`) |

## API configuration

- **CoinGecko:** create a key at <https://www.coingecko.com/en/api>. The free
  Demo plan works for development; higher plans raise rate limits and unlock
  more endpoints. Requests are made from the server (`lib/coingecko/`) so the
  key never reaches the browser. Coin Peek uses the CoinGecko **onchain**
  endpoints (`/onchain/networks/solana/tokens/{address}` and pool OHLCV), which
  cover any Solana token with an active liquidity pool — not only listed coins.
  If `COINGECKO_API_KEY` is unset, it falls back to GeckoTerminal's public API
  (CoinGecko's onchain product, identical schema) and the UI labels that source
  honestly. Set the key for production rate limits.
- **Solana RPC:** the public endpoint works to start but is rate-limited. For
  production use a dedicated provider (e.g. Helius, QuickNode, Triton) and put
  its URL in `SOLANA_RPC_URL`.
- **AI:** any OpenAI-compatible chat-completions provider via `lib/ai/`
  (`AI_API_KEY`, `AI_MODEL`, `AI_API_BASE`), server-side only. The model
  receives structured calculated evidence only — no raw trade dump — and its
  output is shape-validated; invalid output or provider errors fall back to
  the deterministic evidence summary. Evidence links are never model-generated.

## Development commands

```bash
npm run dev         # start the dev server
npm run build       # production build
npm run start       # run the production build
npm run typecheck   # strict TypeScript check
```

## Deployment

Production runs on **Railway** (`railway.json` in the repo root pins the
Nixpacks build, `npm run build`, and `npm run start`; Railway injects `PORT`).

1. Railway dashboard → New Project → Deploy from GitHub repo → `nvsirx/coin-peek`.
2. Service → Variables → add the production environment variables:
   - `COINGECKO_API_KEY` — CoinGecko Analyst (paid-plan) key
   - `COINGECKO_API_BASE` — `https://pro-api.coingecko.com/api/v3`
   - `SOLANA_RPC_URL` — dedicated Solana RPC endpoint (recommended; the public
     endpoint rate-limits holder/history lookups)
   - `AI_API_KEY`, `AI_MODEL`, `AI_API_BASE` — optional; without them the
     explanation section uses the labelled deterministic evidence summary
3. Service → Settings → Networking → Generate Domain for the public URL.
4. Verify: open the URL, analyse a token, and confirm the source line reads
   CoinGecko (authenticated) rather than the GeckoTerminal fallback.

Keys live only in the host's variable store — never in code, never committed.
`.env.local` is gitignored; `.env.example` contains blank placeholders only.

## Data integrity

- No fabricated prices, volume, balances, transactions or news — ever.
- Every transaction links to its actual Solscan page; every wallet to its Solscan account.
- Every metric shows its source and fetch timestamp.
- API rate limits and missing data are handled gracefully and shown honestly.
- Coin Peek is an analysis tool, not financial advice. It never asks for
  private keys, seed phrases or wallet connections, and it does not trade.
