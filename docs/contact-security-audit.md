# Contact security audit

The public `mindobirdwatching-site` Pages project binds `MBW_CONTACT_SECURITY_AUDIT` to the private `mbw-contact-security-audit` Workers KV namespace. Contact decisions expire seven days after the request. Storage runs after the response and a write failure emits a privacy-safe warning in Pages live logs.

Open **Contact form security** in the [MBW Admin Hub](https://admin.mindobirdwatching.com/#contact-security) for seven days of aggregate outcomes in Eastern time, including today. The admin Pages project uses the same private binding. The view reads decision metadata and returns only counts. Use the private KV records below when you need to trace a particular inquiry.

## Test the live contact forms

Choose **Test English form** or **Test Spanish form** under **Contact form security** in the Admin Hub. Each link opens the live form in staff test mode for 15 minutes. Requests from that tab are tagged automatically and excluded from the dashboard after the server verifies the signed marker. Staff tests exercise the spam and Turnstile checks. After verification they end before intake, email, or CRM follow-up. Open a fresh link after refreshing the test page or if the link expires.

The public and admin Pages production projects share the `MBW_CONTACT_QA_SIGNING_KEY` secret. The admin issues the marker in a URL fragment, the form removes it before other scripts run, and the contact handler omits it from intake and logs. Keep the signing secret in Pages. Raw form flags, names, and email addresses never trigger automatic exclusion.

## Test the Amazon form

Open **Test the Amazon form** in the Admin Hub and use the reserved `mindobirdwatching+amazonqa@gmail.com` address. The CRM importer skips provider-authenticated Amazon receipts for that address and aliases with a suffix such as `mindobirdwatching+amazonqa-es@gmail.com`. It also skips the existing `GA4 QA` test naming convention when paired with the exact business Gmail address. These tests can still verify the normal Amazon email delivery flow. The importer stops them before they create CRM records or enter a follow-up queue.

## Exclude a verified request from an older or unmarked QA run

Capture `X-MBW-Request-ID` during a production QA submission, or match a delivered test inquiry by its receipt fingerprint. Update that exact record in the private KV namespace to add `"traffic": "qa"` to its metadata and JSON value. Preserve all existing fields and the original expiration. For a legacy record without metadata, copy its `spam_filter`, `turnstile`, and `delivery` fields into the metadata together with the QA label. The dashboard excludes the record from totals, daily rows, and the decision breakdown. The audit record remains available until it expires.

## Look up a report

Open **Storage & Databases → Workers KV → mbw-contact-security-audit → KV Pairs** in Cloudflare. The key format is `contact/<UTC timestamp>/<request ID>`. Use the `X-MBW-Request-ID` response header when available. For an email, start with the notification’s receive time converted to UTC and use the language and delivery status to narrow the records. The stored language is a hint from the contact page. When multiple records match the time, use the inquiry’s `contact_intent_id` from intake and compare its SHA-256 fingerprint to `receipt_fingerprint` for an exact match. For example, `printf '%s' "$reference" | shasum -a 256` produces the fingerprint from an inquiry reference.

The `spam_filter`, `turnstile`, and `delivery` fields describe the three steps. `turnstile: not_run` with a spam classification indicates the filter stopped the request before a token check. `delivery: acknowledged` means the intake service confirmed receipt. Records have no names, contact details, request bodies, URLs, IP addresses, user agents, or Turnstile tokens. The original inquiry reference stays in intake.
