/**
 * Fixture tests for Phase 6 wallet impact parsing + maths.
 * Run: npm run test:wallet
 *
 * ALL data below is synthetic test fixture data — this file is never
 * imported by the app and no fixture value is ever displayed to users.
 */
import {
  computeImpactMaths, deriveStartPrice, parseTokenAccounts,
  preBalanceFromTx, sumBalances, TOKEN_2022_PROGRAM,
} from '../lib/solana/walletImpact';

let failures = 0;
function check(name: string, cond: boolean) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures += 1;
}
function close(a: number, b: number, eps = 1e-9) { return Math.abs(a - b) <= eps; }

const MINT = 'FixtureMint1111111111111111111111111111111';
function account(pubkey: string, mint: string, uiAmount: number, decimals: number, program: string) {
  return {
    pubkey,
    account: {
      owner: program,
      data: { program: 'spl-token', parsed: { type: 'account', info: {
        mint, owner: 'FixtureOwner11111111111111111111111111111',
        tokenAmount: { amount: String(Math.round(uiAmount * 10 ** decimals)), decimals, uiAmount },
      } } },
    },
  };
}

// Multi-account summing across SPL + Token-2022, other mint excluded
const parsed = parseTokenAccounts([
  account('AcctA1111111111111111111111111111111111111', MINT, 100.5, 6, 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
  account('AcctB1111111111111111111111111111111111111', MINT, 49.5, 6, TOKEN_2022_PROGRAM),
  account('AcctC1111111111111111111111111111111111111', 'OtherMint111111111111111111111111111111111', 999, 9, 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
  { pubkey: 'Broken111111111111111111111111111111111111', account: { data: {} } },
], MINT);
check('parses 2 accounts for mint, excludes other mint + broken', parsed.length === 2);
check('multi-account balance sums to 150', close(sumBalances(parsed), 150));
check('decimals preserved', parsed[0].decimals === 6);
check('token-2022 program recorded', parsed[1].program === TOKEN_2022_PROGRAM);
check('empty value parses to no accounts', parseTokenAccounts([], MINT).length === 0);
check('non-array parses to no accounts', parseTokenAccounts(null, MINT).length === 0);

// Proven-unchanged maths: same balance, price doubles
const unchanged = computeImpactMaths({
  balanceAtWindowStart: 1000, currentBalance: 1000, priceAtWindowStart: 0.5, currentPrice: 1,
});
check('unchanged: start value 500', close(unchanged.valueAtWindowStartUsd, 500));
check('unchanged: change +500 / +100%', close(unchanged.valueChangeUsd, 500) && close(unchanged.valueChangePct ?? 0, 100));
check('unchanged: all price effect, no balance effect',
  close(unchanged.priceEffectUsd, 500) && close(unchanged.balanceEffectUsd, 0));

// Balance-changed maths: bought more while price fell
const changed = computeImpactMaths({
  balanceAtWindowStart: 1000, currentBalance: 3000, priceAtWindowStart: 1, currentPrice: 0.5,
});
check('changed: start 1000, now 1500, change +500', close(changed.valueChangeUsd, 500));
check('changed: price effect -500, balance effect +1000',
  close(changed.priceEffectUsd, -500) && close(changed.balanceEffectUsd, 1000));
check('changed: effects sum to total change',
  close(changed.priceEffectUsd + changed.balanceEffectUsd, changed.valueChangeUsd));
check('changed: balance change +2000 tokens', close(changed.balanceChangeToken, 2000));

// Zero starting balance: pct is null, never Infinity
const fromZero = computeImpactMaths({
  balanceAtWindowStart: 0, currentBalance: 500, priceAtWindowStart: 1, currentPrice: 2,
});
check('from-zero: pct null', fromZero.valueChangePct === null);
check('from-zero: change is full current value', close(fromZero.valueChangeUsd, 1000));

// Start-price derivation
check('deriveStartPrice +100% halves', close(deriveStartPrice(2, 100) ?? 0, 1));
check('deriveStartPrice -50% doubles', close(deriveStartPrice(1, -50) ?? 0, 2));
check('deriveStartPrice null inputs', deriveStartPrice(null, 10) === null && deriveStartPrice(1, null) === null);
check('deriveStartPrice -100% is null', deriveStartPrice(1, -100) === null);

// preTokenBalances extraction
const ACCT = 'AcctA1111111111111111111111111111111111111';
const tx = {
  transaction: { message: { accountKeys: [{ pubkey: 'SomeoneElse111111111111111111111111111111' }, { pubkey: ACCT }] } },
  meta: {
    preTokenBalances: [{ accountIndex: 1, mint: MINT, uiTokenAmount: { uiAmount: 750, decimals: 6 } }],
    postTokenBalances: [{ accountIndex: 1, mint: MINT, uiTokenAmount: { uiAmount: 1000, decimals: 6 } }],
  },
};
check('preBalance reads pre amount', preBalanceFromTx(tx, ACCT, MINT) === 750);
const createdTx = {
  transaction: { message: { accountKeys: [ACCT] } },
  meta: { preTokenBalances: [], postTokenBalances: [{ accountIndex: 0, mint: MINT, uiTokenAmount: { uiAmount: 10, decimals: 6 } }] },
};
check('preBalance created-in-tx is 0', preBalanceFromTx(createdTx, ACCT, MINT) === 0);
check('preBalance unknown account is null', preBalanceFromTx(tx, 'Nope111111111111111111111111111111111111111', MINT) === null);
check('preBalance malformed tx is null', preBalanceFromTx(null, ACCT, MINT) === null);

console.log(failures === 0 ? '\nAll wallet-impact tests passed.' : `\n${failures} test(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
