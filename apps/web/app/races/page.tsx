import type { Metadata } from 'next';
import { RacesView } from '@/components/compete/races-view';

export const metadata: Metadata = { title: 'Races & raffle' };

export default function RacesPage() { return <RacesView />; }
