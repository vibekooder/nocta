import type { MetadataRoute } from 'next';

/** Lets a phone put Raika on its home screen and open it full screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Raika', short_name: 'Raika', description: 'Provably fair games with play money.', start_url: '/', display: 'standalone',
    background_color: '#090b20', theme_color: '#070817',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  };
}
