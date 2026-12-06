## 1.0.18 (19)

- Start the default birthday recap post with exactly “Happy Birthday #word5 !”, followed by statistics, twin mention and recap link.
- Preserve twin account tags and verified card sharing.

## 1.0.16 (17)

- Keep yearly recap sharing status independent from daily results.
- Show card upload, Amber approval and relay progress, with explicit recap retry, timeout and cancellation messages.
- Confirm the recap event only after relay acceptance; preserve the same signed event on unchanged retries and reset success after editing.

## 1.0.14 (15)

- Add native Your year in Word5 with public recap, twin, friend comparison and approved share card.
- Follow server birthday-week/recap gates; detect the active Amber account automatically.
- Verify public Blossom card bytes before explicit Nostr posting; preserve cancellation and retry behavior.
- Clarify Players navigation and make result Post and Close easier to find.
- Preserve existing Amber-only login, encrypted sync defaults, local games, donations and daily chat.

## 1.0.13 (14)

- Add native private bug reports: Amber-authenticated creation, own reports, readable status/support threads, manual refresh and player replies.
- Keep unconfirmed drafts and mutation identity through signing/network failures; reject stale account work and never publish reports or HTTP authentication to relays.

# 1.0.12 (13)

- Tap private chat messages to Like/Unlike or Reply, with private encrypted reactions and a cancellable reply preview.
- Show replies with a short quote and original author resolved from verified room messages, or an honest unavailable-original label.
- Preserve room drafts, scroll, results and locally saved profiles/photos; deduplicate reaction actors and recover uncertain sends without duplicate toggles.
- Read legacy messages; older clients omit the new encrypted replies/reactions. Shared room retention and send limits still apply.

# 1.0.11 (12)

- Keep successfully seen public profile details and actual avatar bytes on-device across rooms, accounts and process restarts.
- Reuse saved profiles/photos without network reads for 48 hours; render stale success immediately while refreshing quietly afterwards.
- Retain names, bios and photos through empty/failed refreshes or failed replacement-image downloads.
- Share one bounded durable avatar cache across native profile surfaces; reuse own signed profile edits immediately while preserving unrelated metadata.

# 1.0.10 (11)

- Show verified public profiles as soon as they arrive, without waiting for slow relays or EOSE.
- Share and batch profile reads, retry partial batches and use bounded fallback lookup relays.
- Retain a bounded signed public-profile cache across app restarts, refresh in the background and distinguish incomplete lookups from profiles absent on checked relays.
- Accept verified public events with unsigned relay extension fields while keeping backup envelopes strict.

# 1.0.9 (10)

- Chat profiles show loading, offline, retry and missing states, automatically retry with delayed exponential backoff and jitter, and retain previously loaded names/photos.
- Tap a chat avatar for a read-only photo, name, bio and full copyable npub. Unsafe or broken images retain a fallback.
- Profile reads are bounded and cancelled across room, account and lifecycle changes; message results, drafts and scroll stay independent.

# 1.0.8 (9)

- Collapse chat navigation into one compact toolbar, leaving more room for messages with the keyboard open.
- Keep day switching and refresh in the toolbar, room expiry behind the room title, and Play/Social in the menu.

## 1.0.7 (8)

- Keep accepted lifetime bests separate from recovered game counts and current streaks.
- Consume the shared server public-history contract for scores, duels and leagues.
- Persist private completion retries independently of optional Nostr publication and encrypted backup; preserve account isolation and offline/rollover recovery.
- Preserve accepted server lifetime floors while a local correction proposal awaits review.

# 1.0.6

Visit yesterday’s chat alongside today using simple navigation buttons. Each room keeps its own completion gate, draft, cached messages, scroll position and correctly dated result badges. Yesterday remains available before finishing today when its result was already verified. Rooms close after their day as yesterday; expired keys and local room state are removed. Today’s private-game validation still requires informed confirmation and never posts to Nostr. Existing native games, statistics, hard-mode settings and encrypted backup remain unchanged.

# 1.0.5

Daily chat is now native: one date-and-word room for today’s finishers, encrypted messages, profile photos/names and result badges, cached incremental refresh, offline retry and explicit Amber approval/cancellation. Private native completions unlock only after confirming score validation with Word5; no public Nostr post is created. Already verified restored/web completions can join without resubmitting guesses. Rooms, keys, drafts and cached messages clear at the next word or account change. Existing account saves, statistics, hard-mode preferences and encrypted backup remain unchanged.

# 1.0.3

Completed games now keep a View result / Post to Nostr action below the board and in the menu, including after closing dialogs or returning from Social. Posting still requires preview and confirmation. Existing pending score links reuse the confirmed post; successful publication is retained per account and puzzle. The release is named Word5 without Test. Existing account saves and encrypted backup are preserved.

# 1.0.2-test

Closing a nested result action now returns to the result underneath, matching the web app. Includes Back, outside dismissal and Donate/Score close paths. The prior TEST build remains an immutable published artifact.

# 1.0.1-test

Restores the existing web Word5 presentation in native Compose: compact white WORD5 header and navigation, bounded square board, purple/orange/grey feedback, countdown below the board, bottom keyboard, menu, help, result and statistics dialogs. Native Social includes feed, follows/duels, score/streak leaderboards, comparisons, challenge cards and league views. Profile editing and image upload use the existing Nostr/Blossom contracts. Donation uses the same Lightning address.

Amber remains the only signer. Encrypted complete-state backup remains automatic; public results, scores, profile/contact/league changes and stats corrections require explicit actions. Manual streak corrections retain immutable game records and survive encrypted restoration. Native backup schema v2 strictly migrates v1; no server contract change. Development builds use a separate visualreview application ID.

This is a TEST review candidate. Release custody and test publication are handled separately after quality checks.

# 1.0.0

Native Android Word5 with the same daily puzzle and word lists as the web game, six-guess keyboard, hard mode, statistics and result sharing. Amber-only sign in supports automatic encrypted server backups and restore, offline saves, account separation and retry. Existing server totals and known history migrate into the encrypted save. Older completed games retain outcomes and attempt counts; exact recent and unfinished guesses remain available.

Production activation, Amber device approval and store publication require release review. See README.md for the tested scope.

## 1.0.15 (16)

- Complete the renewed simple web UI in native Compose: compact header, grouped quieter account/settings/support menu and collapsed sync/recovery.
- Use equal filled Players navigation, consistent touch targets and simple filter/button corners while preserving every Players feature.
- Lead results with Post to Nostr, subordinate sharing/retry, orange finishers chat and clear Close; simplify profile repair controls and birthday ribbon.
- Preserve Amber-only identity, encrypted-sync defaults and existing game/chat/recap/publication contracts.
