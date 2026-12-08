import { sendMetaConversion } from "../../../lib/meta-capi.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

function cleanString(value, maxLength = 255) {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).trim();
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function cleanId(value) {
  const id = cleanString(value, 128);
  return id && /^[A-Za-z0-9_-]{4,128}$/.test(id) ? id : null;
}

function secureEqual(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  if (!a || !b || a.length !== b.length) return false;

  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

function requestSecret(request) {
  const authorization = request.headers.get("authorization") || "";
  if (/^Bearer\s+/i.test(authorization)) {
    return authorization.replace(/^Bearer\s+/i, "").trim();
  }
  return (request.headers.get("x-mbw-shared-secret") || "").trim();
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.MBW_ATTRIBUTION_DB) {
      return reply(503, { ok: false, error: "attribution_database_unavailable" });
    }

    if (!env.CF_SHARED_SECRET) {
      return reply(503, { ok: false, error: "shared_secret_unavailable" });
    }

    if (!secureEqual(requestSecret(request), env.CF_SHARED_SECRET)) {
      return reply(401, { ok: false, error: "unauthorized" });
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return reply(415, { ok: false, error: "application_json_required" });
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 16384) {
      return reply(413, { ok: false, error: "payload_too_large" });
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return reply(400, { ok: false, error: "invalid_json" });
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return reply(400, { ok: false, error: "invalid_payload" });
    }

    const inquiryId = cleanId(payload.inquiry_id);
    const guestId = cleanId(payload.guest_id);
    const contactIntentId = cleanId(payload.contact_intent_id);

    if ((!inquiryId && payload.action !== "lookup_reference") || !contactIntentId) {
      return reply(400, {
        ok: false,
        error: "valid_inquiry_and_contact_intent_ids_required",
      });
    }

    // Message-only references are supplied by staff after an actual inquiry.
    // They do not establish a website visit, consent, or marketing source.
    if (/^ci_o_[a-f0-9]{32}$/.test(contactIntentId)) {
      const attribution = {
        contact_intent_id: contactIntentId,
        attribution_status: "message_only",
        attribution_quality: "unverified"
      };
      if (payload.action === "lookup_reference") {
        return reply(200, { ok: true, attribution, match_status: "message_only", reference_kind: "message_only" });
      }
      await env.MBW_ATTRIBUTION_DB.prepare(`CREATE TABLE IF NOT EXISTS inquiry_references (
        reference_id TEXT PRIMARY KEY, inquiry_id TEXT NOT NULL, guest_id TEXT,
        received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )`).run();
      await env.MBW_ATTRIBUTION_DB.prepare(`INSERT INTO inquiry_references (reference_id, inquiry_id, guest_id)
        VALUES (?, ?, ?) ON CONFLICT(reference_id) DO NOTHING`).bind(contactIntentId, inquiryId, guestId).run();
      const saved = await env.MBW_ATTRIBUTION_DB.prepare("SELECT inquiry_id FROM inquiry_references WHERE reference_id = ?").bind(contactIntentId).first();
      if (!saved || saved.inquiry_id !== inquiryId) return reply(409, { ok: false, error: "reference_already_linked" });
      return reply(200, { ok: true, attribution, inquiry_id: inquiryId, contact_intent_id: contactIntentId,
        match_status: "recorded", reference_kind: "message_only",
        meta_capi: { skipped: true, reason: "no_marketing_consent_evidence" } });
    }

    const channels = new Set([
      "whatsapp",
      "email_link",
      "email_form",
      "direct_email",
      "phone",
      "other",
    ]);
    const requestedChannel = cleanString(payload.contact_channel, 32);

    const contactIntent = await env.MBW_ATTRIBUTION_DB.prepare(`
      SELECT contact_intent_id, visitor_id, session_id, channel, attribution_quality, page_url, tour_interest
      FROM contact_intents
      WHERE contact_intent_id = ?
      LIMIT 1
    `).bind(contactIntentId).first();

    if (!contactIntent) {
      return reply(409, { ok: false, error: "contact_intent_not_found" });
    }


    const session = await env.MBW_ATTRIBUTION_DB.prepare("SELECT s.*, v.consent_status FROM sessions s JOIN visitors v ON v.visitor_id = s.visitor_id WHERE s.session_id = ? AND s.visitor_id = ? LIMIT 1").bind(contactIntent.session_id, contactIntent.visitor_id).first();
    if (!session) return reply(409,{ok:false,error:"reference_session_not_found"});
    if (session.consent_status !== 'accepted' || contactIntent.session_id.startsWith('qa_')) return reply(409, { ok: false, error: 'reference_ineligible' });
    const attribution = {contact_intent_id:contactIntentId,website_visitor_id:contactIntent.visitor_id,website_session_id:contactIntent.session_id,attribution_status:session.attribution_status||"unavailable",attribution_quality:session.attribution_status==="captured"?"verified":"partial"};
    ["first_touch_source","first_touch_medium","first_touch_campaign","first_touch_content","first_touch_term","first_touch_landing_page","first_touch_referrer","first_touch_date","last_touch_source","last_touch_medium","last_touch_campaign","last_touch_content","last_touch_term","last_touch_landing_page","last_touch_referrer","last_touch_date","utm_source","utm_medium","utm_campaign","utm_content","utm_term","gclid","gbraid","wbraid","fbclid","meta_campaign_id","meta_adset_id","meta_ad_id"].forEach(key=>{attribution[key]=session[key]||"";});
    const event = await env.MBW_ATTRIBUTION_DB.prepare("SELECT event_data FROM attribution_events WHERE contact_intent_id = ? AND event_name = 'contact_intent_created' ORDER BY occurred_at ASC LIMIT 1").bind(contactIntentId).first();
    let snapshot;
    try { snapshot = JSON.parse(event && event.event_data || "{}").attribution_snapshot; } catch (_) {}
    const hasSnapshot = snapshot && snapshot.version === 1;
    if (hasSnapshot) {
      Object.keys(attribution).forEach(key => {
        if (key !== "contact_intent_id" && key !== "website_visitor_id" && key !== "website_session_id" && key !== "attribution_quality") attribution[key] = String(snapshot[key] || "");
      });
    }
    const usableSource = [attribution.first_touch_source, attribution.last_touch_source, attribution.utm_source]
      .some(value => value && !/^(unknown|unavailable|unverified|none|direct|\(not set\))$/i.test(value));
    attribution.attribution_quality = usableSource && attribution.attribution_status === "captured" ? "verified" : "partial";
    for(const page of [attribution.last_touch_landing_page,attribution.first_touch_landing_page]){
      try{const params=new URL(page).searchParams;["meta_campaign_id","meta_adset_id","meta_ad_id"].forEach(key=>{const value=params.get(key);if(!attribution[key]&&value&&/^\d+$/.test(value))attribution[key]=value;});}catch(_){}
    }
    if(payload.action==="lookup_reference")return reply(200,{ok:true,attribution,match_status:"found"});
    const contactChannel = channels.has(requestedChannel)
      ? requestedChannel
      : (channels.has(contactIntent.channel) ? contactIntent.channel : "other");

    const attributionQuality = attribution.attribution_quality;

    const crmContactId = `crm_${inquiryId}`.slice(0, 128);
    const now = new Date().toISOString();

    const crmStatement = env.MBW_ATTRIBUTION_DB.prepare(`
      INSERT INTO crm_contacts (
        crm_contact_id,
        contact_intent_id,
        visitor_id,
        session_id,
        inquiry_id,
        guest_id,
        contact_channel,
        match_status,
        attribution_quality,
        matched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'matched', ?, ?)
      ON CONFLICT(inquiry_id) DO UPDATE SET
        contact_intent_id = excluded.contact_intent_id,
        visitor_id = excluded.visitor_id,
        session_id = excluded.session_id,
        guest_id = COALESCE(excluded.guest_id, crm_contacts.guest_id),
        contact_channel = excluded.contact_channel,
        match_status = 'matched',
        attribution_quality = excluded.attribution_quality,
        matched_at = excluded.matched_at,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `).bind(
      crmContactId,
      contactIntentId,
      contactIntent.visitor_id,
      contactIntent.session_id,
      inquiryId,
      guestId,
      contactChannel,
      attributionQuality,
      now,
    );

    const intentStatement = env.MBW_ATTRIBUTION_DB.prepare(`
      UPDATE contact_intents
      SET
        intent_status = 'matched_to_crm',
        attribution_quality = ?,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE contact_intent_id = ?
    `).bind(attributionQuality, contactIntentId);

    const eventId = `evt_${crmContactId}_matched`.slice(0, 128);
    const eventStatement = env.MBW_ATTRIBUTION_DB.prepare(`
      INSERT OR IGNORE INTO attribution_events (
        event_id,
        visitor_id,
        session_id,
        contact_intent_id,
        crm_contact_id,
        event_name,
        event_source,
        event_data,
        occurred_at
      ) VALUES (?, ?, ?, ?, ?, 'crm_contact_matched', 'google_sheets_crm', ?, ?)
    `).bind(
      eventId,
      contactIntent.visitor_id,
      contactIntent.session_id,
      contactIntentId,
      crmContactId,
      JSON.stringify({
        inquiry_id: inquiryId,
        guest_id: guestId,
        contact_channel: contactChannel,
      }),
      now,
    );

    await env.MBW_ATTRIBUTION_DB.batch([
      crmStatement,
      intentStatement,
      eventStatement,
    ]);

    let metaCapi = { ok: false, skipped: true, reason: "matching_data_unavailable" };
    const metaAuditId = `evt_meta_lead_${contactIntentId}`.slice(0, 128);
    const previousMetaEvent = await env.MBW_ATTRIBUTION_DB.prepare(`SELECT event_id FROM attribution_events WHERE event_id = ? LIMIT 1`).bind(metaAuditId).first();
    if (previousMetaEvent) {
      metaCapi = { ok: true, skipped: true, reason: "already_sent" };
    } else {
      metaCapi = await sendMetaConversion({
        env,
        event: {
          name: "Lead",
          id: `lead_${contactIntentId}`,
          consent_status: session.consent_status,
          fbclid: session.fbclid,
          fbp: payload.meta_fbp || payload.fbp,
          fbc: payload.meta_fbc || payload.fbc,
        },
      });
      if (metaCapi.ok) {
        await env.MBW_ATTRIBUTION_DB.prepare(`
          INSERT OR IGNORE INTO attribution_events (
            event_id, visitor_id, session_id, contact_intent_id, crm_contact_id,
            event_name, event_source, page_url, event_data, occurred_at
          ) VALUES (?, ?, ?, ?, ?, 'meta_capi_lead_sent', 'cloudflare_pages', ?, ?, ?)
        `).bind(
          metaAuditId, contactIntent.visitor_id, contactIntent.session_id, contactIntentId, crmContactId,
          contactIntent.page_url || session.last_touch_landing_page || session.first_touch_landing_page || null,
          JSON.stringify({ meta_event_id: `lead_${contactIntentId}`, events_received: metaCapi.events_received, test_event: metaCapi.test_event }), now,
        ).run();
      }
    }

    return reply(200, {
      ok: true,
      crm_contact_id: crmContactId,
      contact_intent_id: contactIntentId,
      inquiry_id: inquiryId,
      guest_id: guestId,
      match_status: "matched",
      meta_capi: metaCapi,
      attribution: hasSnapshot || contactIntent.channel !== "email_form" ? attribution : {
        contact_intent_id:contactIntentId,
        website_visitor_id:contactIntent.visitor_id,
        website_session_id:contactIntent.session_id
      },
    });
  } catch (error) {
    console.error("CRM-contact attribution write failed", error);
    return reply(500, { ok: false, error: "crm_contact_write_failed" });
  }
}

export async function onRequestGet() {
  return reply(405, { ok: false, error: "method_not_allowed" });
}
