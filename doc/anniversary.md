# Anniversary recap

The web recap is available at `/anniversary/<full-npub>` with `/anniversary` as a profile chooser. It is a read-only view of a dated public snapshot: opening a link requires no login and creates no guest identity. The game menu and birthday ribbon link to the chooser.

The 2026 snapshot contains only public player keys, UTC puzzle periods, accepted results, and public profile names/picture URLs. The source capture cutoff is stored with the dataset. Recovered public results are not complete lifetime statistics; absent days are excluded. Unknown profiles receive an empty recap, without fetching later results into the frozen period.

At server startup, one shared service prepares recaps and closest matches for every recorded profile. A twin needs at least 30 shared puzzles. Ranking uses equal-result rate, mean absolute guess difference (loss = 7), shared puzzle count, and public key. The friend picker intersects the signed-in viewer's latest returned, verified public kind-3 follows list with the prepared roster. Follows are cached for five minutes in the browser session. Profile lookups are bounded to visible identities; names and avatars can refresh independently of frozen game figures.

To prepare a replacement snapshot from an authorized canonical Word5 database:

```sh
bun scripts/build-anniversary-snapshot.ts <database> <ISO-cutoff> <output.json>
```

The exporter uses `acceptedOutcomes(..., true)` and whitelists only public score fields. Review the new cutoff and player/result totals before replacing `assets/word5-anniversary-2026.json`. Replacing that file deliberately changes the campaign snapshot; it is not a per-visit refresh. Public profile metadata can be added separately. No private sync payloads, guesses, solution words, raw event logs or signing material belong in the snapshot.

Sharing uses the current host's recap URL. The player edits and confirms the post, then approves it with the existing game signer. Exact event fields, signature and account are checked before relay submission. The downloadable PNG is a separate export, not automatically attached to the text post. A relay acknowledgement is reported only after acceptance. Sharing to real relays is not part of automated verification.

The birthday preview currently runs at the origin root. Production subpath hosting and actual signer/device posting require their own activation checks before release. This preview does not change native Android.

Validation: `bun test test/anniversary.test.ts`. The isolated browser acceptance test `test/browser-anniversary.smoke.ts` supports `WORD5_PLAYWRIGHT_MODULE` and `WORD5_BROWSER_EXECUTABLE`; it intercepts relay transport and never publishes real posts.
