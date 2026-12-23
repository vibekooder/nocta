export interface RpcTx { hash: string; to: string | null; value: string }
export interface RpcBlock { number: string; hash: string; baseFeePerGas?: string; transactions: RpcTx[] }
export interface RpcLog { address: string; topics: string[]; data: string; blockNumber: string; blockHash: string; transactionHash: string; logIndex: string; removed?: boolean }
export interface RpcReceipt { status: string; blockHash: string; blockNumber: string; gasUsed: string; effectiveGasPrice: string; logs: RpcLog[] }

export const SEPOLIA = 'ethereum-sepolia';
export const SEPOLIA_CHAIN_ID = 11155111n;
/** keccak256("Transfer(address,address,uint256)") */
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export const hex = (n: number | bigint) => `0x${n.toString(16)}`;
/** An address as a 32-byte word, as it appears in log topics and call data. */
export const addressWord = (a: string) => a.slice(2).toLowerCase().padStart(64, '0');
export const topicAddress = (topic: string) => `0x${topic.slice(-40).toLowerCase()}`;

/** JSON-RPC transport. Tests swap in a fake chain. */
export interface EvmRpc {
  call<T>(method: string, params: unknown[]): Promise<T>;
}
export const EVM_RPC = Symbol('EVM_RPC');

/** The node answered with an error, as opposed to not answering. */
export class RpcError extends Error {}

export class HttpEvmRpc implements EvmRpc {
  private id = 0;
  constructor(private readonly url: string) {}
  async call<T>(method: string, params: unknown[]): Promise<T> {
    const res = await fetch(this.url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { message: string } };
    if (body.error) throw new RpcError(`${method}: ${body.error.message}`);
    return body.result as T;
  }
}

/** Refuses to go on when the node is not on Sepolia. */
export async function assertSepolia(rpc: EvmRpc) {
  const id = BigInt(await rpc.call<string>('eth_chainId', []));
  if (id !== SEPOLIA_CHAIN_ID) throw new Error(`RPC answered chain id ${id}, expected Sepolia (${SEPOLIA_CHAIN_ID}). Refusing to use it.`);
}

/** The receipt, only if its block is still part of the chain. */
export async function canonicalReceipt(rpc: EvmRpc, txHash: string): Promise<RpcReceipt | null> {
  const receipt = await rpc.call<RpcReceipt | null>('eth_getTransactionReceipt', [txHash]);
  if (!receipt) return null;
  const block = await rpc.call<RpcBlock | null>('eth_getBlockByNumber', [receipt.blockNumber, false]);
  return block && block.hash.toLowerCase() === receipt.blockHash.toLowerCase() ? receipt : null;
}

/** True when the receipt shows `token` moving exactly `amount` to `to`. */
export function transferred(receipt: RpcReceipt, token: string, to: string, amount: bigint) {
  return receipt.logs.some((l) => l.address.toLowerCase() === token.toLowerCase() && l.topics[0] === TRANSFER_TOPIC && l.topics.length === 3
    && topicAddress(l.topics[2]!) === to.toLowerCase() && BigInt(l.data) === amount);
}
