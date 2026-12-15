import { NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/indexer/explorerGraphql';

/**
 * Serves the official Aequitas Nexus Foundation Runtime Release Manifest
 * for reproducible build & WASM :code Blake2-256 verification on /code-trust.
 */
export async function GET(request: Request) {
  const clientIp = request.headers.get('x-forwarded-for') || '127.0.0.1';
  const rate = checkRateLimit(`manifest:${clientIp}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  return NextResponse.json({
    success: true,
    foundation: 'Aequitas Nexus Foundation',
    repository: 'https://github.com/aequitasnexusfoundation/aequitas-core',
    consensusEngine: 'Aura (Slot-Based Block Authoring) + GRANDPA Finality',
    blockTimeSeconds: 6,
    releases: [
      {
        version: 'v1.0.0',
        specName: 'solochain-template-runtime',
        specVersion: 104,
        implVersion: 1,
        compiler: 'rustc 1.81.0 (wasm32-unknown-unknown) + srtool reproducible build',
        publishedAt: '2026-01-15T00:00:00Z',
        verifiedPallets: [
          {
            name: 'HaoRegistry',
            crateName: 'pallet-hao-registry',
            version: '1.0.0',
            purpose: 'On-chain HOA registration, jurisdiction tags, and CC&R / Bylaws SHA-256 fingerprints.',
          },
          {
            name: 'HaoCredentials',
            crateName: 'pallet-hao-credentials',
            version: '1.0.0',
            purpose: 'Parcel standing registry and soulbound non-transferable governance role credentials.',
          },
          {
            name: 'HaoReferenda',
            crateName: 'pallet-hao-referenda',
            version: '1.0.0',
            purpose: '7-track statutory governance rules, public weighted voting, ZK secret ballot commitments, and tally certification.',
          },
          {
            name: 'HaoAuditRecords',
            crateName: 'pallet-hao-audit-records',
            version: '1.0.0',
            purpose: 'Immutable 32-byte SHA-256 document proof anchoring and superseding amendment lineage.',
          },
        ],
      },
    ],
  });
}
