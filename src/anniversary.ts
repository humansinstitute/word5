import { nip19 } from "nostr-tools";
export const ANNIVERSARY_BUILD = "20261204-birthday-preview-4";
export type Score = { pubkey: string; periodId: number; result: string };
export type Snapshot = {
  schema: 1;
  cutoff: string;
  from: string;
  source: string;
  rows: Score[];
  profiles: Record<string, { name: string; picture: string }>;
};
export function playerKey(value: string): string {
  if (/^[0-9a-f]{64}$/.test(value)) return value;
  try {
    const d = nip19.decode(value);
    if (d.type === "npub" && typeof d.data === "string") return d.data;
  } catch {}
  throw new Error("Enter a valid full npub");
}
export function normalizeScores(rows: Score[], from: number, until: number) {
  const groups = new Map<string, Score[]>();
  for (const r of rows)
    if (
      /^[0-9a-f]{64}$/.test(r.pubkey) &&
      Number.isSafeInteger(r.periodId) &&
      r.periodId >= from &&
      r.periodId <= until &&
      /^[1-6X]$/.test(r.result)
    ) {
      const key = `${r.pubkey}:${r.periodId}`;
      groups.set(key, [...(groups.get(key) || []), r]);
    }
  return [...groups.values()]
    .filter((g) => new Set(g.map((r) => r.result)).size === 1)
    .map((g) => ({
      pubkey: g[0].pubkey,
      periodId: g[0].periodId,
      result: g[0].result,
    }))
    .sort(
      (a, b) => a.pubkey.localeCompare(b.pubkey) || a.periodId - b.periodId,
    );
}
export function compare(a: Score[], b: Score[]) {
  const other = new Map(b.map((r) => [r.periodId, r.result]));
  let shared = 0,
    same = 0,
    ahead = 0,
    behind = 0,
    gap = 0;
  for (const r of a) {
    const s = other.get(r.periodId);
    if (!s) continue;
    shared++;
    const x = r.result === "X" ? 7 : Number(r.result),
      y = s === "X" ? 7 : Number(s);
    if (x === y) same++;
    else if (x < y) ahead++;
    else behind++;
    gap += Math.abs(x - y);
  }
  return {
    shared,
    same,
    ahead,
    behind,
    rate: shared ? same / shared : 0,
    gap: shared ? gap / shared : 0,
  };
}
export function intersectFollows(
  roster: string[],
  follows: string[],
  self: string,
) {
  const allowed = new Set(follows);
  return roster.filter((pk) => pk !== self && allowed.has(pk));
}
export class Anniversary {
  readonly players = new Map<string, Score[]>();
  readonly recaps = new Map<string, any>();
  readonly roster: any[];
  constructor(readonly snapshot: Snapshot) {
    if (
      snapshot.schema !== 1 ||
      !Number.isFinite(Date.parse(snapshot.cutoff)) ||
      !Number.isFinite(Date.parse(snapshot.from))
    )
      throw Error("Invalid anniversary snapshot");
    const rows = normalizeScores(
      snapshot.rows,
      Math.floor(Date.parse(snapshot.from) / 86400000),
      Math.floor(Date.parse(snapshot.cutoff) / 86400000),
    );
    for (const row of rows)
      this.players.set(row.pubkey, [
        ...(this.players.get(row.pubkey) || []),
        row,
      ]);
    this.roster = [...this.players]
      .map(([pk, rs]) => ({ ...this.identity(pk), games: rs.length }))
      .sort((a, b) => b.games - a.games || a.pubkey.localeCompare(b.pubkey));
    for (const pk of this.players.keys()) this.recap(pk);
  }
  identity(pk: string) {
    const p = this.snapshot.profiles[pk];
    let picture = "";
    try {
      const u = new URL(p?.picture);
      if (u.protocol === "https:" && !u.username && !u.password)
        picture = u.href;
    } catch {}
    return {
      pubkey: pk,
      npub: nip19.npubEncode(pk),
      name:
        (p?.name || "").slice(0, 64) || nip19.npubEncode(pk).slice(0, 16) + "…",
      picture,
    };
  }
  recap(value: string) {
    const pk = playerKey(value);
    if (this.recaps.has(pk)) return this.recaps.get(pk);
    const rows = this.players.get(pk) || [],
      distribution = Object.fromEntries(
        ["1", "2", "3", "4", "5", "6", "X"].map((k) => [
          k,
          rows.filter((r) => r.result === k).length,
        ]),
      );
    const matches = [...this.players]
      .filter(([other]) => other !== pk)
      .map(([other, rs]) => ({
        ...compare(rows, rs),
        player: this.identity(other),
      }))
      .filter((x) => x.shared >= 30)
      .sort(
        (a, b) =>
          b.rate - a.rate ||
          a.gap - b.gap ||
          b.shared - a.shared ||
          a.player.pubkey.localeCompare(b.player.pubkey),
      );
    const recap = {
      player: this.identity(pk),
      games: rows.length,
      wins: rows.filter((r) => r.result !== "X").length,
      distribution,
      first: rows[0]?.periodId ?? null,
      last: rows.at(-1)?.periodId ?? null,
      twin: matches[0] || null,
      eligible: matches.length,
      recordedPlayers: this.players.size,
      cutoff: this.snapshot.cutoff,
      from: this.snapshot.from,
      source: this.snapshot.source,
      build: ANNIVERSARY_BUILD,
    };
    // Unknown identities do not create an unbounded anonymous-request cache.
    if (this.players.has(pk)) this.recaps.set(pk, recap);
    return recap;
  }
  comparison(a: string, b: string) {
    const pk = playerKey(a),
      other = playerKey(b);
    return {
      ...compare(this.players.get(pk) || [], this.players.get(other) || []),
      player: this.identity(pk),
      friend: this.identity(other),
      cutoff: this.snapshot.cutoff,
    };
  }
}
