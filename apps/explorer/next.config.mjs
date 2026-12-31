/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@aequitas-nexus-foundation/sdk'],
  serverExternalPackages: [
    '@polkadot/api',
    '@polkadot/keyring',
    '@polkadot/util',
    '@polkadot/util-crypto',
  ],
  output: 'standalone',
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';
    // TODO(security): Migrate script-src to Next.js per-request CSP nonces to drop 'unsafe-inline'.
    const scriptSrc = isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'"
      : "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";
    const connectSrc = isDev
      ? "connect-src 'self' wss://rpc.aequitasnexus.foundation wss://rpc-qa.aequitasnexus.foundation https://aequitasnexus.foundation ws://127.0.0.1:9944 ws://localhost:9944 http://127.0.0.1:9944"
      : "connect-src 'self' wss://rpc.aequitasnexus.foundation wss://rpc-qa.aequitasnexus.foundation https://aequitasnexus.foundation";

    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https://aequitasnexus.foundation; ${connectSrc}; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none';${isDev ? '' : ' upgrade-insecure-requests;'}`,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
