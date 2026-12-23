import type { Address } from "viem";
import type { EventOf, ProtocolEvent } from "./events";
import type { ClubFund, CreditSource, IncomeHistory, LedgerEntry, LedgerFilter, LedgerPage, PoolSource } from "./income";
import { memberCode, tokenUnit } from "./utils/format";

/** Views over the contract's events. Plain functions, so they can be tested without a chain. */
const UPLINE_PERCENT = ["10%", "4%", "2%", "0.5%", "0.5%", "0.5%", "0.5%", "0.5%", "0.5%"];
/** Single-Leg Upline 1 and Upline 2 amounts per level, in tenths of USDT (contract `_singleLegUplines`). */
const SINGLE_LEG_U1_TENTHS = [2, 4, 6, 8, 10, 20, 50, 100, 200, 400];
const SINGLE_LEG_U2_TENTHS = [1, 2, 4, 6, 8, 10, 40, 50, 150, 150];
const POOL_NAMES: Record<number, string> = { 1: "Single-Leg", 2: "Working", 3: "Non-Working" };

const ofType = <T extends ProtocolEvent["type"]>(events: ProtocolEvent[], type: T) => events.filter((event): event is EventOf<T> => event.type === type);
const newestFirst = (a: ProtocolEvent, b: ProtocolEvent) => b.block - a.block || b.index - a.index;

/** How many levels below `account` the member sits (1 = direct), or undefined beyond `max`. */
function depthBelow(joins: Map<string, EventOf<"join">>, account: string, member: string, max = 10) {
  let current: string | undefined = member;
  for (let depth = 1; depth <= max && current; depth++) {
    const sponsor: string | undefined = joins.get(current)?.sponsor;
    if (sponsor === account) return depth;
    current = sponsor;
  }
  return undefined;
}

/**
 * Explains where a credit came from. The event carries no source, but a registration in the
 * same transaction identifies the member who triggered direct and upline income.
 */
function creditSource(reason: string, account: string, joined: EventOf<"join"> | undefined, joins: Map<string, EventOf<"join">>): CreditSource {
  const member = joined && { address: joined.account, memberId: joined.memberId };
  const label = member ? `member #${memberCode(member.memberId)}` : "a member";
  switch (reason) {
    case "DIRECT_INCOME": return { member, depth: 1, note: `From your direct ${label} joining (80% of their 10 USDT Working share)` };
    case "TEN_LEVEL_UPLINE": {
      const depth = joined ? depthBelow(joins, account, joined.account) : undefined;
      const Label = label[0].toUpperCase() + label.slice(1);
      return depth && depth > 1
        ? { member, depth, note: `${Label} joined ${depth} levels below you · your Level ${depth - 1} upline share (${UPLINE_PERCENT[depth - 2]})` }
        : { member, depth, note: `${Label} joining in your team · upline share` };
    }
    case "REENTRY": return { member, note: `Non-Working re-entry cycle, triggered by ${label} joining your team` };
    case "WORKING_LEVEL_INCOME": return { note: "Your Working levels and U1–U9 shares from your team" };
    case "SINGLE_LEG_INCOME": return { note: "Your Single-Leg levels and upline shares from two levels below you" };
    case "NON_WORKING_MATRIX_INCOME": return { note: "Your Non-Working levels and U1–U9 shares from your team" };
    case "STAR_CLUB_ROYALTY": return { note: "Your rank club's share of 3% of every member's withdrawal" };
    case "FIVE_STAR_ROYALTY": return { note: "Your Phoenix Club's weighted share of 3% of every member's withdrawal" };
    case "WEEKLY_SUPERSTAR": return { note: "Your equal share of the Weekly Superstar fund, 1 USDT from every entry" };
    default: return { note: "Protocol reward" };
  }
}

const joinsByAccount = (events: ProtocolEvent[]) => new Map(ofType(events, "join").map(join => [join.account as string, join]));

/** Income credits and withdrawals of one account, newest first, paged. */
export function buildLedger(events: ProtocolEvent[], address: Address, filter: LedgerFilter, pageSize: number): LedgerPage {
  const account = address.toLowerCase();
  const kind = filter.reason ? "credit" : filter.kind;
  const rows = events.filter((event): event is EventOf<"credit" | "withdrawal"> =>
    event.account === account && (event.type === "credit" ? kind !== "withdrawal" && (!filter.reason || event.reason === filter.reason) : event.type === "withdrawal" && kind !== "credit"),
  ).sort(newestFirst);
  const joins = joinsByAccount(events);
  const joinByTx = new Map([...joins.values()].map(join => [join.tx, join]));
  return {
    page: filter.page, pageSize, total: rows.length,
    entries: rows.slice((filter.page - 1) * pageSize, filter.page * pageSize).map((row): LedgerEntry => {
      const base = { blockNumber: String(row.block), txHash: row.tx, logIndex: row.index };
      return row.type === "credit"
        ? { ...base, kind: "credit", reason: row.reason, amount: row.amount, net: null, royalty: null, development: null, source: creditSource(row.reason, account, joinByTx.get(row.tx), joins) }
        : { ...base, kind: "withdrawal", reason: null, amount: row.gross, net: row.net, royalty: row.royalty, development: row.development, source: null };
    }),
  };
}

/** The latest income credits of one account. */
export function buildRecent(events: ProtocolEvent[], address: Address, limit = 25): IncomeHistory["recent"] {
  const account = address.toLowerCase();
  return ofType(events, "credit").filter(event => event.account === account).sort(newestFirst).slice(0, limit)
    .map(event => ({ reason: event.reason, amount: event.amount, blockNumber: String(event.block), txHash: event.tx }));
}

/**
 * Where an account's pool income came from: its own pool levels, and its share of levels reached by
 * members below it (Single-Leg: Upline 1–2; Working / Non-Working: U1 10%, U2–U9 1.25% each).
 */
export function buildPoolSources(events: ProtocolEvent[], address: Address, pool: number): PoolSource[] {
  const account = address.toLowerCase();
  const joins = joinsByAccount(events);
  const maxDepth = pool === 1 ? 2 : 9;
  // A level is queued once per account; if a rule change re-queued it, the latest event is the one that stands.
  const seen = new Set<string>();
  const items: PoolSource[] = [];
  for (const row of ofType(events, "pool").filter(event => event.pool === pool).sort(newestFirst)) {
    const own = row.account === account;
    const depth = own ? undefined : depthBelow(joins, account, row.account, maxDepth);
    const key = `${row.account}:${row.level}`;
    if ((!own && !depth) || seen.has(key)) continue;
    seen.add(key);
    const amount = BigInt(row.amount);
    const memberId = joins.get(row.account)?.memberId ?? null;
    const who = `Member #${memberCode(memberId ?? undefined)} (${depth === 1 ? "your direct" : `${depth} levels below you`})`;
    let share: bigint;
    let note: string;
    if (pool === 1) {
      const tenth = tokenUnit / 10n;
      const u1 = BigInt(SINGLE_LEG_U1_TENTHS[row.level - 1] ?? 0) * tenth;
      const u2 = BigInt(SINGLE_LEG_U2_TENTHS[row.level - 1] ?? 0) * tenth;
      share = own ? amount - u1 - u2 : depth === 1 ? u1 : u2;
      note = own ? `You reached Single-Leg Level ${row.level}, your level income` : `${who} reached Single-Leg Level ${row.level}, your Upline ${depth} share`;
    } else {
      share = own ? amount * 8n / 10n : depth === 1 ? amount / 10n : amount / 80n;
      note = own
        ? `You reached ${POOL_NAMES[pool]} Level ${row.level}, your 80% share`
        : `${who} reached ${POOL_NAMES[pool]} Level ${row.level}, your ${depth === 1 ? "U1 10%" : `U${depth} 1.25%`} share`;
    }
    items.push({
      own, pool, level: row.level, levelAmount: row.amount, share: share.toString(), note,
      member: own ? null : { address: row.account, memberId, depth: depth ?? null },
      blockNumber: String(row.block), txHash: row.tx,
    });
    if (items.length === 200) break;
  }
  return items;
}

/** Lifetime royalty sent to each star club: a fifth of every withdrawal's royalty, the 5 Star club taking the remainder. */
export function buildClubFunds(events: ProtocolEvent[]): ClubFund[] {
  let regular = 0n, fifth = 0n;
  for (const { royalty } of ofType(events, "withdrawal")) {
    const share = BigInt(royalty) / 5n;
    regular += share;
    fifth += BigInt(royalty) - share * 4n;
  }
  return [1, 2, 3, 4, 5].map(rank => ({ rank, funded: String(rank === 5 ? fifth : regular) }));
}
