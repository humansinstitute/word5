# Anniversary recap

The web recap is available at `/anniversary/<full-npub>` with `/anniversary` automatically opening the current Word5 account (linked identity takes precedence). Signed-out visitors receive a game sign-in link and an optional collapsed public-player lookup. Account changes update an own-account recap; explicit shared links keep their named player. It is a read-only view of a dated public snapshot: opening a link requires no login and creates no guest identity. The game menu and birthday ribbon link to the automatic account entry.

The 2026 snapshot contains only public player keys, UTC puzzle periods, accepted results, and public profile names/picture URLs. The source capture cutoff is stored with the dataset. Recovered public results are not complete lifetime statistics; absent days are excluded. Unknown profiles receive an empty recap, without fetching later results into the frozen period.

At server startup, one shared service prepares recaps and closest matches for every recorded profile. A twin needs at least 30 shared puzzles. Ranking uses equal-result rate, mean absolute guess difference (loss = 7), shared puzzle count, and public key. The friend picker intersects the signed-in viewer's latest returned, verified public kind-3 follows list with the prepared roster. Follows are cached for five minutes in the browser session. Profile lookups are bounded to visible identities; names and avatars can refresh independently of frozen game figures.

To prepare a replacement snapshot from an authorized canonical Word5 database:

```sh
bun scripts/build-anniversary-snapshot.ts <database> <ISO-cutoff> <output.json>
```

The exporter uses `acceptedOutcomes(..., true)` and whitelists only public score fields. Review the new cutoff and player/result totals before replacing `assets/word5-anniversary-2026.json`. Replacing that file deliberately changes the campaign snapshot; it is not a per-visit refresh. Public profile metadata can be added separately. No private sync payloads, guesses, solution words, raw event logs or signing material belong in the snapshot.

Sharing uses the current host's recap URL. The player edits and confirms the post, then approves it with the existing game signer. Exact event fields, signature and account are checked before relay submission. The Share slide previews a deterministic 1200×630 PNG with public games, wins, win rate, Word5 twin match counts (or the 30-shared-puzzle requirement), and the snapshot date. Save card downloads these same bytes. Only after explicit confirmation, posting uploads the card to Primal Blossom with a hash/server-scoped kind-24242 token, checks the returned descriptor and public readback bytes, and includes the verified image URL, recap link and NIP-92 `imeta` in the kind-1 post. Upload/auth/verification failure leaves the draft and does not post text alone. Successful uploads are cached in memory per account/card hash; relay retries reuse a signed event and successful identical posts are not resubmitted. Navigating away, changing the account or changing the recap cancels subsequent work; an already authorized upload can remain public. Preview, download and cancelling confirmation never upload. A relay acknowledgement is reported only after acceptance. Sharing to real relays is not part of automated verification.

The birthday preview currently runs at the origin root. Production subpath hosting and actual signer/device posting require their own activation checks before release. This preview does not change native Android.

Validation: `bun test test/anniversary.test.ts`. The isolated browser acceptance test `test/browser-anniversary.smoke.ts` supports `WORD5_PLAYWRIGHT_MODULE` and `WORD5_BROWSER_EXECUTABLE`; it intercepts relay transport and never publishes real posts.

Protocol references: [BUD-02 upload](https://github.com/hzrd149/blossom/blob/master/buds/02.md), [BUD-11 scoped Nostr auth](https://github.com/hzrd149/blossom/blob/master/buds/11.md), and [NIP-92 image metadata](https://github.com/nostr-protocol/nips/blob/master/92.md). Tokens use base64url without padding and domain-only server scopes.
