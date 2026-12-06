# Native recap publishing

The daily result and yearly recap share the same Amber interaction lock but own separate publishing feedback. `GameModel.recapAction` routes recap progress, errors and success into `RecapPublishing`; daily `publicStatus` must never be rendered on the recap. A blocked action explains that recap sharing has not started. Closing or navigating cancels only a running recap action.

Recap posting requires the recap-specific confirmation. It renders a public card, requests scoped Blossom authorization in Amber, uploads and verifies exact PNG bytes, requests the recap signature in Amber, and waits for a positive relay acknowledgement of the exact signed event ID. The screen offers a link to the confirmed recap event. Negative, mismatched or missing acknowledgements never establish success. Upload/signing failures and Amber timeouts leave an explicit retry state. Cancellation acknowledges that an upload or already-sent event may be public.

Within the open recap, unchanged retries retain the verified upload and exact signed event; edited text gets a new signature and keeps the card. Editing clears prior success. Account changes, navigation invalidation and coroutine cancellation guard later publication steps. Amber remains the only production signer. No game save format changes are needed.

The web recap already owns independent feedback, explicit confirmation, upload verification and cached signed retries; it does not consume daily result status. Native and web both require relay acceptance before confirmation. No web behavior change is required for this native regression.

## Verification

`RecapPublishingTest` covers timeout, cancellation, errors and feedback reset. `AnniversaryTest` covers upload authorization/readback, signer/account guards, edited drafts, navigation and exact retry events. `RecapTransportTest` drives native HTTP/WebSocket implementations against loopback fixtures: upload failure, image readback and positive/negative/mismatched/missing relay acknowledgements. They never post publicly.

On a disposable Android emulator, install the debug APK and run:

```sh
python3 android/tools/check-recap-fixture.py --serial <isolated-emulator> --out <ignored-evidence-directory>
```

The debug activity drives the actual AnniversaryScreen/GameModel binding, seeds a daily-result success, injects a synthetic recap loader and transport, and disables backup for its synthetic account. Use `--stale-only` for the short status regression loop. The full command checks pre-confirmation status, confirmation dismissal, upload/Amber/timeout/relay failures, retry and cancellation. No Amber activity or public upload/relay is used. Fixture activities are excluded from release builds. ATD emulators can disable graphics rendering while retaining functional UI accessibility trees; inspect screenshots before treating them as visual evidence.
