import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  sanitizeSearchTerm,
  verifyBallotReceiptInIndexer,
} from '@/lib/indexer/explorerGraphql';

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`verify-ballot:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const receipt = sanitizeSearchTerm(
      searchParams.get('receipt') || searchParams.get('token') || '',
      128
    );

    if (!receipt) {
      return NextResponse.json(
        { error: 'Missing ballot receipt token, nullifier, or commitment hash.' },
        { status: 400 }
      );
    }

    const result = await verifyBallotReceiptInIndexer(receipt);
    return NextResponse.json({
      success: true,
      queriedReceipt: receipt,
      ...result,
    });
  } catch {
    return NextResponse.json(
      { error: 'Ballot receipt verification failed.' },
      { status: 500 }
    );
  }
}
