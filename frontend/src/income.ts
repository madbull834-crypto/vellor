import { useMemo } from "react";
import type { Address } from "viem";
import { useProtocolEvents, type ProtocolEvent } from "./events";
import { buildClubFunds, buildLedger, buildPoolSources, buildRecent } from "./history";

export type IncomeHistory = {
  totals: Record<string, { amount: string; count: number }>;
  lifetimeCredited: string;
  claims: { count: number; gross: string; net: string; royalty: string; development: string };
  recent: { reason: string; amount: string; blockNumber: string; txHash: string }[];
};

export type DirectReferral = {
  address: Address;
  memberId: string;
  directCount: number;
  joinedAt: string;
};

export type SingleLegTeamMember = DirectReferral & {
  sponsor: Address;
  depth: number;
};

/** Labels for every reason code the contract passes to `_credit`. */
export const incomeStreams = [
  { reason: "DIRECT_INCOME", name: "Working Matrix direct" },
  { reason: "TEN_LEVEL_UPLINE", name: "Working Matrix upline" },
  { reason: "WORKING_LEVEL_INCOME", name: "Working Pool level income" },
  { reason: "SINGLE_LEG_INCOME", name: "Single-Leg income" },
  { reason: "NON_WORKING_MATRIX_INCOME", name: "Non-Working Matrix" },
  { reason: "REENTRY", name: "Non-Working re-entry" },
  { reason: "WEEKLY_SUPERSTAR", name: "Weekly Superstar" },
  { reason: "FIVE_STAR_ROYALTY", name: "Phoenix Club royalty" },
  { reason: "STAR_CLUB_ROYALTY", name: "Rank club royalty" },
] as const;

export const incomeName = (reason: string) => incomeStreams.find((s) => s.reason === reason)?.name ?? "Other reward";

export type CreditSource = { member?: { address: Address; memberId: string }; depth?: number; note: string };
export type LedgerEntry = {
  kind: "credit" | "withdrawal";
  /** Where a credit came from (who joined, which pool or club). */
  source: CreditSource | null;
  reason: string | null;
  amount: string;
  net: string | null;
  royalty: string | null;
  development: string | null;
  blockNumber: string;
  txHash: string;
  logIndex: number;
};
export type LedgerPage = { page: number; pageSize: number; total: number; entries: LedgerEntry[] };
export type LedgerFilter = { kind: "all" | "credit" | "withdrawal"; reason?: string; page: number };

/** Runs `build` over the contract's events. `isError` means the events could not be read and none are loaded. */
function useEventView<T>(enabled: boolean, build: (events: ProtocolEvent[]) => T, deps: unknown[]) {
  const { data: events, isLoading, isError, refetch } = useProtocolEvents(enabled);
  const data = useMemo(() => enabled && events ? build(events) : undefined, [enabled, events, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, isLoading, isError: isError && !events, refetch };
}

/** Every income credit and withdrawal of an account, from the contract's events, paged. */
export const useLedger = (address: Address | undefined, filter: LedgerFilter, pageSize = 25) =>
  useEventView(Boolean(address), events => buildLedger(events, address!, filter, pageSize), [address, filter.kind, filter.reason, filter.page, pageSize]);

export type PoolSource = {
  own: boolean;
  member: { address: Address; memberId: string | null; depth: number | null } | null;
  pool: number;
  level: number;
  levelAmount: string;
  share: string;
  note: string;
  blockNumber: string;
  txHash: string;
};
/** Pool levels behind an account's pool income: its own levels and its share of its team's levels. */
export const usePoolSources = (address: Address | undefined, pool: number | undefined) =>
  useEventView(Boolean(address && pool), events => buildPoolSources(events, address!, pool!), [address, pool]);

export type ClubFund = { rank: number; funded: string };
/** Lifetime royalty sent to each star club. */
export const useClubFunds = () => useEventView(true, buildClubFunds, []);

/** The account's latest credits with their transactions. */
export const useRecentIncome = (address?: Address) =>
  useEventView(Boolean(address), events => buildRecent(events, address!), [address]);
