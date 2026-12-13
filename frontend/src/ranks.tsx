/**
 * Display names for the contract's star ranks, indexed by rank. Rank 0 is a member with 1–3 directs,
 * who holds no star until the 4th. The contract itself only stores the number.
 */
export const rankNames = ["Kindling", "Spark", "Flame", "Blaze", "Inferno", "Phoenix"] as const;

/** A rank's name with its stars, e.g. "Blaze ★★★". Kindling has none. */
export function Rank({ rank, suffix = "" }: { rank: number; suffix?: string }) {
  const name = rankNames[rank];
  if (!name) return <>—</>;
  return <span className="rank-name">{name}{suffix}{rank > 0 && <span className="rank-stars" role="img" aria-label={`${rank} ${rank === 1 ? "star" : "stars"}`}>{"★".repeat(rank)}</span>}</span>;
}
