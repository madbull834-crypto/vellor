import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { useSingleLegLine } from "./onchain";

const { client, useQuery } = vi.hoisted(() => ({
  client: { getBlockNumber: vi.fn(), readContract: vi.fn(), multicall: vi.fn() },
  useQuery: vi.fn<(options: { queryFn: (context: { signal: AbortSignal }) => Promise<unknown> }) => unknown>(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery }));
vi.mock("wagmi", () => ({ usePublicClient: () => client }));
vi.mock("./config", () => ({ apiBaseUrl: "", logsRpcUrl: "", protocolStartBlock: 1, chainId: 97, protocolAddress: "0x0000000000000000000000000000000000000010" }));

const member = (id: number) => `0x${id.toString(16).padStart(40, "0")}` as Address;
const owners = [member(1), member(2), member(3), member(4), member(2), member(6)];
const lineInfo = new Map([
  [member(1), [1n, 2, 0n, 0, 30n]],
  [member(2), [2n, 3, 5n, 2, 30n]],
  [member(3), [3n, 1, 0n, 0, 30n]],
  [member(4), [4n, 2, 0n, 0, 30n]],
  [member(6), [6n, 2, 0n, 0, 30n]],
]);

describe("Single-Leg progress", () => {
  let level2Cursor: bigint;

  beforeEach(() => {
    vi.clearAllMocks();
    level2Cursor = 7n;
    client.getBlockNumber.mockResolvedValue(100n);
    client.readContract.mockImplementation(({ functionName, args }) => functionName === "singleLegInfo" ? lineInfo.get(args[0]) : undefined);
    client.multicall.mockImplementation(({ blockNumber, contracts }) => {
      expect(blockNumber).toBe(100n);
      return contracts.map(({ functionName, args: [arg] }: { functionName: string; args: [number | bigint | Address] }) => {
        switch (functionName) {
          case "lineCursor": return arg === 1 ? 7n : arg === 2 ? level2Cursor : 1n;
          case "lineOwnerAt": return owners[Number(arg) - 1];
          case "singleLegInfo": return lineInfo.get(arg as Address);
          default: throw new Error(`Unexpected read ${functionName}`);
        }
      });
    });
  });

  async function readProgress(id: number) {
    useSingleLegLine(member(id), 0);
    return useQuery.mock.calls[0][0].queryFn({ signal: new AbortController().signal });
  }

  it("counts every global position after the primary position", async () => {
    expect(await readProgress(1)).toMatchObject({ primaryLevel: 2, team: 29 });
  });

  it("uses the global cursor to report whether a level target was met", async () => {
    const progress = await readProgress(4) as { primaryLevel: number; metAt: boolean[] };
    expect(progress.primaryLevel).toBe(2);
    expect(progress.metAt[2]).toBe(true);
  });

  it("does not mark a position at or beyond the global cursor as complete", async () => {
    level2Cursor = 4n;
    const progress = await readProgress(4) as { metAt: boolean[] };
    expect(progress.metAt[2]).toBe(false);
  });

  it("counts global positions after the re-entry separately", async () => {
    expect(await readProgress(2)).toMatchObject({
      primaryLevel: 3, team: 28,
      reentry: 5, reentryLevel: 2, reentryTeam: 25,
    });
  });
});
