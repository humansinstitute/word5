// Export only the canonical public projection; never include private sync or game payloads.
import { Database } from "bun:sqlite";
import { acceptedOutcomes } from "../src/reconciliation";
import { normalizeScores } from "../src/anniversary";
const [dbPath, cutoff, out] = process.argv.slice(2);
if (!dbPath || !out || !Number.isFinite(Date.parse(cutoff)))
  throw Error(
    "Usage: bun scripts/build-anniversary-snapshot.ts <db> <ISO cutoff> <output>",
  );
const db = new Database(dbPath, { readonly: true }),
  from = "2025-12-06T00:00:00.000Z";
const rows = normalizeScores(
  acceptedOutcomes(db, Date.parse(cutoff), true).outcomes.filter(
    (r) => r.public,
  ),
  Math.floor(Date.parse(from) / 86400000),
  Math.floor(Date.parse(cutoff) / 86400000),
);
await Bun.write(
  out,
  JSON.stringify({
    schema: 1,
    from,
    cutoff,
    source:
      "Canonical public-only Word5 results; incomplete public history, one accepted result per UTC puzzle day.",
    rows,
    profiles: {},
  }),
);
db.close();
console.log(
  JSON.stringify({
    players: new Set(rows.map((r) => r.pubkey)).size,
    results: rows.length,
  }),
);
