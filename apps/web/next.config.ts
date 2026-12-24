import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@nocta/ui'],
  // The browser talks only to this origin; /api is proxied to the NestJS API, so the
  // session cookie is first-party and no CORS is involved.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000'}/:path*` }];
  },
  // The mailbox moved; links in older messages keep working.
  async redirects() {
    return [{ source: '/sandbox/mailbox', destination: '/mailbox', permanent: true }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        // The Content-Security-Policy header (with a per-request nonce) is set in proxy.ts.
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }];
  },
};
export default config;
