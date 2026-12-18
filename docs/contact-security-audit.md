# Contact security audit

The public `mindobirdwatching-site` Pages project binds `MBW_CONTACT_SECURITY_AUDIT` to the private `mbw-contact-security-audit` Workers KV namespace. Contact decisions expire seven days after the request. Storage runs after the response and a write failure emits a privacy-safe warning in Pages live logs.

Open **Contact form security** in the [MBW Admin Hub](https://admin.mindobirdwatching.com/#contact-security) for seven days of aggregate outcomes in Eastern time, including today. The admin Pages project uses the same private binding. The view reads decision metadata and returns only counts. Use the private KV records below when you need to trace a particular inquiry.

## Look up a report

Open **Storage & Databases → Workers KV → mbw-contact-security-audit → KV Pairs** in Cloudflare. The key format is `contact/<UTC timestamp>/<request ID>`. Use the `X-MBW-Request-ID` response header when available. For an email, start with the notification’s receive time converted to UTC and use the language and delivery status to narrow the records. The stored language is a hint from the contact page. When multiple records match the time, use the inquiry’s `contact_intent_id` from intake and compare its SHA-256 fingerprint to `receipt_fingerprint` for an exact match. For example, `printf '%s' "$reference" | shasum -a 256` produces the fingerprint from an inquiry reference.

The `spam_filter`, `turnstile`, and `delivery` fields describe the three steps. `turnstile: not_run` with a spam classification indicates the filter stopped the request before a token check. `delivery: acknowledged` means the intake service confirmed receipt. Records have no names, contact details, request bodies, URLs, IP addresses, user agents, or Turnstile tokens. The original inquiry reference stays in intake.
