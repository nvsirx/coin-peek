/**
 * Fixture test for the CoinGecko top_holders parser.
 * Run: npm run test:holders
 *
 * The fixture matches the response shape verified live against
 * pro-api.coingecko.com on 2026-12-12 (BONK rank-1 percentage "10.6207",
 * USDC rank-1 "21.6586", labels mostly null). Addresses/amounts below are
 * test fixtures only — this file is never imported by the app and no
 * fixture data is ever displayed to users.
 */
import { parseTopHolders } from '../lib/coingecko/topHolders';

let failures = 0;
function check(name: string, cond: boolean) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures += 1;
}

const fixture = {
  data: {
    id: 'solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    type: 'top_holder',
    attributes: {
      last_updated_at: '2026-12-12T21:40:00.000Z',
      holders: [
        {
          rank: 1,
          address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
          label: null,
          amount: '9350000000000',
          percentage: '10.6207',
          value: '17595000.12',
        },
        {
          rank: 2,
          address: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoF1UvuAi9',
          label: 'Wallet 3',
          amount: '123456789',
          percentage: '0.1402',
          value: '232469.55',
        },
        {
          // Invalid address must be dropped, never linked.
          rank: 3,
          address: 'not-a-solana-address!',
          label: null,
          amount: '1',
          percentage: '99',
          value: '1',
        },
        {
          // Nulls must stay null, never coerced to 0.
          rank: 4,
          address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
          label: null,
          amount: null,
          percentage: null,
          value: null,
        },
      ],
    },
  },
};

const parsed = parseTopHolders(fixture);
check('parses non-null', parsed !== null);
check('drops invalid-address row (3 of 4 kept)', parsed?.holders.length === 3);
check('rank 1 percentage string -> 10.6207', parsed?.holders[0].pctOfSupply === 10.6207);
check('rank 1 amount string -> number', parsed?.holders[0].balanceToken === 9350000000000);
check('rank 1 value string -> number', parsed?.holders[0].valueUsd === 17595000.12);
check('rank 1 isLarge (>=1% rule)', parsed?.holders[0].isLarge === true);
check('rank 1 label null stays null', parsed?.holders[0].label === null);
check('provider label preserved', parsed?.holders[1].label === 'Wallet 3');
check('0.14% holder is not large', parsed?.holders[1].isLarge === false);
check('null amount stays null', parsed?.holders[2].balanceToken === null);
check('null percentage stays null + not large',
  parsed?.holders[2].pctOfSupply === null && parsed?.holders[2].isLarge === false);
check('owner = provider address, tokenAccount null',
  parsed?.holders[0].owner === '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
  && parsed?.holders[0].tokenAccount === null);
check('last_updated_at parsed to ISO', parsed?.dataUpdatedAt === '2026-12-12T21:40:00.000Z');
check('empty payload -> null (RPC fallback)', parseTopHolders({ data: { attributes: { holders: [] } } }) === null);
check('garbage payload -> null', parseTopHolders(null) === null && parseTopHolders({}) === null);
check('limit respected', parseTopHolders(fixture, 1)?.holders.length === 1);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll top_holders parser checks passed.');
