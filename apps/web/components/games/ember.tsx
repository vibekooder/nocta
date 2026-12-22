'use client';

import { EMBER_BUY_PRICE, EMBER_FREE_SPINS, EMBER_MAX_FREE_SPINS, EMBER_MAX_WIN, EMBER_PAYS, EMBER_RETRIGGER_SPINS, EMBER_SYMBOLS, EMBER_TRIGGER } from '@nocta/fair';
import { EmberStage } from '../epic/ember-stage';
import { EpicGame } from '../epic/epic-game';
import type { Hud } from '../epic/stage';
import { Art } from '../game-art';
import { PayTable } from './slot-kit';

const NAMES = ['Jade shard', 'Ice shard', 'Violet shard', 'Amber shard', 'Goblet', 'Shield', 'Sword', 'Wyrm crown'];
const make = (c: HTMLCanvasElement, onHud: (h: Hud) => void) => new EmberStage(c, onHud);

export function EmberGame() {
  return (
    <EpicGame code="ember" title="Ember Wyrm" blurb="Six reels and 4,096 ways. The dragon breathes on a reel and it burns wild from top to bottom, with a multiplier of its own."
      make={make} topMultiple={EMBER_MAX_WIN} price={EMBER_BUY_PRICE} bonus={`${EMBER_FREE_SPINS} free spins`} ratio={4 / 6} extra={312} note={
        <PayTable title="Pays and rules" heads={['3', '4', '5', '6']} rows={EMBER_PAYS.map((pays, i) => ({ key: EMBER_SYMBOLS[i]!, icon: <Art name={EMBER_SYMBOLS[i]!} />, name: NAMES[i]!, pays })).reverse()}>
          <p>A symbol on three or more reels in a row from the left pays the amount shown for each way through it. The <b className="text-ink">dragon eye</b> is wild and lands on the four middle reels.</p>
          <p><b className="text-ink">Dragon breath</b> can set one to three middle reels on fire. A burning reel is wild on all four rows and multiplies the ways through it by 1, 2, 3 or 5.</p>
          <p><b className="text-ink">Free spins:</b> {EMBER_TRIGGER} or more eggs give {EMBER_FREE_SPINS}. The dragon always breathes on the first one. A burning reel then burns to the end, and each new breath on it raises its multiplier by one. Three more eggs add {EMBER_RETRIGGER_SPINS} spins, up to {EMBER_MAX_FREE_SPINS} in all.</p>
          <p><b className="text-ink">Maximum win</b> is {EMBER_MAX_WIN.toLocaleString('en-US')}× the bet. The return of about 96% was measured over millions of simulated rounds. It is a long-run average, not a forecast for one session.</p>
        </PayTable>
      } />
  );
}
