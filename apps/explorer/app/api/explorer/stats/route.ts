import { NextResponse } from 'next/server';
import {
  fetchExplorerOverview,
  checkRateLimit,
  clampPagination,
} from '@/lib/indexer/explorerGraphql';
import { getCurrentChainBlockNumber } from '@aequitas-nexus-foundation/sdk';

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`stats:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const { limit } = clampPagination(1, searchParams.get('limit'), 15, 50);

    const [overview, rpcBestBlock] = await Promise.all([
      fetchExplorerOverview(limit),
      getCurrentChainBlockNumber(
        process.env.POLKADOT_RPC_URL || process.env.NEXT_PUBLIC_CHAIN_RPC_WS
      ),
    ]);

    return NextResponse.json({
      success: true,
      rpcBestBlock,
      ...overview,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Unable to load explorer overview statistics.' },
      { status: 500 }
    );
  }
}
