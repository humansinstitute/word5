# Native recap publishing

The daily result and yearly recap share the same Amber interaction lock but own separate publishing feedback. `GameModel.recapAction` routes recap progress, errors and success into `RecapPublishing`; daily `publicStatus` must never be rendered on the recap. A blocked action explains that recap sharing has not started. Closing or navigating cancels only a running recap action.

Recap posting requires the recap-specific confirmation. It renders a public card, requests scoped Blossom authorization in Amber, uploads and verifies exact PNG bytes, requests the recap signature in Amber, and waits for a positive relay acknowledgement of the exact signed event ID. The screen offers a link to the confirmed recap event. Negative, mismatched or missing acknowledgements never establish success. Upload/signing failures and Amber timeouts leave an explicit retry state. Cancellation acknowledges that an upload or already-sent event may be public.

Within the open recap, unchanged retries retain the verified upload and exact signed event; edited text gets a new signature and keeps the card. Editing clears prior success. Account changes, navigation invalidation and coroutine cancellation guard later publication steps. Amber remains the only production signer. No game save format changes are needed.

Native and web both require relay acceptance before confirmation. The web recap also reports signer readiness immediately, bounds the account handshake, supports explicit cancellation and retains its existing upload verification and exact signed retries. Its session adapter implements Amber callback restoration and updates without creating guest keys.

## Verification

`RecapPublishingTest` covers timeout, cancellation, errors and feedback reset. `AnniversaryTest` covers upload authorization/readback, signer/account guards, edited drafts, navigation and exact retry events. `RecapTransportTest` drives native HTTP/WebSocket implementations against loopback fixtures: upload failure, image readback and positive/negative/mismatched/missing relay acknowledgements. They never post publicly.

On a disposable Android emulator, install the debug APK and run:

```sh
python3 android/tools/check-recap-fixture.py --serial <isolated-emulator> --out <ignored-evidence-directory>
```

The debug activity drives the actual AnniversaryScreen/GameModel binding, seeds a daily-result success, injects a synthetic recap loader and transport, and disables backup for its synthetic account. Use `--stale-only` for the short status regression loop. The full command checks pre-confirmation status, confirmation dismissal, upload/Amber/timeout/relay failures, retry and cancellation. No Amber activity or public upload/relay is used. Fixture activities are excluded from release builds. ATD emulators can disable graphics rendering while retaining functional UI accessibility trees; inspect screenshots before treating them as visual evidence.

## Production screen and signer bridge regression

`RecapStory` owns a full-size Box containing both its scrollable story and confirmation overlay. MainActivity hosts this screen inside a Column: emitting the modal as a sibling after a full-height story gives it no visible space. A Box-hosted preview alone cannot detect that regression. Confirmation bounds the edited text separately so its action remains reachable on compact screens; opening it clears keyboard focus.

Use an isolated emulator with the debug app and a disposable public identity. The default production-screen test uses actual MainActivity navigation and public recap reads, then stops at visible confirmation:

```sh
python3 android/tools/check-recap-main.py --serial <isolated-emulator> --out <ignored-evidence-directory>
```

For activity-result verification, build the opt-in fixture with `./gradlew -Pword5TestSigner=true :test-signer:assembleDebug`. Install it only on a disposable emulator without Amber. It deliberately uses Amber's package name to exercise the production bridge; it contains no secret, signer implementation or network permission and cannot publish. Normal builds exclude this project. With `--signer-cancel`, the test confirms the real screen, checks the actual kind-24242 activity launch, cancels, verifies return feedback and retries. `--login-fixture` additionally resets only the disposable debug identity and exercises guest sign-in and encrypted-restore approval/cancellation. `--long-draft` edits while the keyboard is open for compact-phone checks.

These checks establish Word5's real activity wiring, not the real Amber application's permission behavior or a physical phone's end-to-end post. Keep those limitations separate from loopback transport tests and store upgrade verification. ATD needs `debug.hwui.drawing_enabled=1` before a fresh app process for rendered screenshots.
