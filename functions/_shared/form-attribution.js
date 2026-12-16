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
  if (!session.ok) return setOperationalReference(body);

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
  return intent.ok ? reference : setOperationalReference(body);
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

