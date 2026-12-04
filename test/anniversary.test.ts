import { test, expect } from "bun:test";
import {
  Anniversary,
  compare,
  normalizeScores,
  playerKey,
  intersectFollows,
  type Score,
  type Snapshot,
} from "../src/anniversary";
import { nip19 } from "nostr-tools";
const a = "a".repeat(64),
  b = "b".repeat(64),
  c = "c".repeat(64),
  day = 20500;
const rows = (pk: string, n: number, result = "3"): Score[] =>
  Array.from({ length: n }, (_, i) => ({
    pubkey: pk,
    periodId: day + i,
    result,
  }));
const fixture = (rs: Score[]): Snapshot => ({
  schema: 1,
  from: new Date(day * 86400000).toISOString(),
  cutoff: new Date((day + 100) * 86400000).toISOString(),
  source: "fixture",
  rows: rs,
  profiles: {},
});
test("only valid IDs, one unambiguous result per puzzle, bounded window", () => {
  expect(playerKey(nip19.npubEncode(a))).toBe(a);
  expect(() => playerKey("npub1xyz")).toThrow();
  expect(
    normalizeScores(
      [
        ...rows(a, 1),
        ...rows(a, 1),
        ...rows(a, 1, "X"),
        ...rows(b, 1),
        { pubkey: "bad", periodId: day, result: "3" },
      ],
      day,
      day,
    ),
  ).toEqual(rows(b, 1));
});
test("common puzzle only and losses after six, missing days excluded", () => {
  expect(
    compare(
      [
        { pubkey: a, periodId: day, result: "6" },
        { pubkey: a, periodId: day + 1, result: "X" },
      ],
      [
        { pubkey: b, periodId: day, result: "X" },
        { pubkey: b, periodId: day + 2, result: "1" },
      ],
    ),
  ).toEqual({ shared: 1, same: 0, ahead: 1, behind: 0, rate: 0, gap: 1 });
});
test("twin needs30 shared puzzles and deterministic ties", () => {
  const service = new Anniversary(
    fixture([...rows(a, 31), ...rows(b, 29), ...rows(c, 30)]),
  );
  expect(service.recap(a).twin.player.pubkey).toBe(c);
  expect(service.recap(b).twin).toBeNull();
  const tied = new Anniversary(
    fixture([...rows(a, 30), ...rows(b, 30), ...rows(c, 30)]),
  );
  expect(tied.recap(a).twin.player.pubkey).toBe(b);
  expect(tied.recap(a)).toBe(tied.recap(a));
  expect(tied.recap("d".repeat(64)).games).toBe(0);
  expect(tied.recaps.size).toBe(3);
  expect(tied.comparison(a, "d".repeat(64)).shared).toBe(0);
});
test("follows intersection excludes outsiders and self", () =>
  expect(intersectFollows([a, b, c], [a, c, "bad"], a)).toEqual([c]));
test("snapshot matches reviewed public source and never fabricates lifetime totals", async () => {
  const s = new Anniversary(
    await Bun.file("assets/word5-anniversary-2026.json").json(),
  );
  const p = s.recap(
    "npub1jss47s4fvv6usl7tn6yp5zamv2u60923ncgfea0e6thkza5p7c3q0afmzy",
  );
  expect(p.games).toBe(167);
  expect(p.wins).toBe(167);
  expect(p.twin.same).toBe(45);
  expect(p.twin.shared).toBe(105);
  expect(p.eligible).toBe(42);
  expect(p.recordedPlayers).toBe(478);
  expect(p.stats).toBeUndefined();
  expect(p.maxStreak).toBeUndefined();
});
test("unsafe profile pictures cannot become markup or active schemes", () => {
  const f = fixture(rows(a, 1));
  f.profiles[a] = { name: "<script>", picture: "javascript:alert(1)" };
  expect(new Anniversary(f).recap(a).player.picture).toBe("");
});
