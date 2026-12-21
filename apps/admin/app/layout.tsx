import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';
import { SandboxBanner } from '@nocta/ui';
import type { Metadata, Viewport } from 'next';
import { Shell } from '@/components/shell';

export const metadata: Metadata = {
  title: { default: 'Raika admin', template: '%s · Raika admin' },
  robots: { index: false, follow: false },
  icons: { icon: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#070817' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SandboxBanner />
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
