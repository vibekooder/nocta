import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';
import { SandboxBanner } from '@nocta/ui';
import type { Metadata, Viewport } from 'next';
import { AppShell } from '@/components/app-shell';
import { SessionProvider } from '@/components/session-provider';

export const metadata: Metadata = {
  title: { default: 'Raika', template: '%s · Raika' },
  description: 'Raika: a provably fair crypto casino. Sandbox build, demo funds only.',
  icons: { icon: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#070817' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SandboxBanner />
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
