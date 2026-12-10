# Experience Ecuador guest referrals

This is the guest referral pipeline, separate from partner recruitment and MBW bookings. A WhatsApp click creates a contact intent, not a guest or booking. Staff attach its `EE-<UUID>` reference after a real conversation. Accepted contact/regional/Explore “Learn more” forms create inquiries. Collaborate and Website review submissions stay in the existing business intake.

## Storage and access

Create a **new, dedicated** Cloudflare D1 database `experience-ecuador-referrals`. Bind it as `EE_REFERRALS_DB` to the production Pages projects `experienceecuador-git` and `mindobirdwatching-admin`. Do not reuse `MBW_ATTRIBUTION_DB`, expose existing MBW guest data to EE, or attach the production database to public previews. Tables initialize on first authorized use or capture. Keep the existing Pages bindings and environment variables unchanged.

Only verified owner/agent Access identities on admin.mindobirdwatching.com may read or modify records. Public APIs accept same-origin writes and expose no read endpoint. Guest identity, request and handoff notes stay out of GA4; the GA4 event `ee_contact_attempt` reports a saved contact attempt only. Contact-intent writes have short-lived hashed-IP abuse limits; the raw IP is not stored by this feature. Existing form notifications remain in their existing Apps Script flows. Recording a handoff sends no message.

First/last source, medium, campaign, page, referrer, available click identifiers and GA identifiers are captured when available, with original listing, CTA, language and time. GPC/DNT disables GA identifier capture and new GTM loading. Missing evidence remains unknown. Browser attribution expires after 90 days. Saved operational inquiry, contact-intent and handoff history is retained; this feature does not automatically delete guest or attribution records. This is not a claim that every visitor can be identified.

## Deployment order

1. Create the dedicated database and configure both production bindings.
2. Publish the admin change and public EE change from their reviewed branches.
3. Confirm the Access-protected admin API connects, public read requests are denied, and EN/ES pages load the new referral script and catalog.
4. Test a contact attempt without sending a WhatsApp message. Confirm its saved reference and that inquiry totals do not increase. Remove only clearly identified QA records after verification; never delete real guests.
5. Verify a controlled form receipt without mailing real partners; confirm original notifications and referral storage agree. No production test inquiry has been sent during local QA.

## Regression checks

Node 22+: `node --experimental-default-type=module --experimental-sqlite --test scripts/referrals/*.test.*`

Cloudflare Pages build: `wrangler pages functions build --outdir /tmp/ee-referrals-build`

The public referral catalog is derived from approved bilingual `details_url_en`/`details_url_es` entries in `assets/data/recommendations.json`. Update both `assets/data/referral-partners.json` and `functions/lib/partners.mjs`, then copy the same catalog to the admin repository when adding or changing profiles. Matching is by stable listing ID and approved profile route, never an inferred guest identity.

Known boundaries: a WhatsApp click cannot establish that a message was sent; mail/phone conversations without a captured reference need a staff-recorded inquiry. Analytics blocked by privacy controls remains unavailable. The regional mirror verifies the existing Apps Script receipt and preserves its submission ID for reconciliation. Failed mirrors leave the original accepted form and notification intact and expose `referral_capture: needs_review` in the existing success event. This feature does not book trips, calculate commissions, contact partners, or identify anonymous people.

## Capture hardening, December 10

WhatsApp and email links assign a reference before leaving the site. If contact-intent storage times out, the message still carries the assigned reference and the analytics capture status is `unavailable`; lookup may remain unknown until staff record the conversation. Unchanged form retries reuse their reference and submission ID in memory. Regional planning POSTs use `/api/referrals/regional-submit`, which preserves the original Apps Script intake/notifications and confirms its receipt server-side with `waitUntil`; the browser confirmation remains an idempotent second route. A previously accepted receipt avoids replaying its original notification. A failed receipt does not create a guest inquiry.

Actual handoffs require recipient, channel, time, details shared, guest permission and follow-up. The list and export show the latest actual handoff, while each record keeps the full timeline. Status alone cannot manufacture a handoff. No guest history is automatically deleted.
