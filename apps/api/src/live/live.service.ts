import { fromMinor, HOUSE_CATS, type ChatMessage, type FeedRow, type LiveSnapshot } from '@nocta/contracts';
import { HttpException, HttpStatus, Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { createHash, randomInt } from 'node:crypto';
import type { AuthUser } from '../auth/request-context.js';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { RedisService } from '../redis/redis.service.js';
import { botRound } from './bots.js';
import { conversation, replyTo } from './cats.js';
import { ChatService } from './chat.service.js';
import { FeedService } from './feed.service.js';

const MAX_STREAMS = 2000;
const MAX_STREAMS_PER_IP = 20;
/** Under the 30 s idle limit of the web proxy and the 60 s of nginx. */
const HEARTBEAT_MS = 15_000;
const PRESENCE_MS = 40_000;
const WINDOW_SECONDS = 30;
/** Bots stay quiet while at least this many real bets landed in the last WINDOW_SECONDS. */
const BUSY = 15;
const BIG_MULTIPLIER = 20;
const BIG_CRASH = 25;
/** Pause between house cat conversations, longer while people are talking. */
const CATS_EVERY_S = [35, 80] as const;
const CATS_POLITE_S = [120, 240] as const;
const PUZZLE_EVERY_S = 8 * 60;
const PUZZLE_OPEN_S = 3 * 60;
const PUZZLE_WORDS = ['plinko', 'roulette', 'blackjack', 'baccarat', 'coinflip', 'towers', 'lantern', 'whiskers', 'multiplier', 'jackpot', 'tabby', 'diamond'];

interface Client { res: Response; ip: string; key: string }
type LiveEvent = { type: 'bet'; data: FeedRow } | { type: 'chat'; data: ChatMessage } | { type: 'chat-remove'; data: { id: number } };

/**
 * One server-sent event stream per open page, carrying bets, chat, totals and the online count.
 * Chat and bot rows travel over Redis pub/sub so every API instance delivers them; real bets are read
 * from the database by each instance, so only rounds whose transaction committed are ever shown.
 */
@Injectable()
export class LiveService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Live');
  private readonly clients = new Set<Client>();
  private readonly prefix: string;
  private readonly seen = new Map<string, number>();
  private sub?: Redis;
  private timer?: NodeJS.Timeout;
  private readonly pending = new Set<NodeJS.Timeout>();
  private busy = false;
  private lastBeat = 0;
  private lastPrune = 0;

  constructor(
    private readonly db: DbService,
    private readonly redis: RedisService,
    private readonly feed: FeedService,
    private readonly chat: ChatService,
    @Inject(ENV) private readonly env: Env,
  ) {
    // Several databases can share one Redis (tests next to dev), so keys carry the database name.
    this.prefix = `live:${new URL(env.DATABASE_URL).pathname.slice(1)}:`;
  }

  async onModuleInit() {
    this.sub = this.redis.client.duplicate();
    this.sub.on('error', (e) => this.log.warn(e.message));
    this.sub.on('message', (_channel, raw) => {
      const e = JSON.parse(raw) as LiveEvent;
      this.write(e.type, e.data);
    });
    await this.sub.subscribe(`${this.prefix}events`);
    if (this.env.LIVE_TICK_MS > 0) {
      this.timer = setInterval(() => {
        if (this.busy) return;
        this.busy = true;
        this.tick().catch((e) => this.log.error(e)).finally(() => { this.busy = false; });
      }, this.env.LIVE_TICK_MS);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    for (const t of this.pending) clearTimeout(t);
    this.sub?.disconnect();
    for (const c of this.clients) c.res.end(); // open streams would keep the server from closing
    this.clients.clear();
  }

  // ------------------------------------------------------------ stream
  async open(res: Response, ip: string, userAgent: string) {
    if (this.clients.size >= MAX_STREAMS || [...this.clients].filter((c) => c.ip === ip).length >= MAX_STREAMS_PER_IP) {
      throw new HttpException('Too many live connections', HttpStatus.TOO_MANY_REQUESTS);
    }
    const client: Client = { res, ip, key: createHash('sha256').update(`${ip}|${userAgent}`).digest('hex').slice(0, 24) };
    this.clients.add(client);
    res.on('close', () => this.clients.delete(client));
    try {
      await this.touch([client.key]);
      const snapshot = await this.snapshot();
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform', // no-transform stops the web proxy from gzip-buffering
        'X-Accel-Buffering': 'no',
        Connection: 'keep-alive',
      });
      res.write(`event: hello\ndata: ${JSON.stringify(snapshot)}\n\n`);
    } catch (e) {
      this.clients.delete(client);
      throw e;
    }
  }

  async snapshot(): Promise<LiveSnapshot> {
    const [real, bots, chat, totals, online] = await Promise.all([this.feed.latest(), this.recentBots(), this.chat.history(), this.feed.totals(), this.online()]);
    const bets = [...real, ...bots].sort((a, b) => b.settledAt.localeCompare(a.settledAt));
    return { bets, chat, totals, online };
  }

  private write(type: string, data: unknown) {
    const frame = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of this.clients) {
      if (!c.res.headersSent) continue; // still waiting for its snapshot
      if (c.res.writableLength > 512 * 1024) { c.res.destroy(); continue; } // a reader that stopped reading
      c.res.write(frame);
    }
  }

  private publish(e: LiveEvent) { return this.redis.client.publish(`${this.prefix}events`, JSON.stringify(e)); }

  // ------------------------------------------------------------ presence
  /** People online: distinct address and browser pairs with a page open in the last PRESENCE_MS. */
  online() { return this.redis.client.zcount(`${this.prefix}online`, Date.now() - PRESENCE_MS, '+inf'); }

  private async touch(keys: string[]) {
    if (keys.length === 0) return;
    const key = `${this.prefix}online`;
    await this.redis.client.multi().zadd(key, ...keys.flatMap((k) => [Date.now(), k])).zremrangebyscore(key, 0, Date.now() - PRESENCE_MS).expire(key, 120).exec();
  }

  // ------------------------------------------------------------ chat
  async send(user: AuthUser, body: string) {
    const message = await this.chat.send(user, body);
    await this.publish({ type: 'chat', data: message });
    await this.checkPuzzle(message);
    await this.redis.client.set(`${this.prefix}people-talking`, '1', 'EX', 180);
    if (this.env.LIVE_BOTS) await this.answer(user.id, message);
    return message;
  }

  async removeMessage(actor: { id: string; ip: string | null }, id: number) {
    await this.chat.remove(actor, id);
    await this.publish({ type: 'chat-remove', data: { id } });
    return { ok: true };
  }

  private async say(body: string, cat?: string) { await this.publish({ type: 'chat', data: await this.chat.say(body, cat) }); }

  /** Runs something a little later, unless the server stops first. */
  private later(ms: number, fn: () => Promise<unknown>) {
    const t = setTimeout(() => { this.pending.delete(t); fn().catch((e) => this.log.error(e)); }, ms);
    this.pending.add(t);
  }

  /** A greeting gets one welcome an hour; asking whether the cats are bots always gets the truth. */
  private async answer(userId: string, m: ChatMessage) {
    const reply = replyTo(m.name, m.body);
    if (!reply || (reply.kind === 'greeting' && !(await this.once(`hello:${userId}`, 3600)))) return;
    this.later(this.env.LIVE_TICK_MS > 0 ? 1500 + randomInt(2000) : 0, () => this.say(reply.body, HOUSE_CATS[randomInt(HOUSE_CATS.length)]));
  }

  private async catsTalk() {
    const last = await this.db.one<{ crash_point: string }>("SELECT crash_point::text FROM crash_round WHERE status = 'crashed' ORDER BY crashed_at DESC LIMIT 1");
    const t = await this.feed.totals();
    conversation({ crash: last ? Number(last.crash_point) : null, rounds: t.rounds, crashRounds: t.crashRounds, top: t.topMultiplier })
      .forEach((line, i) => this.later(i * (3000 + randomInt(3000)), () => this.say(line.body, line.name)));
  }

  /** True for the first caller across all instances. */
  private async once(name: string, seconds: number) {
    return (await this.redis.client.set(`${this.prefix}once:${name}`, '1', 'EX', seconds, 'NX')) === 'OK';
  }

  // ------------------------------------------------------------ loop
  async tick(now = Date.now()) {
    if (now - this.lastPrune > 3_600_000) { this.lastPrune = now; await this.chat.prune(); }
    if (this.clients.size === 0) { this.seen.clear(); return; } // nobody is watching
    if (now - this.lastBeat >= HEARTBEAT_MS) {
      this.lastBeat = now;
      await this.touch([...new Set([...this.clients].map((c) => c.key))]);
      this.write('pulse', { totals: await this.feed.totals(), online: await this.online() });
    }

    const recent = await this.feed.latest({ sinceSeconds: WINDOW_SECONDS, limit: 100 });
    for (const row of recent.reverse()) {
      if (this.seen.has(row.id)) continue;
      this.seen.set(row.id, now);
      this.write('bet', row);
      if (row.multiplier >= BIG_MULTIPLIER && await this.once(`win:${row.id}`, 3600)) {
        await this.say(`${row.player} hit ${row.multiplier.toFixed(2)}× on ${row.gameName} and got ${fromMinor(row.payout, row.decimals, 8)} ${row.currency}.`);
      }
    }
    for (const [id, at] of this.seen) if (now - at > 2 * WINDOW_SECONDS * 1000) this.seen.delete(id);

    await this.announceCrash();
    if (await this.once('puzzle', PUZZLE_EVERY_S)) await this.openPuzzle();
    if (!this.env.LIVE_BOTS) return;
    if (recent.length < BUSY && await this.once(`bot:${Math.floor(now / 1000)}`, 5)) {
      // None to three rounds a second at uneven moments, so rows do not arrive like a metronome.
      for (let n = [0, 1, 1, 1, 2, 2, 3][randomInt(7)]!; n > 0; n--) this.later(randomInt(950), () => this.playBot());
    }
    const [min, max] = (await this.redis.client.exists(`${this.prefix}people-talking`)) ? CATS_POLITE_S : CATS_EVERY_S;
    if (await this.once('cats', randomInt(min, max))) await this.catsTalk();
  }

  private async announceCrash() {
    const r = await this.db.one<{ id: string; crash_point: string }>(
      `SELECT id, crash_point::text FROM crash_round WHERE status = 'crashed' AND crash_point >= $1 AND crashed_at > now() - make_interval(secs => $2)
        ORDER BY crashed_at DESC LIMIT 1`, [BIG_CRASH, WINDOW_SECONDS]);
    if (r && await this.once(`crash:${r.id}`, 3600)) await this.say(`The Crash room just climbed to ${Number(r.crash_point).toFixed(2)}×.`);
  }

  // ------------------------------------------------------------ word puzzle, for fun and without a prize
  async openPuzzle(word = PUZZLE_WORDS[randomInt(PUZZLE_WORDS.length)]!) {
    const letters = [...word];
    do {
      for (let i = letters.length - 1; i > 0; i--) { const j = randomInt(i + 1); [letters[i], letters[j]] = [letters[j]!, letters[i]!]; }
    } while (letters.join('') === word);
    await this.redis.client.set(`${this.prefix}puzzle`, word, 'EX', PUZZLE_OPEN_S);
    await this.say(`Word puzzle, just for fun: unscramble ${letters.join('').toUpperCase()}. First right answer in chat gets the glory.`);
  }

  private async checkPuzzle(m: ChatMessage) {
    const key = `${this.prefix}puzzle`;
    const word = await this.redis.client.get(key);
    if (word && m.body.toLowerCase() === word && (await this.redis.client.del(key)) === 1) await this.say(`${m.name} got it first: ${word.toUpperCase()}. Nice one!`);
  }

  // ------------------------------------------------------------ labelled demo bots
  private async playBot() {
    const row = botRound();
    const key = `${this.prefix}bots`;
    await this.redis.client.multi().lpush(key, JSON.stringify(row)).ltrim(key, 0, 19).expire(key, 600).exec();
    await this.publish({ type: 'bet', data: row });
  }

  private async recentBots(): Promise<FeedRow[]> {
    if (!this.env.LIVE_BOTS) return [];
    return (await this.redis.client.lrange(`${this.prefix}bots`, 0, 19)).map((x) => JSON.parse(x) as FeedRow);
  }
}
