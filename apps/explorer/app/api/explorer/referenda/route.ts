import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  clampPagination,
  sanitizeSearchTerm,
  fetchReferendaList,
  fetchReferendumDetail,
} from '@/lib/indexer/explorerGraphql';
import {
  parseReferendumDocketInput,
  formatShieldedReferendumTitle,
  isPublicTransparencyOptIn,
} from '@/lib/privacy/charterAnonymizer';
import { getReferendumOnChain } from '@aequitas-nexus-foundation/sdk';

const RPC_URL =
  process.env.POLKADOT_RPC_URL ||
  process.env.NEXT_PUBLIC_CHAIN_RPC_WS ||
  'ws://127.0.0.1:9944';

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`referenda:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');

    if (idParam && /^[\w-]{1,64}$/.test(idParam.trim())) {
      const rawId = idParam.trim();
      const parsedDocket = parseReferendumDocketInput(rawId);
      const lookupId =
        parsedDocket?.compositeId ||
        (parsedDocket ? String(parsedDocket.referendumId) : rawId);

      const detail = await fetchReferendumDetail(lookupId);

      let onChainReferendum: any = null;
      const numericId = /^\d+$/.test(lookupId)
        ? parseInt(lookupId, 10)
        : detail.referendum?.referendumId;

      if (numericId) {
        try {
          const rawChainRef = await getReferendumOnChain(numericId, RPC_URL);
          if (rawChainRef && typeof rawChainRef === 'object') {
            const haoId = detail.referendum?.haoId || Number(rawChainRef.haoId) || 1;
            const optIn = isPublicTransparencyOptIn(haoId);
            onChainReferendum = {
              ...rawChainRef,
              title: optIn
                ? rawChainRef.title
                : detail.referendum?.title ||
                  formatShieldedReferendumTitle(
                    haoId,
                    numericId,
                    Number(rawChainRef.trackId) || 1
                  ),
              docketId: detail.referendum?.docketId,
              docketHash: detail.referendum?.docketHash,
            };
          }
        } catch {}
      }

      return NextResponse.json({
        success: true,
        ...detail,
        onChainReferendum,
      });
    }

    const haoIdRaw = searchParams.get('haoId');
    const haoId = haoIdRaw && /^\d{1,8}$/.test(haoIdRaw) ? parseInt(haoIdRaw, 10) : undefined;
    const status = sanitizeSearchTerm(searchParams.get('status') || 'ALL', 32);
    const search = sanitizeSearchTerm(searchParams.get('q') || '', 120);
    const { page, limit, offset } = clampPagination(
      searchParams.get('page'),
      searchParams.get('limit'),
      25,
      100
    );

    const list = await fetchReferendaList(haoId, status, limit, offset, search);
    return NextResponse.json({
      success: true,
      ...list,
      page,
      limit,
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to query referenda records.' },
      { status: 500 }
    );
  }
}
