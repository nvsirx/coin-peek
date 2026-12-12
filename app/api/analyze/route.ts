import { NextResponse } from 'next/server';
import { analyzeToken, ProviderError } from '@/lib/coingecko/client';
import { isValidSolanaAddress } from '@/lib/solana/validate';
import type { TimeWindow } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WINDOWS: TimeWindow[] = ['1h', '6h', '24h'];

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('INVALID_REQUEST', 'Request body must be JSON.', 400);
  }
  const { address, window, wallet } = (body ?? {}) as Record<string, unknown>;

  if (typeof address !== 'string' || !isValidSolanaAddress(address.trim())) {
    return fail('INVALID_ADDRESS', 'That does not look like a valid Solana token address (32–44 base58 characters).', 400);
  }
  if (typeof window !== 'string' || !WINDOWS.includes(window as TimeWindow)) {
    return fail('INVALID_WINDOW', 'Time window must be 1h, 6h or 24h.', 400);
  }
  // An invalid optional wallet never fails token analysis: it is passed
  // through and reported as a typed wallet-block state in the result.
  const walletArg = typeof wallet === 'string' && wallet.trim() !== '' ? wallet.trim() : undefined;

  try {
    const result = await analyzeToken(address.trim(), window as TimeWindow, walletArg);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ProviderError) return fail(err.code, err.message, err.status);
    return fail('INTERNAL_ERROR', 'Something went wrong while analyzing this token. Try again shortly.', 500);
  }
}
