import { GAME_THEME, type ArtName } from '@/components/game-art';
import { GAMES } from './nav';

export type Game = (typeof GAMES)[number];
const tagged = (...tags: string[]) => tags.flatMap((t) => GAMES.filter((g) => GAME_THEME[g.slug]?.tag === t));

/** Newest first. Put a new game at the front when it ships. */
const NEWEST: readonly string[] = ['storm', 'ember', 'abyss', 'temple', 'haul', 'ways', 'triple', 'balloon', 'race', 'crates', 'alley', 'gems', 'cups', 'rps', 'scratch', 'poker', 'sicbo', 'bigsix', 'versus'];

/** The shelves of the casino, in the order the menu, the home page and the lobby show them. */
export const SHELVES: { id: string; label: string; art: ArtName; games: readonly Game[] }[] = [
  { id: 'slots', label: 'Slots', art: 'storm', games: tagged('Slot') },
  { id: 'originals', label: 'Originals', art: 'dice', games: tagged('Live room', 'Original') },
  { id: 'tables', label: 'Table games', art: 'blackjack', games: tagged('Table') },
  { id: 'new', label: 'New releases', art: 'star', games: NEWEST.flatMap((s) => GAMES.filter((g) => g.slug === s)) },
];
export const shelf = (id: string) => SHELVES.find((s) => s.id === id)!;
export const shelfHref = (id: string) => `/casino?view=${id}`;
