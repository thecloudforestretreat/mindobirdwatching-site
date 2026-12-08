# Inquiry references and marketing evidence

Implemented 2026-12-08. Scope: shared WhatsApp buttons and floating widget, reference resolution, CRM evidence fields, marketing coverage, and campaign link construction.

## Behavior

- With tracking consent, existing `ci_` references continue to resolve against consented visitor/session evidence.
- Without accepted consent (including GPC), the shared WhatsApp handler appends a cryptographically random `ci_o_` reference to the message. This is generated per contact action, not stored in browser storage, and not transmitted to the website backend at click time. It contains no source, visitor, session, or consent choice.
- If consented attribution fails or exceeds 1.8 seconds, WhatsApp receives a message-only reference. Existing consent-gated technical-failure reporting continues. Absence of consent is not logged as an error.
- The guest can edit or remove a reference, forward a message, or contact the business outside the website. Reference presence and authenticity are not guaranteed.
- Staff enters the received reference using the existing CRM workflow. Authenticated lookup recognizes the message-only format without claiming a captured visit. On link, `inquiry_references` records reference/inquiry/guest IDs and receipt time. It never creates visitors/sessions or sends a Meta conversion. Linking is idempotent and rejects reassignment to another inquiry.
- Message-only references are unverified. They cannot recover a traffic source.

## CRM and reporting

The CRM explains missing acquisition evidence once, keeps captured details in a disclosure, and separates contact channel, captured source, guest-reported source, and message page.

The two new editable fields persist in the existing `internal_notes` column as `[MBW_SOURCE_EVIDENCE]` JSON. This avoids changing the live Google Sheet/n8n column schema. Other notes and captured source fields are preserved. The message page is restricted to this site's HTTPS URLs and stripped of query parameters. Guest-reported source never overwrites captured source or makes attribution verified.

Marketing shows the percentage of received CRM inquiries without a captured source, and separately counts guest-reported answers. It uses the dashboard's existing canonical inquiry cohort/deduplication and date/market filters. Website contact actions remain separate from actual CRM inquiries. An `unverified` value no longer matches `verified` by substring.

The link builder creates consistent UTMs for links placed on external ads, newsletters and partner sites. It does not modify existing ads, spend, published partner links or Google auto-tagging settings. Do not tag internal navigation links. Existing tracking accepts only approved source/medium values; the builder uses supported choices.

## Staff procedure

1. Record every genuine received inquiry, even without a reference.
2. Paste the reference from the message when present; keep duplicate inquiries out of the CRM.
3. Copy the page from the message into the message-page field when useful.
4. Ask how the guest found the business when the source is unknown. Record the answer in the guest-reported field.
5. Never infer Direct, Google, or Meta merely from a missing referrer, reference, country, or page.

## QA and limitations

Automated tests cover unanswered/rejected/accepted consent, GPC, Spanish reference labels, unique references, failure and timeout fallback, no preconsent attribution writes, authenticated operational lookup/link, idempotency and conflict handling, source evidence round trips, campaign values and query cleanup, and CRM dirty-state inclusion.

Local browser QA with a synthetic record and external requests blocked confirmed source-only editing, save/readback, message-only reference handling, source explanation, campaign link generation, and marketing unknown-source coverage. No real guest record was edited and no WhatsApp message was sent. Real iOS/Android app handoff remains a device-level follow-up; automation cannot guarantee the guest sends the unedited draft.

Meli's reference was read without mutation. It contains no referrer, campaign, or ad click identifiers. The known landing page is `/es/viaje-de-un-dia-quito-mindo/`; original acquisition source remains unknown. No backfill is justified.

Privacy-copy edits explain the implemented message-only flow in English and Spanish, replace implied browsing consent with explicit choice wording, and preserve canonical links and page structure. Evidence: shared handler and consent gates. Human Spanish and jurisdiction-specific legal review have not occurred; no exemption or compliance certification is asserted.
