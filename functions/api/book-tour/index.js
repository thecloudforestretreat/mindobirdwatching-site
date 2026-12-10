import {activityChoices, productForFormChoice} from "../../_shared/activity-choices.js";
// functions/api/book-tour/index.js
// MBW Book Tour proxy: Turnstile verify -> forward to Google Apps Script web app
// Required CF Pages env vars (Production):
// - TURNSTILE_SECRET_KEY
// - GAS_WEB_APP_URL   (preferred)
//   OR GAS_BOOK_TOUR_URL (legacy name supported)
// - CF_SHARED_SECRET

// Use the existing message-only reference format for operational intake.
export function setBookingReference(body) {
  const hasConsent = body.get("consent_status") === "accepted";
  const captured = body.get("contact_intent_id") || "";
  if (hasConsent && /^ci_(?!o_)[A-Za-z0-9_-]{4,120}$/.test(captured)) return captured;

  for (const key of [...body.keys()]) {
    if (/^(?:website_(?:visitor|session)_id|first_touch_.*|last_touch_.*|utm_.*|meta_.*|attribution_.*|gclid|gbraid|wbraid|fbclid)$/i.test(key)) body.delete(key);
  }
  const reference = "ci_o_" + crypto.randomUUID().replace(/-/g, "");
  body.set("contact_intent_id",reference);
  body.set("attribution_status","message_only");
  body.set("attribution_quality","unverified");
  return reference;
}

function bookingFormPage(request, submittedPage) {
  for (const value of [request.headers.get("referer"), submittedPage]) {
    try {
      const url = new URL(value);
      const host = url.hostname.replace(/^www\./, "");
      if (url.protocol !== "https:" || !["mindobirdwatching.com", "mindotours.com", "chocoandinotours.com"].includes(host)) continue;
      const path = url.pathname.replace(/\/+$/, "") + "/";
      if (["/book-tour/", "/es/reservar-tour/", "/mindo-cloud-forest-tours/", "/es/tours-bosque-nublado-mindo/"].includes(path)) return "https://" + host + path;
    } catch (_) { /* The submission can proceed without a page URL. */ }
  }
  return "";
}

export async function onRequestPost({ request, env }) {
  const gasUrl = env.GAS_WEB_APP_URL || env.GAS_BOOK_TOUR_URL;
  const turnstileSecret = env.TURNSTILE_SECRET_KEY;
  const sharedSecret = env.CF_SHARED_SECRET;

  function iframeReply(status, message, reference = "") {
    if ((request.headers.get("accept") || "").includes("application/json")) {
      return Response.json({ status, message: message || "", ...(reference ? {reference} : {}) }, { headers: { "cache-control":"no-store" } });
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<script>
(function(){
  try{
    parent.postMessage({ type:"mbw-booktour", status:${JSON.stringify(
      status
    )}, message:${JSON.stringify(message || "")}, reference:${JSON.stringify(reference)} }, "*");
  }catch(e){}
})();
</script>
</body></html>`;
    return new Response(html, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }

  try {
    if (!gasUrl) return iframeReply("error", "Server misconfigured. Missing GAS_WEB_APP_URL (or GAS_BOOK_TOUR_URL).");
    if (!turnstileSecret) return iframeReply("error", "Server misconfigured. Missing TURNSTILE_SECRET_KEY.");
    if (!sharedSecret) return iframeReply("error", "Server misconfigured. Missing CF_SHARED_SECRET.");

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/x-www-form-urlencoded")) {
      return iframeReply("error", "Invalid request.");
    }

    const formData = await request.formData();

    // Honeypot
    if ((formData.get("website") || "").toString().trim() !== "") {
      // Silently accept (bot)
      return iframeReply("ok", "", reference);
    }

    // Turnstile token from the browser
    const token = formData.get("cf-turnstile-response");
    if (!token) {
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
      return iframeReply("error", "Security service unavailable.");
    }

    if (!verify || !verify.success) {
      const code =
        (verify && verify["error-codes"] && verify["error-codes"][0]) ? verify["error-codes"][0] : "invalid";
      return iframeReply("error", `Security check failed. Try again. (${code})`);
    }

    function canonicalRequestFields(data) {
      const rawPrimary = String(data.get("preferred_tour_type") || "").trim();
      const rawAddOns = String(data.get("tour_add_ons") || "").trim();
      const rawDates = String(data.get("dates_of_visit") || "").trim();
      const guests = String(data.get("number_of_guests") || "").trim();
      const pickup = String(data.get("pickup_location") || "").trim();
      const primaryKey = rawPrimary.toLowerCase();
      const primaryMap = {
        "jewels of the morning forest": { interest:"Birdwatching", service:"Birdwatching", tour:"Jewels of the Morning Forest", product:"", duration:"Half Day" },
        "cock-of-the-rock dawn tour": { interest:"Birdwatching", service:"Birdwatching", tour:"Cock-of-the-Rock Dawn Tour", product:"", duration:"Half Day" },
        "quest for five toucans": { interest:"Birdwatching", service:"Birdwatching", tour:"Quest for Five Toucans", product:"", duration:"Full Day" },
        "activity": { interest:"Activity", service:"Activity", tour:"Activity", product:"", duration:"Flexible" },
        "half-day tour": { interest:"Birdwatching", service:"Birdwatching", tour:"Half-Day Birdwatching", product:"", duration:"Half Day" },
        "full-day tour": { interest:"Birdwatching", service:"Birdwatching", tour:"Full-Day Birdwatching", product:"", duration:"Full Day" },
        "photography-focused tour": { interest:"Birdwatching", service:"Birdwatching", tour:"Photography-Focused Birdwatching Tour", product:"", duration:"Flexible" },
        "night walk": { interest:"Activity", service:"Activity", tour:"Night Walk", product:"MBW016", duration:"Evening activity" },
        "quito to mindo day trip": { interest:"Birdwatching", service:"Birdwatching", tour:"Quito to Mindo Day Trip", product:"", duration:"Full Day" },
        "custom / private tour": { interest:"Birdwatching", service:"Custom", tour:"Custom / Private Tour", product:"", duration:"Flexible" },
        "private mindo birding": { interest:"Birdwatching", service:"Birdwatching", tour:"Private Mindo Birding", product:"", duration:"Flexible" },
        "spectacled bear experience": { interest:"Wildlife", service:"Wildlife", tour:"Spectacled Bear Experience", product:"", duration:"Extended Half Day or Full Day" },
        "mindo night walk": { interest:"Activity", service:"Activity", tour:"Night Walk", product:"MBW016", duration:"Evening activity" },
        "not sure yet": { interest:"Other", service:"Custom", tour:"Not Sure Yet", product:"", duration:"Flexible" }
      };
      const primary = primaryMap[primaryKey] || { interest:"Other", service:"Custom", tour:rawPrimary || "Not Sure Yet", product:"", duration:"Flexible" };
      if (primaryKey === "activity") {
        const selectedActivity = String(data.get("activity_choice") || "").trim();
        if (!activityChoices.has(selectedActivity)) throw new Error("Choose a supported activity before submitting.");
        primary.tour = selectedActivity;
      }
      primary.product=productForFormChoice(primary.tour);
      if(primaryKey==="custom / private tour"){
        const message=String(data.get("message_questions")||"");
        const duration=/(?:^|[.!?]\s*)(?:looking for|prefer|prefiero|busco)\s+(?:a\s+)?(half[ -]day|medio d[ií]a|full[ -]day|d[ií]a completo)\b/i.exec(message);
        if(duration&&/birdwatch|birding|bird tour|avistamiento|observaci[oó]n de aves/i.test(message)){
          primary.service="Birdwatching";
          primary.duration=/half|medio/i.test(duration[1])?"Half Day":"Full Day";
        }
      }
      const addOnMap = {
        "night walk": { tour:"Night Walk", service_type:"Activity", product_selected:"MBW016" },
        "additional birding day": { tour:"Additional Birding Day", service_type:"Birdwatching", product_selected:"" },
        "transportation": { tour:"Transportation Requested", service_type:"Transportation", product_selected:"" },
        "accommodation assistance": { tour:"Accommodation Assistance", service_type:"Accommodation", product_selected:"ACCOM01" }
      };
      const formatMap = {
        "private tour":"private_only", "tour privado":"private_only",
        "join a small group":"open_to_group", "unirse a un grupo pequeno":"open_to_group",
        "either private or small group":"open_to_group", "privado o grupo pequeno":"open_to_group"
      };
      const normalizeFormat = value => String(value || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const parseFormat = value => {
        const key = normalizeFormat(value);
        return Object.prototype.hasOwnProperty.call(formatMap, key) ? formatMap[key] : null;
      };
      const selectedFormat = parseFormat(data.get("tour_format_ui"));
      let groupingPreference = selectedFormat || "unknown";
      const additions = [];
      rawAddOns.split(/\s*\|\s*/).filter(Boolean).forEach(value => {
        const lower = value.toLowerCase();
        if (lower.indexOf("tour format:") === 0) {
          if (!selectedFormat) groupingPreference = parseFormat(value.slice(value.indexOf(":") + 1)) || "unknown";
          return;
        }
        if (lower.indexOf("other:") === 0) {
          const detail = value.slice(value.indexOf(":") + 1).trim();
          const product=activityChoices.has(detail)?productForFormChoice(detail):"";
          additions.push({ tour:detail || "Other Activity or Tour", service_type:product?"Activity":"Custom", product_selected:product });
          return;
        }
        const product=activityChoices.has(value)?productForFormChoice(value):"";
        additions.push(addOnMap[lower] || { tour:value, service_type:product?"Activity":"Custom", product_selected:product });
      });
      const hasActivity = primary.service === "Activity" || additions.some(item => item.service_type === "Activity");
      const hasBirding = primary.service === "Birdwatching" || additions.some(item => item.service_type === "Birdwatching");
      const interest = hasActivity && hasBirding ? "Tour + Activity" : primary.interest;
      const primaryItem = { id:"primary", tour:primary.tour, date:rawDates.split(/\s+(?:to|through|–|—)\s+/i)[0] || "", guests, product_selected:primary.product, service_type:primary.service, duration:primary.duration, status:"new", pickup_location:pickup, price:"", notes:"Primary request" };
      const tourItems = [primaryItem].concat(additions.map((item, index) => {
        const transport = item.service_type === "Transportation";
        return { id:"addon-" + (index + 1), tour:item.tour, date:primaryItem.date, tour_date:primaryItem.date, guests:transport ? "1" : guests, product_selected:item.product_selected, service_type:item.service_type, duration:item.tour === "Night Walk" ? "Evening activity" : "", status:"new", pickup_location:pickup, price:"", notes:transport ? "Requested on website; vehicle count to be confirmed" : "Requested on website", inherit_date:true, inherit_guests:!transport, inherit_pickup:true };
      }));
      return {
        preferred_tour_type:primaryKey === "activity" ? primary.tour : rawPrimary,
        tour_type:interest,
        tour_category:interest,
        interest_category:interest,
        service_type:primary.service,
        product_selected:primary.product,
        duration_preference:primary.duration,
        grouping_preference:groupingPreference,
        transportation_needed:primaryKey === "quito to mindo day trip" || additions.some(item => item.service_type === "Transportation") ? "Yes" : "Unknown",
        tour_items:JSON.stringify(tourItems),
        tour_items_json:JSON.stringify(tourItems),
        tour_count:String(tourItems.length),
        tour_content:String(tourItems.length)
      };
    }

    // Build payload for Apps Script (must include cf_secret)
    const body = new URLSearchParams();
    let canonical;
    try { canonical = canonicalRequestFields(formData); }
    catch { return iframeReply("error", "Choose a supported activity before submitting."); }
    const canonicalKeys = new Set(Object.keys(canonical));
    for (const [k, v] of formData.entries()) {
      if (k === "cf-turnstile-response") continue;
      if (k === "website") continue;
      if (canonicalKeys.has(k)) continue;
      body.append(k, v.toString());
    }
    Object.entries(canonical).forEach(([key, value]) => body.set(key, value));

    const sourcePage = bookingFormPage(request, body.get("source_page"));
    if (sourcePage) body.set("source_page", sourcePage);
    else body.delete("source_page");

    const reference = setBookingReference(body);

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

        // If we got a normal OK response, return it
        if (res.status >= 200 && res.status < 300) return res;

        // Handle redirects
        if ([301, 302, 303, 307, 308].includes(res.status)) {
          const loc = res.headers.get("location");
          if (!loc) return res;

          // For 301/302/303: follow with GET (no body) to avoid 405 at googleusercontent
          if ([301, 302, 303].includes(res.status)) {
            const follow = await fetch(loc, { method: "GET", redirect: "follow" });
            return follow;
          }

          // For 307/308: safe to repeat POST to new location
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
      return iframeReply("error", "Booking service unreachable.");
    }

    if (!upstream.ok) {
      return iframeReply("error", `Booking failed. Upstream status=${upstream.status}.`);
    }

    let payload;
    try {
      payload = await upstream.json();
    } catch (e) {
      return iframeReply("error", "Invalid server response.");
    }

    if (!payload || !payload.ok) {
      return iframeReply("error", (payload && payload.message) ? payload.message : "Booking failed.");
    }

    return iframeReply("ok", "", reference);
  } catch (e) {
    return iframeReply("error", "Server error. Please try again, or email us at mindobirdwatching@gmail.com.");
  }
}

// Keep GET returning 405 (this is fine and expected)
export async function onRequestGet() {
  return new Response("Method Not Allowed", { status: 405 });
}
