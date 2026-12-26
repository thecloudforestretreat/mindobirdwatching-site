import {formSubmissionPage, setInquiryReference} from "../../_shared/form-attribution.js";
import {productForFormChoice} from "../../_shared/activity-choices.js";
import {hasContactQaMarker} from "../../_shared/contact-qa.js";
// functions/api/contact/index.js
// MBW Contact proxy: Turnstile verify -> forward to Google Apps Script web app
// Required CF Pages env vars (Production):
// - TURNSTILE_SECRET_KEY
// - GAS_CONTACT_URL  (preferred)
//   OR GAS_WEB_APP_URL (fallback if you want to reuse one var)
// - CF_SHARED_SECRET

const auditRetentionSeconds = 7 * 24 * 60 * 60;

async function storeContactDecision(namespace, decision, receipt) {
  try {
    if (receipt) {
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(receipt));
      decision.receipt_fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
    }
    await namespace.put(`contact/${decision.received_at}/${decision.request_id}`, JSON.stringify(decision), {
      expirationTtl: auditRetentionSeconds,
      metadata: {
        spam_filter: decision.spam_filter,
        turnstile: decision.turnstile,
        delivery: decision.delivery,
        ...(decision.traffic ? { traffic: decision.traffic } : {})
      }
    });
  } catch {
    // Keep the decision visible in the Pages live log if storage is unavailable.
    console.warn(JSON.stringify({ event: "contact_security_audit_write_failed", ...decision }));
  }
}

export async function onRequestPost({ request, env, waitUntil }) {
  const gasUrl = env.GAS_CONTACT_URL || env.GAS_WEB_APP_URL;
  const turnstileSecret = env.TURNSTILE_SECRET_KEY;
  const sharedSecret = env.CF_SHARED_SECRET;
  const decision = {
    request_id: crypto.randomUUID(),
    received_at: new Date().toISOString(),
    language: "unknown",
    spam_filter: "not_run",
    turnstile: "not_run",
    delivery: "not_attempted"
  };
  let receipt = "";

  function iframeReply(status, message, reference = "") {
    const headers = { "cache-control": "no-store", "x-mbw-request-id": decision.request_id };
    if ((request.headers.get("accept") || "").includes("application/json")) {
      return Response.json({ status, message: message || "", ...(reference ? {reference} : {}) }, { headers });
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<script>
(function(){
  try{
    parent.postMessage({ type:"mbw-contact", status:${JSON.stringify(
      status
    )}, message:${JSON.stringify(message || "")}, reference:${JSON.stringify(reference)} }, "*");
  }catch(e){}
})();
</script>
</body></html>`;
    return new Response(html, {
      status: 200,
      headers: {
        ...headers,
        "content-type": "text/html; charset=utf-8"
      }
    });
  }

  try {
    if (!gasUrl || !turnstileSecret || !sharedSecret) {
      decision.delivery = "configuration_error";
      if (!gasUrl) return iframeReply("error", "Server misconfigured. Missing GAS_CONTACT_URL (or GAS_WEB_APP_URL).");
      if (!turnstileSecret) return iframeReply("error", "Server misconfigured. Missing TURNSTILE_SECRET_KEY.");
      return iframeReply("error", "Server misconfigured. Missing CF_SHARED_SECRET.");
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/x-www-form-urlencoded")) {
      decision.delivery = "unsupported_request";
      return iframeReply("error", "Invalid request.");
    }

    const formData = await request.formData();
    const qaMarker = formData.get("contact_qa");
    if (qaMarker !== null) {
      if (!await hasContactQaMarker(qaMarker, env.MBW_CONTACT_QA_SIGNING_KEY, Date.parse(decision.received_at))) {
        return iframeReply("qa_invalid", "");
      }
      decision.traffic = "qa";
    }
    const sourcePage = formSubmissionPage(request, formData.get("source_page"), ["/contact/", "/es/contacto/"]);
    if (sourcePage) decision.language = new URL(sourcePage).pathname === "/es/contacto/" ? "es" : "en";

    // Honeypot
    if ((formData.get("website") || "").toString().trim() !== "") {
      // Silently accept (bot)
      decision.spam_filter = "honeypot";
      return iframeReply("ok", "");
    }

    // Drop unsolicited gambling promotions before forwarding the submission.
    const message = formData.getAll("message_questions").join(" ");
    const jackpotLink = /https?:\/\/(?:www\.)?itsjackpottime\.com(?:[/?#\s]|$)/i.test(message);
    const gambling = /\b(?:gambling|casino|jackpots?|winnings|winning opportunities|spin away|apuestas|giros gratis|ganancias reales)\b/i;
    const promotion = /\b(?:claim|bonus(?:es)?|rewards?|(?:unleash|unlock) (?:epic|massive) multipliers|unlock huge winning opportunities|start playing|reclama|bonos?|premios?|empieza a jugar)\b/i;
    if (jackpotLink || (/https?:\/\//i.test(message) && gambling.test(message) && promotion.test(message))) {
      decision.spam_filter = "gambling_promotion";
      return iframeReply("ok", "");
    }
    decision.spam_filter = "clear";

    // Turnstile token from the browser
    const token = formData.get("cf-turnstile-response");
    if (!token) {
      decision.turnstile = "missing_token";
      return iframeReply("error", "Security check failed. Try again. (missing token)");
    }

    // Verify Turnstile
    let verify;
    try {
      const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: token.toString(),
          remoteip: request.headers.get("CF-Connecting-IP") || ""
        })
      });
      verify = await resp.json();
    } catch (e) {
      decision.turnstile = "service_error";
      return iframeReply("error", "Security service unavailable.");
    }

    if (!verify || !verify.success) {
      const code =
        (verify && verify["error-codes"] && verify["error-codes"][0]) ? verify["error-codes"][0] : "invalid";
      decision.turnstile = code === "timeout-or-duplicate" ? "expired_or_reused" : "rejected";
      return iframeReply("error", `Security check failed. Try again. (${code})`);
    }

    if (verify.action !== "contact" || !["mindobirdwatching.com", "www.mindobirdwatching.com"].includes(verify.hostname)) {
      decision.turnstile = verify.action !== "contact" ? "action_mismatch" : "hostname_mismatch";
      return iframeReply("error", "Security check failed. Try again. (invalid)");
    }
    decision.turnstile = "passed";

    // A signed staff test exercises the public checks without creating a guest inquiry.
    if (decision.traffic === "qa") return iframeReply("qa_only", "");

    function canonicalContactFields(data) {
      const raw = String(data.get("preferred_tour_type") || "").trim();
      const key = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const map = {
        "half-day tour": ["Birdwatching","Birdwatching","Half-Day Birdwatching","Half Day"],
        "tour de medio dia": ["Birdwatching","Birdwatching","Half-Day Birdwatching","Half Day"],
        "full-day tour": ["Birdwatching","Birdwatching","Full-Day Birdwatching","Full Day"],
        "tour de dia completo": ["Birdwatching","Birdwatching","Full-Day Birdwatching","Full Day"],
        "custom / private tour": ["Birdwatching","Custom","Custom / Private Tour","Flexible"],
        "tour personalizado / privado": ["Birdwatching","Custom","Custom / Private Tour","Flexible"],
        "multi-day": ["Multi Day","Birdwatching","Multi-Day Birdwatching","Flexible"],
        "tour de varios dias": ["Multi Day","Birdwatching","Multi-Day Birdwatching","Flexible"],
        "quito to mindo day trip": ["Birdwatching","Birdwatching","Quito to Mindo Day Trip","Full Day"],
        "viaje de un dia de quito a mindo": ["Birdwatching","Birdwatching","Quito to Mindo Day Trip","Full Day"],
        "night walk": ["Activity","Activity","Night Walk","Evening activity"],
        "caminata nocturna": ["Activity","Activity","Night Walk","Evening activity"],
        "activities": ["Activity","Activity","Activity — details in guest message","Flexible"],
        "actividades": ["Activity","Activity","Activity — details in guest message","Flexible"],
        "combination": ["Tour + Activity","Custom","Combination of Tour and Activity","Flexible"],
        "combinacion": ["Tour + Activity","Custom","Combination of Tour and Activity","Flexible"],
        "not sure yet": ["Other","Custom","Not Sure Yet","Flexible"],
        "aun no estoy seguro": ["Other","Custom","Not Sure Yet","Flexible"]
      };
      const match = map[key] || [raw ? "Other" : "", raw ? "Custom" : "", raw, ""];
      const product = productForFormChoice(match[2]);
      const dates = String(data.get("dates_of_visit") || "").trim();
      const guests = String(data.get("number_of_guests") || "").trim();
      const items = match[2] ? [{ id:"primary", tour:match[2], date:dates.split(/\s+(?:to|through|–|—)\s+/i)[0] || "", guests, product_selected:product, service_type:match[1], duration:match[3], status:"new", pickup_location:String(data.get("pickup_location") || "").trim(), price:"", notes:"Primary request" }] : [];
      return { transportation_needed:match[2] === "Quito to Mindo Day Trip" ? "Yes" : "Unknown", tour_type:match[0], tour_category:match[0], interest_category:match[0], service_type:match[1], product_selected:product, duration_preference:match[3], tour_items:JSON.stringify(items), tour_items_json:JSON.stringify(items), tour_count:String(items.length), tour_content:String(items.length) };
    }

    // Build payload for Apps Script (must include cf_secret)
    const body = new URLSearchParams();
    const canonical = canonicalContactFields(formData);
    const canonicalKeys = new Set(Object.keys(canonical));
    for (const [k, v] of formData.entries()) {
      if (k === "cf-turnstile-response") continue;
      if (k === "website") continue;
      if (k === "contact_qa") continue;
      if (canonicalKeys.has(k)) continue;
      body.append(k, v.toString());
    }
    Object.entries(canonical).forEach(([key, value]) => body.set(key, value));

    if (sourcePage) body.set("source_page", sourcePage);
    else body.delete("source_page");
    const reference = await setInquiryReference(body, request, env, sourcePage);
    body.delete("website_session_started_at");

    // This is what your Apps Script checks:
    body.append("cf_secret", sharedSecret);

    // Google Apps Script often returns 302 to a googleusercontent URL.
    // For 302/303 we must follow with GET (no body) to avoid 405.
    async function fetchAppsScriptWithRedirects(url) {
      let current = url;

      for (let i = 0; i < 3; i++) {
        const res = await fetch(current, {
          method: "POST",
          redirect: "manual",
          headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
          body: body.toString()
        });

        if (res.status >= 200 && res.status < 300) return res;

        if ([301, 302, 303, 307, 308].includes(res.status)) {
          const loc = res.headers.get("location");
          if (!loc) return res;

          if ([301, 302, 303].includes(res.status)) {
            const follow = await fetch(loc, { method: "GET", redirect: "follow" });
            return follow;
          }

          current = loc;
          continue;
        }

        return res;
      }

      return new Response("Too many redirects", { status: 508 });
    }

    let upstream;
    try {
      upstream = await fetchAppsScriptWithRedirects(gasUrl);
    } catch (e) {
      decision.delivery = "upstream_unreachable";
      return iframeReply("error", "Contact service unreachable.");
    }

    if (!upstream.ok) {
      decision.delivery = "upstream_http_error";
      return iframeReply("error", `Contact failed. Upstream status=${upstream.status}.`);
    }

    let payload;
    try {
      payload = await upstream.json();
    } catch (e) {
      decision.delivery = "upstream_invalid_response";
      return iframeReply("error", "Invalid server response.");
    }

    if (!payload || !payload.ok) {
      decision.delivery = "upstream_rejected";
      return iframeReply("error", (payload && payload.message) ? payload.message : "Contact failed.");
    }

    decision.delivery = "acknowledged";
    receipt = reference;
    return iframeReply("ok", "", reference);
  } catch (e) {
    decision.delivery = "processing_error";
    return iframeReply("error", "Server error. Please try again, or email us at mindobirdwatching@gmail.com.");
  } finally {
    if (waitUntil) waitUntil(storeContactDecision(env.MBW_CONTACT_SECURITY_AUDIT, decision, receipt));
  }
}

export async function onRequestGet() {
  return new Response("Method Not Allowed", { status: 405 });
}
