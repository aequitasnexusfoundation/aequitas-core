import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  clampPagination,
  sanitizeSearchTerm,
  fetchAssociationsDirectory,
  fetchAssociationDetail,
  type IndexedAssociation,
  type IndexedTrackConfig,
} from '@/lib/indexer/explorerGraphql';
import {
  formatCharterId,
  computeCharterNameHash,
  isPublicTransparencyOptIn,
} from '@/lib/privacy/charterAnonymizer';
import {
  queryHaoFromChain,
  queryNextHaoId,
  queryAllTrackConfigsFromChain,
} from '@aequitas-nexus-foundation/sdk';

const RPC_URL =
  process.env.POLKADOT_RPC_URL ||
  process.env.NEXT_PUBLIC_CHAIN_RPC_WS ||
  'ws://127.0.0.1:9944';

function parseChainNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  return parseInt(String(val).replace(/,/g, ''), 10) || 0;
}

function isZeroHash(h?: string | null): boolean {
  if (!h) return true;
  return h === '0x' || /^0x0+$/.test(h);
}

async function mergeWithOnChainAssociation(
  haoId: number,
  indexed: IndexedAssociation | null,
  chainRaw: any,
  indexedParcelCount = 0
): Promise<IndexedAssociation | null> {
  if (!indexed && (!chainRaw || typeof chainRaw !== 'object')) {
    return null;
  }

  const chainParcels = chainRaw ? parseChainNumber(chainRaw.totalParcels) : 0;
  const chainCreatedBlock = chainRaw
    ? parseChainNumber(chainRaw.createdAt ?? chainRaw.registeredAt)
    : 0;
  const chainBylaws = chainRaw?.bylawsHash ? String(chainRaw.bylawsHash) : '0x';
  const chainCcr = chainRaw?.ccrHash ? String(chainRaw.ccrHash) : '0x';
  const chainCreator = chainRaw?.creator || chainRaw?.sysHaoAdmin || '';

  const bestTotalParcels = Math.max(
    indexed?.totalParcels ?? 0,
    chainParcels,
    indexedParcelCount
  );

  const jurisdiction =
    indexed?.jurisdiction ||
    (chainRaw?.jurisdiction && String(chainRaw.jurisdiction)) ||
    'FloridaCh720';

  const optIn = isPublicTransparencyOptIn(haoId);
  const chainCharterId = formatCharterId(haoId, jurisdiction);

  // Compute deterministic Charter Hash from the true underlying name before masking
  const rawKnownName =
    (chainRaw?.name && String(chainRaw.name)) ||
    indexed?.name ||
    `Association #${haoId}`;
  const charterHash =
    indexed?.charterHash || (await computeCharterNameHash(haoId, rawKnownName));

  return {
    id: indexed?.id || String(haoId),
    haoId,
    name: optIn ? rawKnownName : `Charter ${chainCharterId}`,
    chainCharterId,
    charterHash,
    isAnonymized: !optIn,
    jurisdiction,
    bylawsHash: !isZeroHash(indexed?.bylawsHash)
      ? indexed!.bylawsHash
      : !isZeroHash(chainBylaws)
        ? chainBylaws
        : indexed?.bylawsHash || chainBylaws || '0x',
    ccrHash: !isZeroHash(indexed?.ccrHash)
      ? indexed!.ccrHash
      : !isZeroHash(chainCcr)
        ? chainCcr
        : indexed?.ccrHash || chainCcr || '0x',
    totalParcels: bestTotalParcels,
    creator:
      !isZeroHash(indexed?.creator) && indexed?.creator
        ? indexed.creator
        : chainCreator || indexed?.creator || 'On-Chain Registry',
    createdAtBlock:
      (indexed?.createdAtBlock && indexed.createdAtBlock > 0
        ? indexed.createdAtBlock
        : chainCreatedBlock) || 0,
    createdAtTimestamp: indexed?.createdAtTimestamp || new Date().toISOString(),
  };
}

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`registry:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const haoIdParam = searchParams.get('haoId');

    // Single HOA Detail Mode (Subsquid + Direct On-Chain RPC Merge + Privacy Shield)
    if (haoIdParam && /^\d{1,8}$/.test(haoIdParam.trim())) {
      const haoId = parseInt(haoIdParam.trim(), 10);

      const [indexed, onChainAssociationRaw, onChainTracksRaw] = await Promise.all([
        fetchAssociationDetail(haoId),
        queryHaoFromChain(haoId, RPC_URL).catch(() => null),
        queryAllTrackConfigsFromChain(haoId, RPC_URL).catch(() => []),
      ]);

      const mergedAssociation = await mergeWithOnChainAssociation(
        haoId,
        indexed.association,
        onChainAssociationRaw,
        indexed.indexedParcelCount
      );

      let mergedTracks: IndexedTrackConfig[] = indexed.tracks;
      if (
        mergedTracks.length === 0 &&
        Array.isArray(onChainTracksRaw) &&
        onChainTracksRaw.length > 0
      ) {
        mergedTracks = onChainTracksRaw.map((t: any) => ({
          id: `${haoId}-track-${t.trackId}`,
          haoId,
          trackId: parseChainNumber(t.trackId),
          name: String(t.name || `Track #${t.trackId}`),
          minQuorumPpm: parseChainNumber(t.minQuorumPpm),
          minApprovalPpm: parseChainNumber(t.minApprovalPpm),
          votingPeriodBlocks: parseChainNumber(t.votingPeriodBlocks),
          privacyMode: String(t.privacyMode || 'PublicSigned'),
          updatedAtBlock: 0,
          updatedAtTimestamp: new Date().toISOString(),
        }));
      }

      // Mask plaintext name on raw chain object as well unless opted in
      const safeOnChainAssociation =
        onChainAssociationRaw && typeof onChainAssociationRaw === 'object'
          ? {
              ...(onChainAssociationRaw as Record<string, unknown>),
              name: mergedAssociation?.name,
              chainCharterId: mergedAssociation?.chainCharterId,
              charterHash: mergedAssociation?.charterHash,
            }
          : null;

      return NextResponse.json({
        success: true,
        haoId,
        ...indexed,
        association: mergedAssociation,
        tracks: mergedTracks,
        onChainAssociation: safeOnChainAssociation,
      });
    }

    // Directory Listing Mode
    const search = sanitizeSearchTerm(searchParams.get('q') || '', 80);
    const jurisdiction = sanitizeSearchTerm(searchParams.get('jurisdiction') || 'ALL', 40);
    const { page, limit, offset } = clampPagination(
      searchParams.get('page'),
      searchParams.get('limit'),
      25,
      100
    );

    const directory = await fetchAssociationsDirectory(search, jurisdiction, limit, offset);

    // Enrich any indexed associations that have 0 parcels or 0 createdAtBlock with live on-chain data
    if (directory.associations.length > 0) {
      const enriched = await Promise.all(
        directory.associations.map(async (assoc) => {
          if (assoc.totalParcels > 0 && assoc.createdAtBlock > 0) {
            return assoc;
          }
          try {
            const chainRaw = await queryHaoFromChain(assoc.haoId, RPC_URL);
            return (
              (await mergeWithOnChainAssociation(assoc.haoId, assoc, chainRaw, 0)) ||
              assoc
            );
          } catch {
            return assoc;
          }
        })
      );

      return NextResponse.json({
        success: true,
        source: 'SUBSQUID_AND_RPC',
        associations: enriched,
        totalCount: directory.totalCount,
        page,
        limit,
      });
    }

    // If indexer returned 0 associations and no search filter, attempt direct RPC fallback
    if (directory.associations.length === 0 && !search) {
      try {
        const nextId = await queryNextHaoId(RPC_URL);
        const fallbackList: IndexedAssociation[] = [];
        const startId = Math.max(1, nextId - 20);
        for (let id = startId; id < nextId; id++) {
          const raw: any = await queryHaoFromChain(id, RPC_URL);
          if (raw && typeof raw === 'object' && raw.name) {
            const merged = await mergeWithOnChainAssociation(id, null, raw, 0);
            if (merged) fallbackList.push(merged);
          }
        }
        if (fallbackList.length > 0) {
          return NextResponse.json({
            success: true,
            source: 'RPC_DIRECT',
            associations: fallbackList,
            totalCount: fallbackList.length,
            page: 1,
            limit,
          });
        }
      } catch {}
    }

    return NextResponse.json({
      success: true,
      source: 'SUBSQUID_INDEXER',
      ...directory,
      page,
      limit,
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to query HOA registry.' },
      { status: 500 }
    );
  }
}
