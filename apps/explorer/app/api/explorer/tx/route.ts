import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  isValid32ByteHex,
  normalize32ByteHex,
  isValidBlockHeight,
  fetchEventsByExtrinsicOrBlock,
} from '@/lib/indexer/explorerGraphql';

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`tx:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const hashRaw = searchParams.get('hash') || '';
    const blockRaw = searchParams.get('block') || '';

    if (hashRaw && isValid32ByteHex(hashRaw)) {
      const extrinsicHash = normalize32ByteHex(hashRaw);
      const records = await fetchEventsByExtrinsicOrBlock({ extrinsicHash });
      return NextResponse.json({
        success: true,
        extrinsicHash,
        ...records,
      });
    }

    if (blockRaw && isValidBlockHeight(blockRaw)) {
      const blockNumber = parseInt(blockRaw.trim(), 10);
      const records = await fetchEventsByExtrinsicOrBlock({ blockNumber });
      return NextResponse.json({
        success: true,
        blockNumber,
        ...records,
      });
    }

    return NextResponse.json(
      { error: 'Provide a valid 32-byte extrinsic hash or numeric block height.' },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to fetch extrinsic or block records.' },
      { status: 500 }
    );
  }
}
