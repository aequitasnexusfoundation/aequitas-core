import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  getTrustedClientIp,
  isValid32ByteHex,
  verifyBallotReceiptInIndexer,
} from '@/lib/indexer/explorerGraphql';

export async function GET(request: Request) {
  const clientIp = getTrustedClientIp(request);
  const rate = checkRateLimit(`verify-ballot:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const receipt = (
      searchParams.get('receipt') ||
      searchParams.get('token') ||
      ''
    ).trim();

    if (!receipt || !isValid32ByteHex(receipt)) {
      return NextResponse.json(
        {
          error:
            'Invalid ballot receipt format. Expected a 32-byte (64 hex character) nullifier, commitment, or extrinsic hash.',
        },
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
