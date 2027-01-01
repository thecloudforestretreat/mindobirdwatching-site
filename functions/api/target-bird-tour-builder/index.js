const MAX_SPECIES = 100;
const WEBHOOK_TIMEOUT_MS = 12_000;

const messages = {
  unavailable: {
    en: `The request service is temporarily unavailable.`,
    es: `El servicio de solicitudes no está disponible en este momento.`,
  },
  verification_failed: {
    en: `Verification expired or failed. Please verify again.`,
    es: `La verificación venció o no se completó. Vuelve a verificar.`,
  },
  no_species: {
    en: `Please select at least one target bird.`,
    es: `Selecciona al menos un ave que quieras observar.`,
  },
  too_many_species: {
    en: `Please select no more than ${MAX_SPECIES} target birds.`,
    es: `Selecciona hasta ${MAX_SPECIES} aves.`,
  },
  invalid_species: {
    en: `The selected bird list contains an invalid species code.`,
    es: `Hay una especie no válida en tu lista. Revisa tu selección e inténtalo de nuevo.`,
  },
  invalid_contact: {
    en: `Please provide your name and a valid email address.`,
    es: `Escribe tu nombre, apellido y un correo electrónico válido.`,
  },
  forward_failed: {
    en: `We could not receive your request. Please try again or use WhatsApp.`,
    es: `No pudimos recibir tu solicitud. Inténtalo de nuevo o escríbenos por WhatsApp.`,
  },
  received: {
    en: `Your target bird request was received.`,
    es: `Recibimos tu solicitud para planificar un tour según las aves que buscas.`,
  },
  timeout: {
    en: `The request service took too long. Please try again or use WhatsApp.`,
    es: `El envío tardó demasiado. Inténtalo de nuevo o escríbenos por WhatsApp.`,
  },
  unexpected: {
    en: `Unexpected error sending your request.`,
    es: `Ocurrió un error al enviar tu solicitud. Inténtalo de nuevo o escríbenos por WhatsApp.`,
  },
};

function messageResponse(request, status, message, extra = {}, httpStatus = 200) {
  const payload = JSON.stringify({ type: "mbw-target-bird", status, message, ...extra })
    .replace(/</g, "\\u003c");
  const origin = new URL(request.url).origin;

  return new Response(
    `<!doctype html><meta charset="utf-8"><script>parent.postMessage(${payload},${JSON.stringify(origin)});</script>`,
    {
      status: httpStatus,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": `default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'self'`,
        "x-content-type-options": "nosniff",
      },
    },
  );
}

function clean(value, maxLength) {
  return String(value || "").trim().slice(0, maxLength);
}

function uniqueSpeciesCodes(value) {
  return [...new Set(String(value || "").split(",").map((code) => code.trim()).filter(Boolean))];
}

function validSpeciesCode(code) {
  return /^[a-z0-9-]{2,24}$/i.test(code);
}

// Only these public builder paths and consented campaign fields belong in a review request.
function builderSource(formData, language) {
  const page = new URL(language === "es" ? "/es/tours/constructor-tour-aves-objetivo/" : "/tours/target-bird-tour-builder/", "https://mindobirdwatching.com");
  if (formData.get("consent_status") !== "accepted") return page.href;
  let source;
  try {
    source = new URL(clean(formData.get("source_page"), 2048), page);
  } catch {
    return page.href;
  }
  if (source.origin !== page.origin || source.pathname !== page.pathname) return page.href;
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "gbraid", "wbraid", "fbclid", "meta_campaign_id", "meta_adset_id", "meta_ad_id"]) {
    const value = source.searchParams.get(key);
    if (value && /^[a-z0-9_.-]{1,255}$/i.test(value)) page.searchParams.set(key, value);
  }
  return page.href;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const requestId = `web_${crypto.randomUUID()}`;
  let language = "en";
  const respond = (status, code, extra = {}, httpStatus = 200) =>
    messageResponse(request, status, messages[code][language], { request_id: requestId, code, ...extra }, httpStatus);

  try {
    const formData = await request.formData();
    language = clean(formData.get("preferred_language"), 5) === "es" ? "es" : "en";
    const turnstileSecret = env.TURNSTILE_SECRET_KEY || env.CF_TURNSTILE_SECRET;
    const turnstileToken = clean(formData.get("cf-turnstile-response"), 4096);
    const forwardUrl =
      env.N8N_TARGET_BIRD_WEBHOOK_URL ||
      env.TARGET_BIRD_WEBHOOK_URL ||
      env.GAS_TARGET_BIRD_TOUR_BUILDER_URL;

    if (!forwardUrl || !turnstileSecret) {
      console.error("Target bird endpoint configuration is incomplete", { requestId });
      return respond("error", "unavailable", {}, 503);
    }

    const verifyBody = new URLSearchParams({ secret: turnstileSecret, response: turnstileToken });
    verifyBody.set("remoteip", request.headers.get("CF-Connecting-IP") || "");
    const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: verifyBody,
    });
    const verification = await verifyResponse.json().catch(() => ({}));
    if (!verifyResponse.ok || !verification.success) {
      console.warn("Turnstile rejected target bird request", {
        requestId,
        codes: verification["error-codes"] || [],
      });
      return respond("error", "verification_failed", {}, 400);
    }

    const speciesCodes = uniqueSpeciesCodes(formData.get("selected_species_codes"));
    if (!speciesCodes.length) {
      return respond("error", "no_species", {}, 400);
    }
    if (speciesCodes.length > MAX_SPECIES) {
      return respond("error", "too_many_species", {}, 400);
    }
    if (speciesCodes.some((code) => !validSpeciesCode(code))) {
      return respond("error", "invalid_species", {}, 400);
    }

    const firstName = clean(formData.get("first_name"), 80);
    const lastName = clean(formData.get("last_name"), 80);
    const email = clean(formData.get("visitor_email"), 254);
    if (!firstName || !lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond("error", "invalid_contact", {}, 400);
    }

    const now = new Date().toISOString();
    const payload = {
      request_id: requestId,
      report_id: `report_${requestId}`,
      submitted_at: now,
      request_status: "website_submitted",
      visitor_name: `${firstName} ${lastName}`,
      first_name: firstName,
      last_name: lastName,
      visitor_email: email,
      visitor_whatsapp: clean(formData.get("visitor_whatsapp"), 40),
      preferred_contact_method: clean(formData.get("preferred_contact_method"), 20) || "email",
      preferred_language: language,
      requested_dates: clean(formData.get("requested_dates"), 100),
      start_date: clean(formData.get("start_date"), 10),
      birding_days: clean(formData.get("birding_days"), 4),
      group_size: clean(formData.get("group_size"), 4),
      fitness_level: clean(formData.get("fitness_level"), 20),
      photography_priority: clean(formData.get("photography_priority"), 20),
      target_notes: clean(formData.get("target_notes"), 4000),
      selected_species_names: clean(formData.get("selected_species_names"), 8000),
      source_page: builderSource(formData, language),
      user_agent: clean(formData.get("user_agent") || request.headers.get("user-agent"), 500),
      speciesCodes,
      telegram_chat_id: env.TARGET_BIRD_TELEGRAM_CHAT_ID || "",
      config: {
        lat: Number(env.TARGET_BIRD_LAT || "-0.051"),
        lng: Number(env.TARGET_BIRD_LNG || "-78.772"),
        distKm: Number(env.TARGET_BIRD_DIST_KM || "20"),
        backDays: Number(env.TARGET_BIRD_BACK_DAYS || "14"),
        maxResults: Number(env.TARGET_BIRD_MAX_RESULTS || "50"),
      },
    };

    const response = await fetch(forwardUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-mbw-request-id": requestId,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    const responseText = await response.text();
    if (!response.ok) {
      console.error("Target bird workflow rejected request", {
        requestId,
        status: response.status,
        response: responseText.slice(0, 1000),
        speciesCount: speciesCodes.length,
      });
      return respond("error", "forward_failed", {}, 502);
    }

    console.log("Target bird request accepted", { requestId, speciesCount: speciesCodes.length });
    return respond("ok", "received", {
      report_id: payload.report_id,
    });
  } catch (error) {
    console.error("Unexpected target bird submission error", {
      requestId,
      name: error?.name,
      message: error?.message,
    });
    const timedOut = error?.name === "TimeoutError";
    return respond("error", timedOut ? "timeout" : "unexpected", {}, timedOut ? 504 : 500);
  }
}

export async function onRequestGet() {
  return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
}
