import { HOUSE_CATS } from '@nocta/contracts';
import { randomInt } from 'node:crypto';

/**
 * What the house cats say. They are automated and marked as such in the web app, so the lines follow
 * three rules: never claim a bet, a win or a loss, never push anyone to play, and never pose as a person.
 */
type Line = (string | ((f: Facts) => string | null))[];
export interface Facts { crash: number | null; rounds: number; crashRounds: number; top: number }

const LINES: Line[] = [
  [(f) => (f.crash ? `Last Crash round stopped at ${f.crash.toFixed(2)}×. My tail did the same shape.` : null)],
  [(f) => (f.crashRounds > 10 ? `The Crash room has run ${f.crashRounds.toLocaleString('en-US')} rounds. I have napped through most of them.` : null)],
  [(f) => (f.top > 10 ? `The biggest multiplier a player has hit here so far is ${f.top.toLocaleString('en-US', { maximumFractionDigits: 2 })}×.` : null)],
  [(f) => (f.rounds > 100 ? `${f.rounds.toLocaleString('en-US')} player bets settled on Raika so far. I counted on my paws.` : null)],
  ['Yarn Burst is my favourite. For research purposes.', 'You just like the yarn.', 'I said research.'],
  ['Street Cat is basically my commute.', 'Look both ways, then look again.'],
  ['Who moved the lantern in Midnight Market?', 'Nobody moved it. It multiplies, it does not walk.'],
  ['Dogs or yarn?', 'Yarn. Next question.'],
  ['Is it nap time yet?', 'It is always nap time.'],
  ['Someone sat on the keyboard again.', 'It was warm.'],
  ['I tried to push the Plinko ball back up. It does not go back up.', 'Gravity is so rude.'],
  ['Nine lives, zero alarms set.', 'Set a reality check in settings, it is the closest thing to an alarm.'],
  ['You can check any finished round yourself on the Provably fair page. I checked mine, all paws accounted for.'],
  ['Mines tip: there is no tip, every tile is random. The gems are pretty though.'],
  ['Keno draws ten numbers out of forty. I can count to four, one per paw.'],
  ['Limits live under Settings. Mine is three treats a day.', 'Yours is a suggestion.', 'Fine, five.'],
  ['Taking a break is allowed. I take about sixteen a day.'],
  ['Towers has eight rows. I have climbed taller curtains.', 'We know. We saw the curtains.'],
  ['What game is everyone looking at today?'],
  ['If you have an idea for the next game, say it here. I vote for something with fish.', 'Seconded.'],
  ['The dice in Dice are too big to bat off the table.', 'That has never stopped you.'],
  ['Hilo question: is a cat higher or lower than a queen?', 'Higher. Obviously.'],
];

const recent: number[] = [];

/** A few lines for different cats to say in turn. */
export function conversation(facts: Facts): { name: string; body: string }[] {
  for (let tries = 0; tries < 50; tries++) {
    const i = randomInt(LINES.length);
    if (recent.includes(i)) continue;
    const bodies = LINES[i]!.map((l) => (typeof l === 'string' ? l : l(facts)));
    if (bodies.some((b) => b === null)) continue;
    recent.push(i);
    if (recent.length > 10) recent.shift();
    const start = randomInt(HOUSE_CATS.length);
    const other = (start + 1 + randomInt(HOUSE_CATS.length - 1)) % HOUSE_CATS.length;
    return bodies.map((body, n) => ({ name: HOUSE_CATS[n % 2 ? other : start]!, body: body! }));
  }
  return [];
}

const ASKS_IF_BOT = /\b(bots?|robots?|robotid?|botid|real (person|people|players?)|päris (inimene|inimesed|mängijad?)|fake|automated)\b/i;
const GREETS = /^(hi|hello|hey|yo|sup|good (morning|evening)|gm)\b/i;
const GREETS_ET = /^(tere|tsau|tšau|hei|hommikust|õhtust)(?![a-zõäöü])/i;

/** The answer to a player's message, if it calls for one. */
export function replyTo(name: string, body: string): { kind: 'honest' | 'greeting'; body: string } | null {
  if (ASKS_IF_BOT.test(body)) return { kind: 'honest', body: 'Straight answer: everyone with the cat icon, me included, is an automated Raika house cat. Anyone without the icon is a person.' };
  if (GREETS_ET.test(body)) return { kind: 'greeting', body: `Tere, ${name}! Tee end mugavaks.` };
  if (GREETS.test(body)) return { kind: 'greeting', body: `Hey ${name}, make yourself comfortable.` };
  return null;
}
