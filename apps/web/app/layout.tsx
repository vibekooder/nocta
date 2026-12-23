import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';
import { SandboxBanner } from '@nocta/ui';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { AppShell } from '@/components/app-shell';
import { LiveProvider } from '@/components/live-provider';
import { SessionProvider } from '@/components/session-provider';

export const metadata: Metadata = {
  title: { default: 'Raika', template: '%s · Raika' },
  description: 'Raika: a provably fair crypto casino. Sandbox build, demo funds only.',
  icons: { icon: '/icon.svg', apple: '/icon-192.png' },
  appleWebApp: { capable: true, title: 'Raika', statusBarStyle: 'black-translucent' },
};
export const viewport: Viewport = { themeColor: '#070817', viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render per request so each page gets the CSP nonce from proxy.ts.
  await connection();
  return (
    <html lang="en">
      <body>
        <SandboxBanner />
        <SessionProvider>
          <LiveProvider>
            <AppShell>{children}</AppShell>
          </LiveProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
