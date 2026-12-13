import { describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { syncEvents, type EventCache, type ProtocolEvent } from "./events";
import { buildClubFunds, buildLedger, buildPoolSources, buildRecent } from "./history";
import { memberCode } from "./utils/format";

const who = (id: number) => `0x${id.toString(16).padStart(40, "0")}` as Address;
const [root, alice, bob] = [who(1), who(0xa), who(0xb)];
const events: ProtocolEvent[] = [
  { type: "join", account: root, sponsor: who(0), memberId: "1", block: 10, index: 0, tx: "0x1" },
  { type: "join", account: alice, sponsor: root, memberId: "2", block: 11, index: 0, tx: "0x2" },
  { type: "credit", account: root, amount: "8000000", reason: "DIRECT_INCOME", block: 11, index: 1, tx: "0x2" },
  { type: "withdrawal", account: root, gross: "8000000", net: "6400000", royalty: "1200000", development: "400000", block: 11, index: 2, tx: "0x2" },
  { type: "join", account: bob, sponsor: alice, memberId: "3", block: 12, index: 0, tx: "0x3" },
  { type: "credit", account: root, amount: "1000000", reason: "TEN_LEVEL_UPLINE", block: 12, index: 1, tx: "0x3" },
  { type: "pool", account: bob, pool: 2, level: 2, amount: "8000000", block: 13, index: 0, tx: "0x4" },
  { type: "pool", account: root, pool: 2, level: 2, amount: "8000000", block: 13, index: 1, tx: "0x4" },
];

describe("history from contract events", () => {
  it("lists and pages an account's entries newest first", () => {
    const all = buildLedger(events, root, { kind: "all", page: 1 }, 2);
    expect(all.total).toBe(3);
    expect(all.entries.map(entry => [entry.kind, entry.amount])).toEqual([["credit", "1000000"], ["withdrawal", "8000000"]]);
    expect(buildLedger(events, root, { kind: "all", page: 2 }, 2).entries).toHaveLength(1);
    expect(buildLedger(events, root, { kind: "withdrawal", page: 1 }, 25).total).toBe(1);
    expect(buildLedger(events, root, { kind: "credit", reason: "DIRECT_INCOME", page: 1 }, 25).total).toBe(1);
    expect(buildRecent(events, root).map(item => item.reason)).toEqual(["TEN_LEVEL_UPLINE", "DIRECT_INCOME"]);
  });
  it("names the member who triggered upline income and their depth", () => {
    const { source } = buildLedger(events, root, { kind: "credit", page: 1 }, 25).entries[0];
    expect(source).toMatchObject({ depth: 2, member: { address: bob, memberId: "3" } });
    expect(source?.note).toContain(`#${memberCode("3")} joined 2 levels below you · your Level 1 upline share (10%)`);
  });
  it("splits pool levels between the member and the upline", () => {
    expect(buildPoolSources(events, root, 2).map(item => [item.own, item.share])).toEqual([[true, "6400000"], [false, "100000"]]);
    expect(buildPoolSources(events, bob, 2)).toHaveLength(1);
  });
  it("adds up club funding", () => expect(buildClubFunds(events).map(club => club.funded)).toEqual(Array(5).fill("240000")));
});

describe("event sync", () => {
  it("covers every block once, stays within the range limit and leaves recent blocks uncached", async () => {
    const getLogs = vi.fn(async (_: { fromBlock: bigint; toBlock: bigint }) => []);
    const saved: EventCache[] = [];
    await syncEvents({ getBlockNumber: async () => 400_002n, getLogs } as never, root, { through: 99, events: [] }, async cache => { saved.push(cache); });
    let next = 100;
    for (const [{ fromBlock, toBlock }] of getLogs.mock.calls) {
      expect(Number(fromBlock)).toBe(next);
      expect(toBlock - fromBlock).toBeLessThan(50_000n);
      next = Number(toBlock) + 1;
    }
    expect(next).toBe(400_001);
    expect(saved.at(-1)?.through).toBe(399_970);
  });
  it("does not save progress past a failed request", async () => {
    const save = vi.fn();
    const getLogs = vi.fn().mockRejectedValue(new Error("limit exceeded"));
    await expect(syncEvents({ getBlockNumber: async () => 1_000n, getLogs } as never, root, { through: 0, events: [] }, save)).rejects.toThrow();
    expect(save).not.toHaveBeenCalled();
  });
});
