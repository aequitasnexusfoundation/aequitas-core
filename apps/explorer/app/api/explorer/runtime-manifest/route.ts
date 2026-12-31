import { NextResponse } from 'next/server';
import { checkRateLimit, getTrustedClientIp } from '@/lib/indexer/explorerGraphql';
import runtimeReleases from '../../../../../../runtime-releases.json';

/**
 * Serves the official Aequitas Nexus Foundation Runtime Release Manifest
 * directly from repository-tracked `runtime-releases.json` for reproducible
 * build & WASM `:code` Blake2-256 verification on `/code-trust`.
 */
export async function GET(request: Request) {
  const clientIp = getTrustedClientIp(request);
  const rate = checkRateLimit(`manifest:${clientIp}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  return NextResponse.json(
    {
      success: true,
      ...runtimeReleases,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=60',
      },
    }
  );
}
