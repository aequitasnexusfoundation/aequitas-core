import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  isValid32ByteHex,
  normalize32ByteHex,
  verifyDocumentHashInIndexer,
} from '@/lib/indexer/explorerGraphql';
import { getAuditRecordOnChain } from '@aequitas-nexus-foundation/sdk';

const RPC_URL =
  process.env.POLKADOT_RPC_URL ||
  process.env.NEXT_PUBLIC_CHAIN_RPC_WS ||
  'ws://127.0.0.1:9944';

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`verify-doc:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawHash = (searchParams.get('hash') || '').trim();

    if (!rawHash || !isValid32ByteHex(rawHash)) {
      return NextResponse.json(
        { error: 'Invalid SHA-256 hash format. Expected a 32-byte (64 hex character) digest.' },
        { status: 400 }
      );
    }

    const normalizedHash = normalize32ByteHex(rawHash);
    const indexedResult = await verifyDocumentHashInIndexer(normalizedHash);

    // Direct RPC Storage Verification if recordId is found or if hash itself is a recordId
    let onChainRecord: any = null;
    const candidateRecordId = indexedResult.anchoredRecords[0]?.recordId || normalizedHash;
    try {
      onChainRecord = await getAuditRecordOnChain(candidateRecordId, RPC_URL);
    } catch {}

    return NextResponse.json({
      success: true,
      queriedHash: normalizedHash,
      ...indexedResult,
      onChainRecord,
    });
  } catch {
    return NextResponse.json(
      { error: 'Document verification query failed.' },
      { status: 500 }
    );
  }
}
