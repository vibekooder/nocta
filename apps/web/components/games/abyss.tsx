'use client';

import { ABYSS_BUY_PRICE, ABYSS_FREE_SPINS, ABYSS_MAX_FREE_SPINS, ABYSS_MAX_WIN, ABYSS_PAYS, ABYSS_RETRIGGER_SPINS, ABYSS_SYMBOLS, ABYSS_TOP_SPOT, ABYSS_TRIGGER } from '@nocta/fair';
import { AbyssStage } from '../epic/abyss-stage';
import { EpicGame } from '../epic/epic-game';
import type { Hud } from '../epic/stage';
import { Art } from '../game-art';
import { PayTable } from './slot-kit';

const NAMES = ['Starfish', 'Conch', 'Coral', 'Jellyfish', 'Pufferfish', 'Seahorse', 'Diving helmet'];
const make = (c: HTMLCanvasElement, onHud: (h: Hud) => void) => new AbyssStage(c, onHud);

export function AbyssGame() {
  return (
    <EpicGame code="abyss" title="Abyss Eight" blurb="Five or more touching symbols pay and sink away. Cells that keep winning double their multiplier, and the kraken sweeps the board with a tentacle."
      make={make} topMultiple={ABYSS_MAX_WIN} price={ABYSS_BUY_PRICE} bonus={`${ABYSS_FREE_SPINS} free spins`} ratio={1} extra={232} note={
        <PayTable title="Pays and rules" heads={['5 to 6', '7 to 8', '9 to 11', '12 to 14', '15 up']} rows={ABYSS_PAYS.map((pays, i) => ({ key: ABYSS_SYMBOLS[i]!, icon: <Art name={ABYSS_SYMBOLS[i]!} />, name: NAMES[i]!, pays })).reverse()}>
          <p><b className="text-ink">Glowing cells:</b> a cell that has paid lights up. The next win on it makes it 2×, and every one after that doubles it, up to {ABYSS_TOP_SPOT}×. A group is multiplied by the sum of the multipliers under it.</p>
          <p><b className="text-ink">The kraken</b> may sweep every symbol of one kind off a quiet board, so new ones can fall in.</p>
          <p><b className="text-ink">Free spins:</b> {ABYSS_TRIGGER} or more pearls give {ABYSS_FREE_SPINS}. Glowing cells then keep their multiplier from spin to spin. Four more pearls add {ABYSS_RETRIGGER_SPINS} spins, up to {ABYSS_MAX_FREE_SPINS} in all.</p>
          <p><b className="text-ink">Maximum win</b> is {ABYSS_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% was measured over millions of simulated rounds. It is a long-run average, not a forecast for one session.</p>
        </PayTable>
      } />
  );
}
