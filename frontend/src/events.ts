import { useQuery } from "@tanstack/react-query";
import { createPublicClient, http, keccak256, parseAbi, toHex, type Address } from "viem";
import { logsRpcUrl, protocolAddress, protocolStartBlock, selectedChain } from "./config";
import { readCache, writeCache } from "./utils/cache";

/**
 * Payment history read straight from the contract's event log, with no server in between.
 * The first visit scans from the deployment block; the result is kept in the browser, so
 * later visits only read the blocks added since.
 */
export const protocolEvents = parseAbi([
  "event ParticipantRegistered(address indexed account, address indexed sponsor, uint64 indexed memberId, uint64 joinedAt)",
  "event RewardCredited(address indexed account, uint256 amount, bytes32 indexed reason)",
  "event RewardPaid(address indexed account, uint256 gross, uint256 net)",
  "event Claimed(address indexed account, uint256 gross, uint256 net, uint256 royalty, uint256 development)",
  "event PoolIncomeQueued(address indexed account, uint8 indexed pool, uint8 level, uint256 amount)",
]);

type Base = { block: number; index: number; tx: string };
/** Amounts are decimal strings and addresses are lower case, so events can be cached as they are. */
export type ProtocolEvent = Base & (
  | { type: "join"; account: Address; sponsor: Address; memberId: string }
  | { type: "credit"; account: Address; amount: string; reason: string }
  | { type: "withdrawal"; account: Address; gross: string; net: string; royalty: string; development: string }
  | { type: "pool"; account: Address; pool: number; level: number; amount: string }
);
export type EventOf<T extends ProtocolEvent["type"]> = Extract<ProtocolEvent, { type: T }>;

const REASONS = [
  "DIRECT_INCOME", "TEN_LEVEL_UPLINE", "REENTRY", "WEEKLY_SUPERSTAR", "SINGLE_LEG_INCOME",
  "WORKING_LEVEL_INCOME", "NON_WORKING_MATRIX_INCOME", "FIVE_STAR_ROYALTY", "STAR_CLUB_ROYALTY",
];
const reasonByHash = new Map(REASONS.map(name => [keccak256(toHex(name)) as string, name]));

/** PublicNode, the default event RPC, refuses requests covering more than 50,000 blocks. */
const MAX_RANGE = 45_000;
const PARALLEL = 5;
/** Blocks this close to the head are read again each time instead of being cached, in case they are reorganised. */
const UNSETTLED = 30;
/** Public RPCs are load balanced: the node answering getLogs may be a block or two behind the reported head. */
const NODE_LAG = 2;

type LogClient = {
  getBlockNumber: (args: { cacheTime: number }) => Promise<bigint>;
  getLogs: (args: { address: Address; events: typeof protocolEvents; strict: true; fromBlock: bigint; toBlock: bigint }) => Promise<readonly RawLog[]>;
};
type RawLog = { eventName: string; args: unknown; blockNumber: bigint; logIndex: number; transactionHash: string };
export type EventCache = { through: number; events: ProtocolEvent[] };

export function decodeEvent(log: RawLog): ProtocolEvent {
  const args = log.args as Record<string, bigint | number | string>;
  const base = { block: Number(log.blockNumber), index: log.logIndex, tx: log.transactionHash };
  const account = String(args.account).toLowerCase() as Address;
  switch (log.eventName) {
    case "ParticipantRegistered":
      return { ...base, type: "join", account, sponsor: String(args.sponsor).toLowerCase() as Address, memberId: String(args.memberId) };
    case "RewardCredited":
      return { ...base, type: "credit", account, amount: String(args.amount), reason: reasonByHash.get(String(args.reason).toLowerCase()) ?? String(args.reason) };
    case "PoolIncomeQueued":
      return { ...base, type: "pool", account, pool: Number(args.pool), level: Number(args.level), amount: String(args.amount) };
    case "Claimed":
      return { ...base, type: "withdrawal", account, gross: String(args.gross), net: String(args.net), royalty: String(args.royalty), development: String(args.development) };
    case "RewardPaid": {
      // Automatic payments carry the same 15% royalty and 5% development shares as a withdrawal.
      const gross = BigInt(args.gross), net = BigInt(args.net), royalty = gross * 1_500n / 10_000n;
      return { ...base, type: "withdrawal", account, gross: String(gross), net: String(net), royalty: String(royalty), development: String(gross - net - royalty) };
    }
    default:
      throw new Error(`Unexpected event ${log.eventName}`);
  }
}

/** Reads every event after `cache.through`. `save` receives settled progress, so an interrupted scan resumes. */
export async function syncEvents(client: LogClient, address: Address, cache: EventCache, save: (cache: EventCache) => Promise<void>, { lag = NODE_LAG, signal }: { lag?: number; signal?: AbortSignal } = {}): Promise<ProtocolEvent[]> {
  const head = Number(await client.getBlockNumber({ cacheTime: 0 })) - lag;
  const settled = head - UNSETTLED;
  const events = [...cache.events];
  const read = async (from: number, to: number) =>
    (await client.getLogs({ address, events: protocolEvents, strict: true, fromBlock: BigInt(from), toBlock: BigInt(to) })).map(decodeEvent);

  let cursor = cache.through + 1;
  while (cursor <= settled) {
    signal?.throwIfAborted();
    const ranges: [number, number][] = [];
    for (; ranges.length < PARALLEL && cursor <= settled; cursor += MAX_RANGE) ranges.push([cursor, Math.min(cursor + MAX_RANGE - 1, settled)]);
    for (const found of await Promise.all(ranges.map(([from, to]) => read(from, to)))) events.push(...found);
    await save({ through: ranges[ranges.length - 1][1], events: [...events] });
  }
  const tail = Math.max(cache.through, settled) + 1;
  if (tail <= head) events.push(...await read(tail, head));
  return events;
}

const client = logsRpcUrl ? createPublicClient({ chain: selectedChain, transport: http(logsRpcUrl, { retryCount: 4, retryDelay: 400 }) }) : undefined;
const cacheKey = `${protocolAddress}:${protocolStartBlock}`;
/** A private chain restarts from block 1 with the same address, so its events are never cached. */
const cacheable = !/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(logsRpcUrl);

/** Every payment-related event of the contract, oldest first. Shared by all history views. */
export function useProtocolEvents(enabled = true) {
  return useQuery({
    queryKey: ["protocol-events", cacheKey],
    enabled,
    refetchInterval: 20_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      if (!client || !protocolAddress || protocolStartBlock === undefined) throw new Error("VITE_PROTOCOL_START_BLOCK is required to read payment history");
      const cache = (cacheable ? await readCache<EventCache>(cacheKey) : undefined) ?? { through: protocolStartBlock - 1, events: [] };
      return syncEvents(client as unknown as LogClient, protocolAddress, cache, async next => { if (cacheable) await writeCache(cacheKey, next); }, { signal, lag: cacheable ? NODE_LAG : 0 });
    },
  });
}
