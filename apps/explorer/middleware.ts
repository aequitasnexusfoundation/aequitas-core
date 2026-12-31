import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Constant-time string comparison safe for the Next.js Edge Runtime
 * (avoids Node-only crypto.timingSafeEqual while preventing timing side-channels).
 */
function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Origin Lock-Down Middleware (Cloudflare -> Cloud Run)
 *
 * In production, Cloudflare's Request Header Transform Rule injects
 * `X-Explorer-Origin-Secret` on proxied traffic for explorer*.aequitasnexus.foundation.
 * Direct hits to the underlying `*.run.app` origin URL without the matching secret
 * fail closed with HTTP 403.
 */
export function middleware(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production') {
    return NextResponse.next();
  }

  const expectedSecret = process.env.EXPLORER_ORIGIN_SECRET;
  const presentedSecret = request.headers.get('x-explorer-origin-secret') || '';

  if (!expectedSecret || !presentedSecret || !constantTimeEqual(presentedSecret, expectedSecret)) {
    return new NextResponse('Forbidden', {
      status: 403,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
