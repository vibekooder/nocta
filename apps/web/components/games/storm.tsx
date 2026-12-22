'use client';

import { STORM_BUY_PRICE, STORM_EYE_PAYS, STORM_FREE_SPINS, STORM_MAX_FREE_SPINS, STORM_MAX_WIN, STORM_PAYS, STORM_RETRIGGER_SPINS, STORM_SYMBOLS } from '@nocta/fair';
import { EpicGame } from '../epic/epic-game';
import { StormStage } from '../epic/storm-stage';
import type { Hud } from '../epic/stage';
import { Art } from '../game-art';
import { PayTable } from './slot-kit';

const NAMES = ['Leaf rune', 'Tide rune', 'Dusk rune', 'Ember rune', 'Horn', 'Drum', 'Hammer', 'Helm'];
const make = (c: HTMLCanvasElement, onHud: (h: Hud) => void) => new StormStage(c, onHud);

export function StormGame() {
  return (
    <EpicGame code="storm" title="Stormclaw" blurb="Eight or more of a symbol anywhere pay and vanish. The storm cat throws lightning that turns symbols into orbs, and every orb multiplies the win."
      make={make} topMultiple={STORM_MAX_WIN} price={STORM_BUY_PRICE} bonus={`${STORM_FREE_SPINS} free spins`} ratio={5 / 6} extra={272} multiplierLabel="Orbs" note={
        <PayTable title="Pays and rules" heads={['8 to 9', '10 to 11', '12 or more']} rows={STORM_PAYS.map((pays, i) => ({ key: STORM_SYMBOLS[i]!, icon: <Art name={STORM_SYMBOLS[i]!} />, name: NAMES[i]!, pays })).reverse()}>
          <p><b className="text-ink">Orbs</b> show 2× to 500× and stay on the board while it tumbles. When nothing pays any more, they are added up and multiply the spin’s win.</p>
          <p><b className="text-ink">Lightning:</b> after a winning tumble the cat may strike and turn one to three symbols into orbs.</p>
          <p><b className="text-ink">Storm eyes:</b> 4, 5 or 6 anywhere pay {STORM_EYE_PAYS.map((p) => `${p / 100}×`).join(', ')} and start {STORM_FREE_SPINS} free spins. There the orbs of every winning spin add to a charge that never drops and multiplies each win. Three eyes add {STORM_RETRIGGER_SPINS} spins, up to {STORM_MAX_FREE_SPINS} in all.</p>
          <p><b className="text-ink">Maximum win</b> is {STORM_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% was measured over millions of simulated rounds. It is a long-run average, not a forecast for one session.</p>
        </PayTable>
      } />
  );
}
