import { decodeFunctionData, parseAbi, parseTransaction, recoverTransactionAddress, keccak256 } from 'viem';
import { addressWord, RpcError, TRANSFER_TOPIC, type EvmRpc, type RpcLog, type RpcReceipt } from '../src/chain/evm-rpc.js';

export const USDC = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
const ERC20 = parseAbi(['function transfer(address to, uint256 amount) returns (bool)']);
const h = (n: number | bigint) => `0x${n.toString(16)}`;
const lc = (s: string) => s.toLowerCase();

interface Tx { hash: string; to: string | null; value: bigint; from?: string; nonce?: number; maxFee?: bigint; token?: { to: string; amount: bigint } }
interface Block { hash: string; txs: Tx[]; logs: RpcLog[] }

/**
 * A small in-memory Sepolia. It checks signatures, nonces, chain ids and balances the way a node
 * does, so tests see the same refusals. Set the public switches to make it misbehave.
 */
export class FakeChain implements EvmRpc {
  chainId = 11155111n;
  head = 1000;
  baseFee = 10n ** 9n;
  blocks = new Map<number, Block>();
  receipts = new Map<string, RpcReceipt>();
  eth = new Map<string, bigint>();
  usdc = new Map<string, bigint>();
  nonces = new Map<string, number>();
  mempool: Tx[] = [];
  sent: string[] = [];
  /** Destinations whose transfers fail: 'estimate' is seen beforehand, 'mined' only once included. */
  rejects = new Map<string, 'estimate' | 'mined'>();
  /** Accept a transaction, then answer with an error, as when the connection breaks. */
  loseReply = false;
  /** Forget incoming transactions and never mine them. */
  ignoreSends = false;
  private seq = 0;

  hashOf(n: number) { return this.blocks.get(n)?.hash ?? `0x${n.toString(16).padStart(64, '0')}`; }
  private newHash(fill: string) { return `0x${(++this.seq).toString(16).padStart(8, '0')}${fill.repeat(28)}`; }
  private count(a: string) { return this.nonces.get(lc(a)) ?? 0; }

  /** Mines a block with these incoming transfers plus everything valid in the mempool. Returns the hashes of the incoming ones. */
  mine(incoming: { to: string | null; value: bigint; token?: boolean }[] = []) {
    const n = ++this.head;
    const block: Block = { hash: this.newHash('ab'), txs: [], logs: [] };
    this.blocks.set(n, block);
    const include = (tx: Tx, ok: boolean, gas: bigint) => {
      const logs: RpcLog[] = ok && tx.token ? [{
        address: lc(USDC), topics: [TRANSFER_TOPIC, `0x${addressWord(tx.from ?? `0x${'9'.repeat(40)}`)}`, `0x${addressWord(tx.token.to)}`], data: `0x${tx.token.amount.toString(16).padStart(64, '0')}`,
        blockNumber: h(n), blockHash: block.hash, transactionHash: tx.hash, logIndex: h(block.logs.length),
      }] : [];
      block.txs.push(tx); block.logs.push(...logs);
      this.receipts.set(tx.hash, { status: ok ? '0x1' : '0x0', blockHash: block.hash, blockNumber: h(n), gasUsed: h(gas), effectiveGasPrice: h(this.baseFee), logs });
    };
    const hashes = incoming.map((t) => {
      const tx: Tx = { hash: this.newHash('cd'), to: t.token ? USDC : t.to, value: t.token ? 0n : t.value, ...(t.token ? { token: { to: t.to!, amount: t.value } } : {}) };
      include(tx, true, 21_000n);
      return tx.hash;
    });
    // Highest offer first for the same nonce, as real block builders do.
    for (const tx of [...this.mempool].sort((a, b) => a.nonce! - b.nonce! || Number(b.maxFee! - a.maxFee!))) {
      const from = lc(tx.from!);
      if (tx.nonce !== this.count(from) || tx.maxFee! < this.baseFee) continue;
      const to = lc(tx.token?.to ?? tx.to!);
      const ok = !this.rejects.has(to);
      const gas = tx.token ? 52_000n : 21_000n;
      this.nonces.set(from, tx.nonce! + 1);
      this.eth.set(from, (this.eth.get(from) ?? 0n) - gas * this.baseFee - (ok ? tx.value : 0n));
      if (ok && tx.token) this.usdc.set(from, (this.usdc.get(from) ?? 0n) - tx.token.amount);
      include(tx, ok, gas);
    }
    this.mempool = this.mempool.filter((t) => t.nonce! >= this.count(t.from!));
    return hashes;
  }
  mineEmpty(k: number) { for (let i = 0; i < k; i++) this.mine(); }

  /** A reorg: the block at this height becomes another one, without its transactions. */
  replaceBlock(n: number) {
    for (const t of this.blocks.get(n)?.txs ?? []) this.receipts.delete(t.hash);
    this.blocks.set(n, { hash: this.newHash('ef'), txs: [], logs: [] });
  }

  private async send(raw: `0x02${string}`) {
    const t = parseTransaction(raw);
    const from = await recoverTransactionAddress({ serializedTransaction: raw });
    const hash = keccak256(raw);
    if (BigInt(t.chainId) !== this.chainId) throw new RpcError('invalid chain id');
    if (this.mempool.some((m) => m.hash === hash)) throw new RpcError('already known');
    if ((t.nonce ?? 0) < this.count(from)) throw new RpcError('nonce too low');
    const cost = (t.value ?? 0n) + t.gas! * t.maxFeePerGas!;
    if ((this.eth.get(lc(from)) ?? 0n) < cost) throw new RpcError('insufficient funds');
    this.sent.push(hash);
    if (!this.ignoreSends) {
      const args = t.data ? decodeFunctionData({ abi: ERC20, data: t.data }).args : null;
      this.mempool.push({ hash, from, nonce: t.nonce ?? 0, to: t.to!, value: t.value ?? 0n, maxFee: t.maxFeePerGas!, ...(args ? { token: { to: args[0], amount: args[1] } } : {}) });
    }
    if (this.loseReply) throw new Error('socket hang up');
    return hash;
  }

  private find(hash: string) {
    return this.mempool.find((t) => t.hash === hash) ?? [...this.blocks.values()].flatMap((b) => b.txs).find((t) => t.hash === hash);
  }

  async call<T>(method: string, params: unknown[]): Promise<T> {
    const p = params as string[];
    const answer = async (): Promise<unknown> => {
      switch (method) {
        case 'eth_chainId': return h(this.chainId);
        case 'eth_blockNumber': return h(this.head);
        case 'eth_getBlockByNumber': {
          const n = p[0] === 'latest' ? this.head : Number(BigInt(p[0]!));
          if (n > this.head) return null;
          return { number: h(n), hash: this.hashOf(n), baseFeePerGas: h(this.baseFee), transactions: (this.blocks.get(n)?.txs ?? []).map((t) => ({ hash: t.hash, to: t.to, value: h(t.value) })) };
        }
        case 'eth_getLogs': {
          const f = params[0] as { address: string; fromBlock: string; toBlock: string };
          const out: RpcLog[] = [];
          for (let n = Number(f.fromBlock); n <= Number(f.toBlock); n++) out.push(...(this.blocks.get(n)?.logs ?? []));
          return out;
        }
        case 'eth_getTransactionReceipt': return this.receipts.get(p[0]!) ?? null;
        case 'eth_getTransactionByHash': { const t = this.find(p[0]!); return t ? { hash: t.hash, to: t.to, value: h(t.value) } : null; }
        case 'eth_maxPriorityFeePerGas': return h(10n ** 8n);
        case 'eth_getBalance': return h(this.eth.get(lc(p[0]!)) ?? 0n);
        case 'eth_getTransactionCount': {
          const mined = this.count(p[0]!);
          return h(p[1] === 'pending' ? mined + this.mempool.filter((t) => lc(t.from!) === lc(p[0]!)).length : mined);
        }
        case 'eth_call': return h(this.usdc.get(`0x${(params[0] as { data: string }).data.slice(-40)}`) ?? 0n);
        case 'eth_estimateGas': {
          const c = params[0] as { to: string; data?: string };
          const to = c.data ? `0x${c.data.slice(34, 74)}` : lc(c.to);
          if (this.rejects.get(to) === 'estimate') throw new RpcError('execution reverted');
          return h(c.data ? 52_000 : 21_000);
        }
        case 'eth_sendRawTransaction': return this.send(p[0] as `0x02${string}`);
        default: throw new Error(`unexpected ${method}`);
      }
    };
    return (await answer()) as T;
  }
}
