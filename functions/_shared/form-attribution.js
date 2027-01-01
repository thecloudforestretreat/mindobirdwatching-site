import { onRequestPost as saveSession } from "../api/attribution/session.js";
import { onRequestPost as saveIntent } from "../api/attribution/contact-intent.js";

// Use the existing message-only reference format for operational intake.
function setOperationalReference(body) {
  for (const key of [...body.keys()]) {
    if (/^(?:website_(?:visitor_id|session_id|session_started_at)|landing_page|referrer|meta_event_id|first_touch_.*|last_touch_.*|utm_.*|meta_.*|attribution_.*|gclid|gbraid|wbraid|fbclid)$/i.test(key)) body.delete(key);
  }
  const reference = "ci_o_" + crypto.randomUUID().replace(/-/g, "");
  body.set("contact_intent_id",reference);
  body.set("attribution_status","message_only");
  body.set("attribution_quality","unverified");
  return reference;
}

// Keep the campaign medium distinct from the collector's ai_referral channel.
// Only accept the two published routes, with matching current-page and form evidence.
function agentTags(body, request, sourcePage) {
  const origin = "https://mindobirdwatching.com";
  if (new URL(request.url).pathname !== "/api/contact" || request.headers.get("origin") !== origin) return null;
  const content = sourcePage === origin + "/contact/" ? "contact" :
    sourcePage === origin + "/es/contacto/" ? "es_contacto" : null;
  if (!content) return null;
  let page;
  try { page = new URL(request.headers.get("referer")); } catch { return null; }
  if (page.origin + page.pathname !== sourcePage) return null;
  const tags = { utm_source: "chatgpt", utm_medium: "business_agent", utm_campaign: "mbw_business_agent", utm_content: content };
  for (const [key, value] of Object.entries(tags)) {
    if (page.searchParams.getAll(key).length !== 1 || page.searchParams.get(key) !== value) return null;
    if (body.getAll(key).length !== 1) return null;
    if (key === "utm_medium" && body.get(key) === "ai_referral") continue;
    if (body.get(key) !== value) return null;
  }
  return tags;
}

export async function setInquiryReference(body, request, env, sourcePage) {
  const reference = body.get("contact_intent_id") || "";
  const visitorId = body.get("website_visitor_id");
  const sessionId = body.get("website_session_id");
  const origin = new URL(request.url).origin;
  if (body.get("consent_status") !== "accepted" ||
      request.headers.get("Sec-GPC") === "1" ||
      !/^ci_(?!o_)[A-Za-z0-9_-]{9,120}$/.test(reference) ||
      !visitorId || !sessionId || !sourcePage ||
      new URL(sourcePage).origin !== origin) return setOperationalReference(body);

  const tags = agentTags(body, request, sourcePage);
  if (tags) body.set("utm_medium", tags.utm_medium);
  function unavailable(response) {
    const id = setOperationalReference(body);
    // A storage outage does not verify a visitor. Never restore identifiers,
    // touch history, or tags for privacy/validation failures.
    if (tags && response.status >= 500) {
      for (const [key, value] of Object.entries(tags)) body.set(key, value);
      body.set("attribution_status", "partial");
    }
    return id;
  }

  const fields = (prefix, keys) => Object.fromEntries(
    keys.map(key => [key, body.get(prefix + key)])
  );
  const touchKeys = ["source", "medium", "campaign", "content", "term", "landing_page", "referrer", "date"];
  const persist = (handler, path, payload) => handler({
    env,
    request: new Request(new URL(path, origin), {
      method: "POST",
      headers: { "content-type": "application/json", origin: request.headers.get("origin") || origin },
      body: JSON.stringify(payload)
    })
  });

  const attribution = {
    visitor: { visitor_id: visitorId, consent_status: "accepted" },
    session: {
      session_id: sessionId,
      session_started_at: body.get("website_session_started_at"),
      first_touch: fields("first_touch_", touchKeys),
      last_touch: fields("last_touch_", touchKeys),
      utm: fields("utm_", ["source", "medium", "campaign", "content", "term"]),
      click_ids: fields("", ["gclid", "gbraid", "wbraid", "fbclid"]),
      meta: fields("", ["meta_campaign_id", "meta_adset_id", "meta_ad_id"]),
      attribution_status: body.get("attribution_status")
    }
  };
  const session = await persist(saveSession, "/api/attribution/session", attribution);
  if (!session.ok) return unavailable(session);

  const intent = await persist(saveIntent, "/api/attribution/contact-intent", {
    contact_intent_id: reference,
    visitor_id: visitorId,
    session_id: sessionId,
    channel: "email_form",
    page_url: sourcePage,
    intent_status: "submitted",
    attribution,
    attribution_quality: body.get("attribution_quality")
  });
  return intent.ok ? reference : unavailable(intent);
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

