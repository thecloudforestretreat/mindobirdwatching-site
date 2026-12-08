# Attribution source audit — 2026-12-08

## Method and scope

Executed the exact live collector (SHA256 `38d4c034d40070692ceb7f564679930f2768af12b5b4a22b2b8916d057403317`) in a browser-like JavaScript harness with controlled URLs, referrers, consent, storage and navigation state. The harness records requests locally; it does not create production visits or inquiries. `node scripts/audit-attribution-sources.mjs` reproduces 58 scenarios against the checked-out code and fails on source classification regressions.

This is a controlled signal-level audit, not 58 physical-device or third-party app tests. No claim is made that every app supplies a referrer. No guest was contacted, no message sent, and no real CRM attribution was changed.

## Reproduced defects and fixes

- Regional Google domains: Argentina, Australia, Germany and Netherlands were unknown/referral despite an explicit Google referrer. Use Google's exact published domain list, with domain-boundary matching. Lookalike domains remain unknown. Source: https://www.google.com/supported_domains (retrieved 2026-12-08).
- Tripadvisor, Viator and Experience Ecuador explicit referrers were unknown/referral. Recognize their named domains. WhatsApp web referrers now map to whatsapp/social when actually supplied.
- `PAID_SOCIAL` remained uppercase despite the validator accepting it. Normalize approved medium values to lowercase.
- www/non-www internal referrals were suppressed during classification but retained as external referrer evidence; align internal checks and exclude them from retained external evidence.
- Bump collector asset version on both loaders.

Nine source/medium expectation failures before changes; none after. The www internal-referrer evidence check also passes after correction. Existing consent, immutable enquiry snapshot, operational reference and fail-open tests pass (30 tests plus fail-open QA).

## Working paths

Tagged Meta, Instagram, Google Business Profile, WhatsApp and email; Google click identifiers; Facebook click IDs without falsely assuming a paid ad; major search, social and AI referrers; accepted-consent internal navigation; consent accepted later on the same page; accepted consent with unavailable localStorage on the current page. Unknown/rejected consent and GPC produce no marketing requests.

Six live HTTP redirect checks returned 200 and retained UTMs: HTTP-to-HTTPS, www-to-canonical, slash normalization, the Spanish guest landing page, full-day tours, and cloud-forest tours. Python's HTTP client was rejected with 403; curl succeeded. Those client-specific 403s are not evidence of a visitor outage.

Static scan found no public HTML containing a WhatsApp URL without either shared site-config.js or site.js. This checks script inclusion, not every runtime CTA on every device.

## Remaining opportunities and limits

1. Campaign names with spaces or accents are intentionally discarded by the current safety filter, although a valid source and medium survive. Use the campaign builder's ASCII identifiers for controlled links and map readable names separately. Unknown source names such as hotel_partner and unresolved Meta templates are also rejected. Do not broaden these filters to arbitrary query content that might contain personal information.
2. Consent accepted only after navigation cannot recover a previous page's absent entry signals. No preconsent marketing storage was added. Acceptance on the landing page works. Show distinct evidence reasons instead of describing all absent context as an application error.
3. No referrer and no tags cannot distinguish typed URLs, bookmarks, copied/shared links, apps that omit referrers, or privacy stripping. Add consistent tags to external links the business controls. Do not tag internal navigation or label missing evidence Direct.
4. A later untagged return after a session timeout has an unknown latest touch; prior first-touch evidence remains in the visitor state when storage is available. Preserve the distinction in reports rather than copying an old source into the current visit.
5. If storage is blocked or cleared, cross-page/returning-visitor continuity is unavailable. Same-page attribution still works with accepted consent. Do not use fingerprinting as a fallback.
6. Audit actual published ad, profile and partner URLs separately before changing them. This audit did not change external ads or campaign budgets.
7. Native iOS/Android app handoffs, app-specific privacy policies, ad blockers and the guest editing/deleting the message draft require device-level validation. A reference is not proof that the guest sent a message.

## The lead under investigation

The previously read record contains a reference and the Spanish landing page, but no external referrer, campaign tags or click identifiers. The regional-domain defect would retain a Google referrer; therefore that defect alone does not reproduce this record's empty-referrer evidence. Blank-referrer entry and consent granted after earlier navigation can reproduce its shape, among other paths. They are hypotheses, not proof. Keep the source unknown and do not ask the guest as part of this audit.

Browser referrer behavior: https://developer.mozilla.org/en-US/docs/Web/API/Document/referrer and https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy.
