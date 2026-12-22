import type { Metadata } from 'next';
import { Lobby } from './lobby';

export const metadata: Metadata = { title: 'Casino' };

export default async function CasinoPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const { view } = await searchParams;
  return <Lobby view={typeof view === 'string' ? view : undefined} />;
}
