import { auditDatabase, finishGuideAttempt, recordGuideAttempt, RECAP_ID, TOUR_DATE } from "../../lib/guide-submission-audit.mjs";

const PUBLIC_ORIGIN = "https://mindobirdwatching.com";
const N8N_WEBHOOK = "https://n8n.mindobirdwatching.com/webhook/mbw-guide-tour-recap";
const TOUR_TYPES = new Set(["half_day", "full_day", "custom_private", "multi_day"]);
const OBSERVATION_TYPES = new Set(["seen", "heard", "seen_and_heard"]);

function headers(request) {
  const origin = request.headers.get("origin") || "";
  return { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": origin === PUBLIC_ORIGIN ? origin : PUBLIC_ORIGIN, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" };
}
function json(request, body, status = 200) { return new Response(JSON.stringify(body), { status, headers: headers(request) }); }
function clean(value, length) { return String(value || "").trim().slice(0, length); }

async function verifyTurnstile(request, secret, token) {
  if (!secret) throw new Error("TURNSTILE_SECRET_KEY is not configured.");
  if (!token) return false;
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret, response: token, remoteip: request.headers.get("CF-Connecting-IP") || "" }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Security verification failed");
  const result = await response.json();
  return result.success === true;
}

const failure = (httpStatus, errorCode, message, workflowStatus = null) => ({
  status: "failed", errorCode, httpStatus, workflowStatus, body: { ok: false, message },
});
const retryMessage = "We could not confirm the save. Retry with the same reference. / No pudimos confirmar el guardado. Reintenta con la misma referencia.";

async function saveChecklist(request, env, input, recapId) {
  if (!input) return failure(400, "invalid_json", "Invalid submission.");
  if (!recapId) return failure(400, "invalid_reference", "Invalid report reference. / Referencia del reporte no válida.");

  try {
    if (!(await verifyTurnstile(request, env.TURNSTILE_SECRET_KEY, clean(input.turnstile_token, 2048)))) {
      return failure(403, "security_check_failed", "Security check failed. Please try again. / La verificación falló. Intenta otra vez.");
    }
  } catch {
    return failure(503, "security_service_unavailable", "The security service is temporarily unavailable. / El servicio de seguridad no está disponible.");
  }

  const contributorNumber = clean(input.contributor_number, 12);
  const tourDate = clean(input.tour_date, 10);
  const routeName = clean(input.route_name, 160);
  const tourType = clean(input.tour_type, 30);
  if (!/^\d{3}$/.test(contributorNumber)) return failure(400, "invalid_contributor_number", "Enter your valid 3-digit contributor number. / Ingresa tu número válido de 3 dígitos.");
  if (!TOUR_DATE.test(tourDate) || !routeName || !TOUR_TYPES.has(tourType)) return failure(400, "invalid_tour", "Tour date, type, and route are required. / La fecha, el tipo y la ruta son obligatorios.");
  if (!Array.isArray(input.species) || !input.species.length || input.species.length > 300) return failure(400, "invalid_species_count", "Select between 1 and 300 birds. / Selecciona entre 1 y 300 aves.");

  const species = input.species.map((bird) => ({ speciesCode: clean(bird?.speciesCode, 24), englishName: clean(bird?.englishName, 120), spanishName: clean(bird?.spanishName, 120), seen_or_heard: OBSERVATION_TYPES.has(bird?.seen_or_heard) ? bird.seen_or_heard : "seen", quantity: Math.min(999, Math.max(1, Math.trunc(Number(bird?.quantity)) || 1)) }));
  if (species.some((bird) => !/^[a-z0-9-]{2,24}$/i.test(bird.speciesCode)) || new Set(species.map((bird) => bird.speciesCode.toLowerCase())).size !== species.length) return failure(400, "invalid_species", "The checklist contains an invalid or duplicate species code.");

  const payload = { action: "submit_contributor_recap", recap_id: recapId, submitted_at: new Date().toISOString(), contributor_number: contributorNumber, tour_date: tourDate, tour_type: tourType, route_name: routeName, booking_reference: clean(input.booking_reference, 80), general_notes: clean(input.general_notes, 3000), recap_status: "submitted", species };
  try {
    const response = await fetch(env.N8N_GUIDE_TOUR_RECAP_WEBHOOK_URL || N8N_WEBHOOK, { method: "POST", headers: { "content-type": "application/json", "x-mbw-recap-id": recapId }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
    const result = await response.json().catch(() => null);
    if (result?.valid_contributor === false) return failure(403, "contributor_not_recognized", "Contributor number not recognized. / Número no reconocido.", response.status);
    if (result?.conflict === true) return failure(409, "reference_conflict", "This reference already has a different saved checklist. Restore the original details or contact MBW before resubmitting. / Esta referencia ya tiene una lista diferente guardada. Recupera los datos originales o contacta con MBW antes de volver a enviar.", response.status);
    if (!response.ok) return failure(502, "workflow_http_error", retryMessage, response.status);
    if (result?.ok !== true || result.saved !== true || result.recap_id !== recapId || result.tour_date !== tourDate || result.species_count !== species.length) return failure(502, "workflow_unconfirmed", retryMessage, response.status);
    return { status:"saved", errorCode:null, httpStatus:200, workflowStatus:response.status, body:{ ok:true, saved:true, recap_id:recapId, tour_date:result.tour_date, species_count:result.species_count } };
  } catch (error) {
    return failure(502, error?.name === "TimeoutError" || error?.name === "AbortError" ? "workflow_timeout" : "workflow_unavailable", retryMessage);
  }
}

async function notifyGuideFailure(env, {id, receivedAt, tourDate, recapId, errorCode, httpStatus}) {
  if (!tourDate || !recapId || errorCode === "security_check_failed" || errorCode === "security_service_unavailable") return;
  const url = new URL(env.MBW_ATTRIBUTION_ALERT_WEBHOOK_URL);
  if (url.origin !== "https://n8n.mindobirdwatching.com" ||
      !/^\/webhook\/mbw-attribution-alert-[0-9a-f-]{36}$/.test(url.pathname) ||
      !env.MBW_ATTRIBUTION_ALERT_WEBHOOK_SECRET) throw new Error("guide_alert_relay_unavailable");
  const response = await fetch(url, {
    method:"POST",
    headers:{"content-type":"application/json","x-mbw-alert-secret":env.MBW_ATTRIBUTION_ALERT_WEBHOOK_SECRET},
    body:JSON.stringify({
      type:"mbw_guide_submission_failure",
      attempt_id:id, received_at:receivedAt, tour_date:tourDate, recap_id:recapId,
      error_code:errorCode, http_status:httpStatus,
    }),
    signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("guide_alert_relay_http_" + response.status);
}

export async function onRequestPost({ request, env, waitUntil }) {
  const receivedAt = new Date().toISOString();
  const id = crypto.randomUUID();
  let input;
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) input = parsed;
  } catch {}

  const suppliedReference = input?.recap_id;
  const recapId = input && suppliedReference == null ? "recap_" + crypto.randomUUID()
    : typeof suppliedReference === "string" && RECAP_ID.test(suppliedReference) ? suppliedReference : null;
  const date = typeof input?.tour_date === "string" ? clean(input.tour_date, 10) : "";
  const tourDate = TOUR_DATE.test(date) ? date : null;
  const reply = (body, status) => {
    const response = json(request, body, status);
    response.headers.set("x-mbw-guide-attempt-id", id);
    return response;
  };
  let db;
  try {
    db = auditDatabase(env);
    await recordGuideAttempt(db, {id, receivedAt, tourDate, recapId});
  } catch (error) {
    console.error("Guide submission audit start failed", { id, recapId, tourDate, error: error?.name });
    return reply({ ok:false, recap_id:recapId, message:retryMessage }, 503);
  }

  let outcome;
  try {
    outcome = await saveChecklist(request, env, input, recapId);
  } catch {
    outcome = failure(500, "unexpected_error", retryMessage);
  }
  try {
    await finishGuideAttempt(db, id, outcome);
  } catch (error) {
    // The committed receipt is still valid if the audit update fails after the save.
    console.error("Guide submission audit completion failed", { id, recapId, status:outcome.status, code:outcome.errorCode, error:error?.name });
  }
  if (recapId && outcome.status === "failed") {
    outcome.body.recap_id = recapId;
    if (waitUntil) waitUntil(notifyGuideFailure(env, {
      id, receivedAt, tourDate, recapId, errorCode:outcome.errorCode, httpStatus:outcome.httpStatus,
    }).catch(error => console.error("Guide submission Telegram alert failed", {id, reason:error?.message})));
  }
  return reply(outcome.body, outcome.httpStatus);
}

export async function onRequestGet({ request }) { return json(request, { ok: false, message: "Method Not Allowed" }, 405); }
export async function onRequestOptions({ request }) { const responseHeaders = headers(request); delete responseHeaders["content-type"]; return new Response(null, { status: 204, headers: responseHeaders }); }
