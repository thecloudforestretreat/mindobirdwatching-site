// Use the existing message-only reference format for operational intake.
export function setInquiryReference(body) {
  const hasConsent = body.get("consent_status") === "accepted";
  const captured = body.get("contact_intent_id") || "";
  if (hasConsent && /^ci_(?!o_)[A-Za-z0-9_-]{4,120}$/.test(captured)) return captured;

  for (const key of [...body.keys()]) {
    if (/^(?:website_(?:visitor|session)_id|landing_page|referrer|meta_event_id|first_touch_.*|last_touch_.*|utm_.*|meta_.*|attribution_.*|gclid|gbraid|wbraid|fbclid)$/i.test(key)) body.delete(key);
  }
  const reference = "ci_o_" + crypto.randomUUID().replace(/-/g, "");
  body.set("contact_intent_id",reference);
  body.set("attribution_status","message_only");
  body.set("attribution_quality","unverified");
  return reference;
}

export function formSubmissionPage(request, submittedPage, paths) {
  for (const value of [request.headers.get("referer"), submittedPage]) {
    try {
      const url = new URL(value);
      const host = url.hostname.replace(/^www\./, "");
      if (url.protocol !== "https:" || !["mindobirdwatching.com", "mindotours.com", "chocoandinotours.com"].includes(host)) continue;
      const path = url.pathname.replace(/\/+$/, "") + "/";
      if (paths.includes(path)) return "https://" + host + path;
    } catch (_) { /* The submission can proceed without a page URL. */ }
  }
  return "";
}

