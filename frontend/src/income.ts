import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Address } from "viem";
import { apiBaseUrl } from "./config";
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
export function useLedger(address: Address | undefined, filter: LedgerFilter, pageSize = 25) {
  const indexed = useQuery({
    queryKey: ["indexed-ledger", address, filter.kind, filter.reason, filter.page, pageSize],
    enabled: Boolean(apiBaseUrl && address), refetchInterval: 15_000,
    queryFn: async (): Promise<LedgerPage> => {
      const params = new URLSearchParams({ kind: filter.kind, page: String(filter.page), pageSize: String(pageSize) });
      if (filter.reason) params.set("reason", filter.reason);
      const response = await fetch(`${apiBaseUrl}/participants/${address}/ledger?${params}`);
      if (!response.ok) throw new Error(`Indexer ledger request failed (${response.status})`);
      return response.json();
    },
  });
  const events = useEventView(Boolean(address && !apiBaseUrl), rows => buildLedger(rows, address!, filter, pageSize), [address, filter.kind, filter.reason, filter.page, pageSize]);
  return apiBaseUrl ? indexed : events;
}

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
export function usePoolSources(address: Address | undefined, pool: number | undefined) {
  const indexed = useQuery({
    queryKey: ["indexed-pool-sources", address, pool], enabled: Boolean(apiBaseUrl && address && pool), refetchInterval: 15_000,
    queryFn: async (): Promise<PoolSource[]> => {
      const response = await fetch(`${apiBaseUrl}/participants/${address}/pool-sources?pool=${pool}`);
      if (!response.ok) throw new Error(`Indexer pool request failed (${response.status})`);
      return ((await response.json()) as { items: PoolSource[] }).items;
    },
  });
  const events = useEventView(Boolean(address && pool && !apiBaseUrl), rows => buildPoolSources(rows, address!, pool!), [address, pool]);
  return apiBaseUrl ? indexed : events;
}

export type ClubFund = { rank: number; funded: string };
/** Lifetime royalty sent to each star club. */
export function useClubFunds() {
  const indexed = useQuery({
    queryKey: ["indexed-clubs"], enabled: Boolean(apiBaseUrl), refetchInterval: 30_000,
    queryFn: async (): Promise<ClubFund[]> => {
      const response = await fetch(`${apiBaseUrl}/clubs`);
      if (!response.ok) throw new Error(`Indexer clubs request failed (${response.status})`);
      return ((await response.json()) as { clubs: ClubFund[] }).clubs;
    },
  });
  const events = useEventView(!apiBaseUrl, buildClubFunds, []);
  return apiBaseUrl ? indexed : events;
}

/** The account's latest credits with their transactions. */
export function useRecentIncome(address?: Address) {
  const indexed = useQuery({
    queryKey: ["indexed-recent-income", address], enabled: Boolean(apiBaseUrl && address), refetchInterval: 15_000,
    queryFn: async (): Promise<IncomeHistory["recent"]> => {
      const response = await fetch(`${apiBaseUrl}/participants/${address}/income`);
      if (!response.ok) throw new Error(`Indexer income request failed (${response.status})`);
      return ((await response.json()) as IncomeHistory).recent;
    },
  });
  const events = useEventView(Boolean(address && !apiBaseUrl), rows => buildRecent(rows, address!), [address]);
  return apiBaseUrl ? indexed : events;
}
