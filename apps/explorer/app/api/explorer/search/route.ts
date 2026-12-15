import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  isValid32ByteHex,
  normalize32ByteHex,
  isValidBlockHeight,
  sanitizeSearchTerm,
  verifyDocumentHashInIndexer,
  verifyBallotReceiptInIndexer,
  fetchEventsByExtrinsicOrBlock,
  fetchAssociationsDirectory,
  fetchReferendaList,
} from '@/lib/indexer/explorerGraphql';
import {
  parseCharterIdInput,
  parseReferendumDocketInput,
} from '@/lib/privacy/charterAnonymizer';

export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`search:${clientIp}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawQuery = (searchParams.get('q') || '').trim();
    if (!rawQuery) {
      return NextResponse.json({ error: 'Missing search query parameter q.' }, { status: 400 });
    }

    // 1. Referendum Docket ID (e.g., "AQ-REF-0064-0001", "AQ-REF-0001", "Ref #1", "64-1")
    const docketInput = parseReferendumDocketInput(rawQuery);
    if (docketInput) {
      const targetRefPath =
        docketInput.compositeId || String(docketInput.referendumId);
      return NextResponse.json({
        success: true,
        matchedType: 'REFERENDUM_DOCKET',
        redirectUrl: `/referenda/${encodeURIComponent(targetRefPath)}`,
      });
    }

    // 2. On-Chain Charter ID (e.g., "AQ-FL-0064", "AQ-0064", "HOA #64")
    const charterHaoId = parseCharterIdInput(rawQuery);
    if (charterHaoId !== null && charterHaoId > 0) {
      return NextResponse.json({
        success: true,
        matchedType: 'CHARTER_ID',
        redirectUrl: `/registry/${charterHaoId}`,
      });
    }

    // 3. Numeric Block Number
    if (isValidBlockHeight(rawQuery)) {
      return NextResponse.json({
        success: true,
        matchedType: 'BLOCK_NUMBER',
        redirectUrl: `/blocks/${rawQuery}`,
      });
    }

    // 4. 32-Byte Cryptographic Hex Hash (Charter Hash, Docket Hash, Document, Ballot Receipt, Extrinsic)
    if (isValid32ByteHex(rawQuery)) {
      const hex = normalize32ByteHex(rawQuery);
      const [charterMatch, refMatch, docMatch, ballotMatch, txMatch] = await Promise.all([
        fetchAssociationsDirectory(hex, undefined, 5, 0),
        fetchReferendaList(undefined, 'ALL', 5, 0, hex),
        verifyDocumentHashInIndexer(hex),
        verifyBallotReceiptInIndexer(hex),
        fetchEventsByExtrinsicOrBlock({ extrinsicHash: hex }),
      ]);

      if (charterMatch.associations.length === 1) {
        return NextResponse.json({
          success: true,
          matchedType: 'CHARTER_HASH',
          redirectUrl: `/registry/${charterMatch.associations[0].haoId}`,
        });
      }

      if (refMatch.referenda.length === 1) {
        return NextResponse.json({
          success: true,
          matchedType: 'REFERENDUM_DOCKET_HASH',
          redirectUrl: `/referenda/${encodeURIComponent(refMatch.referenda[0].id)}`,
        });
      }

      if (docMatch.found) {
        return NextResponse.json({
          success: true,
          matchedType: 'DOCUMENT_HASH',
          redirectUrl: `/verify-document?hash=${encodeURIComponent(hex)}`,
        });
      }

      if (ballotMatch.found) {
        return NextResponse.json({
          success: true,
          matchedType: 'BALLOT_RECEIPT',
          redirectUrl: `/verify-ballot?receipt=${encodeURIComponent(hex)}`,
        });
      }

      if (
        txMatch.stateEvents.length > 0 ||
        txMatch.anchoredRecords.length > 0 ||
        txMatch.secretBallots.length > 0 ||
        txMatch.publicVotes.length > 0
      ) {
        return NextResponse.json({
          success: true,
          matchedType: 'EXTRINSIC_HASH',
          redirectUrl: `/tx/${encodeURIComponent(hex)}`,
        });
      }

      return NextResponse.json({
        success: true,
        matchedType: 'HASH_INSPECT',
        redirectUrl: `/verify-document?hash=${encodeURIComponent(hex)}`,
      });
    }

    // 5. Exact Legal HOA Name or Exact Referendum Proposal Title Match (Anti-Scraper)
    const cleanTerm = sanitizeSearchTerm(rawQuery, 120);
    const [assocResults, refResults] = await Promise.all([
      fetchAssociationsDirectory(cleanTerm, undefined, 5, 0),
      fetchReferendaList(undefined, 'ALL', 5, 0, cleanTerm),
    ]);

    if (refResults.referenda.length === 1) {
      return NextResponse.json({
        success: true,
        matchedType: 'EXACT_REFERENDUM_TITLE',
        redirectUrl: `/referenda/${encodeURIComponent(refResults.referenda[0].id)}`,
      });
    }

    if (assocResults.associations.length === 1) {
      return NextResponse.json({
        success: true,
        matchedType: 'EXACT_CHARTER_NAME',
        redirectUrl: `/registry/${assocResults.associations[0].haoId}`,
      });
    }

    return NextResponse.json({
      success: true,
      matchedType: 'REGISTRY_SEARCH',
      redirectUrl: `/registry?q=${encodeURIComponent(cleanTerm)}`,
    });
  } catch {
    return NextResponse.json({ error: 'Search evaluation failed.' }, { status: 500 });
  }
}
