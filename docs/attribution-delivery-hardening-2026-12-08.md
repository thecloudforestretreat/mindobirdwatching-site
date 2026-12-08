# Attribution delivery hardening — 2026-12-08

## Reproduced gap

The collector returned a reference synchronously while the contact-intent POST ran in the background. The shared WhatsApp handler checked that a reference existed, not that it had been persisted. HTTP errors, network blocking, invalid responses and session races could produce an unresolvable reference in a sent draft.

## Changes

- Collector preparation exposes a save receipt that succeeds only for an HTTP success, `ok: true`, and the exact expected contact reference while the original consented state remains active.
- The shared handler waits for that receipt. A single 1.8-second deadline covers loading, session retry and persistence. Failure or deadline expiration creates a message-only reference from the original draft and records a consent-gated technical failure.
- Unconfirmed references already in a draft are replaced on failure rather than duplicated. No original message content beyond the reference label is changed.
- Consent withdrawal during the request invalidates the receipt and uses a message-only draft. Late script loading after the deadline cannot start a contact POST.
- A POST already in flight can finish after the deadline; it is a contact attempt, not a received CRM inquiry. The fallback reference does not claim its attribution.
- Missing browser crypto rejects asynchronously so existing click-handler fallback can still open WhatsApp. A script-disabled or severely restricted browser can still lack a reference; contact access is prioritized.
- Known source plus unknown medium is now partial, not captured/verified.
- The floating widget fallback also requires a receipt and respects the deadline if shared configuration is unavailable.
- Save failures have a distinct error category. Error reporting contains the page path, not message text or URL query.

## QA and future regression coverage

69 tests pass, including positive and invalid receipts, HTTP 403/500, network failure, invalid JSON, one-time session-race retry, persistent conflict, repeated independent contacts, consent withdrawal, delayed loading, deadline fallback, missing crypto, real collector+handler integration, immutable enquiry snapshots, CRM reference handling and save idempotency. The 58-scenario source matrix and fail-open/alert QA pass.

A new read-only GitHub regression workflow runs these checks on relevant pull requests and main changes. The existing daily production-health workflow now includes the expanded reference tests, source matrix and fail-open QA, keeping its existing schedule. The production health script uses excluded synthetic fixtures with cleanup, not real inquiries or outbound messages.

No historical source was guessed or changed. This does not certify native iOS/Android app behavior, that guests send the unedited draft, or that optional tracking can recover signals absent before consent.
