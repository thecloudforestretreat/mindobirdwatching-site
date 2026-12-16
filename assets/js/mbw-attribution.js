/* Mindo Bird Watching — first-party attribution collector
 * Version: 1.7.0
 * Stores anonymous visitor/session attribution and sends it to Cloudflare D1.
 */
(function () {
  "use strict";

  if (window.MBWAttribution && window.MBWAttribution.version) return;
  if (window.top !== window.self) return;

  var VERSION = "1.7.0";
  var ENDPOINT = "/api/attribution/session";
  var CONTACT_ENDPOINT = "/api/attribution/contact-intent";
  var STORAGE_KEY = "mbw_attribution_v1";
  var CONSENT_KEY = "mbw_consent_v1";
  var SESSION_TIMEOUT_MS = 30 * 60 * 1000;
  var MAX_STORAGE_AGE_MS = 180 * 24 * 60 * 60 * 1000;
  var EXCLUDED_PATHS = [/^\/(?:es\/)?(?:admin|testing|video-preview|previews)(?:\/|$)/i, /^\/(?:es\/)?(?:book-tour\/pay|reservar-tour\/pagar)(?:\/|$)/i];
  var TRACKING_KEYS = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "gclid",
    "gbraid",
    "wbraid",
    "fbclid",
    "meta_campaign_id",
    "meta_adset_id",
    "meta_ad_id"
  ];

  if (EXCLUDED_PATHS.some(function (pattern) {
    return pattern.test(window.location.pathname || "/");
  })) return;

  function isQa() {
    var params = new URLSearchParams(window.location.search || "");
    var tagged = params.get("mbw_qa") === "1" || params.get("mbw_debug") === "true" || params.get("debug_mode") === "true" || ["utm_source", "utm_content", "utm_campaign"].some(function (key) {
      return /^qa(?:_|-|$)/i.test(params.get(key) || "");
    });
    try {
      tagged = tagged || window.localStorage.getItem("debug_mode") === "true";
      if (tagged) window.sessionStorage.setItem("mbw_qa", "1");
      return tagged || window.sessionStorage.getItem("mbw_qa") === "1";
    } catch (error) { return tagged; }
  }

  var qaTraffic = isQa();

  function nowIso() {
    return new Date().toISOString();
  }

  function validDate(value) {
    var parsed = Date.parse(value || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function makeId(prefix) {
    var value;
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      value = window.crypto.randomUUID();
    } else if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      var bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      value = Array.prototype.map.call(bytes, function (byte) {
        return byte.toString(16).padStart(2, "0");
      }).join("");
    } else {
      value = Date.now().toString(36) + Math.random().toString(36).slice(2);
    }
    return prefix + "_" + value;
  }

  function makeContactIntentId() {
    var timePart = Date.now().toString(36).slice(-6);
    var randomPart = "";

    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      var bytes = new Uint8Array(5);
      window.crypto.getRandomValues(bytes);
      randomPart = Array.prototype.map.call(bytes, function (byte) {
        return (byte % 36).toString(36);
      }).join("");
    } else {
      randomPart = Math.random().toString(36).slice(2, 7).padEnd(5, "0");
    }

    return "ci_" + timePart + randomPart;
  }

  function readStorage() {
    try {
      var parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
      if (!parsed || typeof parsed !== "object" || parsed.consent_status !== "accepted") return null;
      if (validDate(parsed.updated_at) < Date.now() - MAX_STORAGE_AGE_MS) return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function consentStatus() {
    return qaTraffic ? "unknown" : privacyChoice();
  }

  function privacyChoice() {
    if (window.navigator && window.navigator.globalPrivacyControl === true) return "rejected";
    if (window.__mbwConsentStatus) return window.__mbwConsentStatus;
    // Some pages load this script before the banner initializes.
    try {
      var saved = JSON.parse(window.localStorage.getItem(CONSENT_KEY) || "null");
      if (saved && saved.version === 1) return saved.choice;
    } catch (error) { /* An unavailable choice leaves attribution off. */ }
    return "unknown";
  }

  function writeStorage(value) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function cleanValue(value, maxLength) {
    if (value === null || value === undefined) return null;
    var cleaned = String(value).trim();
    return cleaned ? cleaned.slice(0, maxLength || 255) : null;
  }

  function readCookie(name) {
    var prefix = String(name || "") + "=";
    var parts = String(document.cookie || "").split(";");
    for (var i = 0; i < parts.length; i += 1) {
      var part = parts[i].trim();
      if (part.indexOf(prefix) === 0) return cleanValue(decodeURIComponent(part.slice(prefix.length)), 512);
    }
    return null;
  }

  function trackingParameters() {
    var input = new URLSearchParams(window.location.search || "");
    var values = {};
    TRACKING_KEYS.forEach(function (key) {
      var value = input.get(key);
      if (!value || !/^[a-z0-9_.-]{1,255}$/i.test(value)) return;
      if (key === "utm_source") {
        value = value.toLowerCase().replace(/\.com$/, "");
        if (value === "mbw_lodging_partner" && (
          input.get("utm_medium") !== "partner"
          || input.get("utm_campaign") !== "mindo_lodging_guide"
          || !/^(?:terrabambu|mindo-glambird|mindoloft|cabanas-armonia|el-septimo-paraiso|sachatamia|casa-de-vista-alta|bellavista-cloud-forest|mindo-eco|roca-mia|royal-river-suites|toucan-platinum-suites)$/.test(input.get("utm_content") || "")
          || isInternalReferrer()
        )) return;
        if (!/^(chatgpt|perplexity(?:\.ai)?|claude(?:\.ai)?|gemini|copilot|google|google_business_profile|bing|yahoo|duckduckgo|ecosia|facebook|instagram|meta|fb|ig|x|twitter|linkedin|tiktok|youtube|reddit|pinterest|whatsapp|experienceecuador|mindobirdwatching|mbw_guide|mbw_lodging_partner|newsletter|email|tripadvisor|viator)$/.test(value)) return;
        value = value.replace(/\.ai$/, "");
        if (value === "fb") value = "facebook";
        if (value === "ig") value = "instagram";
        if (value === "twitter") value = "x";
      }
      if (key === "utm_medium" && value.toLowerCase() === "partner" && values.utm_source !== "mbw_lodging_partner") return;
      if (key === "utm_medium" && !/^(ai_referral|organic|social|paid_social|paid_search|cpc|ppc|email|referral|qr|partner|organic_social|affiliate|sms)$/i.test(value)) return;
      if (/^utm_(campaign|content|term)$/.test(key) && !values.utm_source) return;
      if (key === "utm_medium") value = value.toLowerCase();
      values[key] = value;
    });
    return values;
  }

  function safeLandingPage() {
    var safe = new URL(window.location.origin + window.location.pathname);
    var current = new URLSearchParams(window.location.search || "");
    var values = trackingParameters();
    TRACKING_KEYS.forEach(function (key) {
      var value = values[key];
      if (value) safe.searchParams.set(key, value);
    });
    // Keep only the public, approved EE profile context; never retain arbitrary URL fields.
    var eeProfile = current.get("ee_profile");
    var eeProfiles = [
      "/recommendations/members/andes/mindo/mindo-bird-watching/",
      "/es/recomendados/miembros/andes/mindo/mindo-bird-watching/"
    ];
    if (["experienceecuador", "experienceecuador.com"].indexOf((current.get("utm_source") || "").toLowerCase()) !== -1 &&
        current.get("ee_partner") === "mindo-bird-watching" && eeProfiles.indexOf(eeProfile) !== -1) {
      safe.searchParams.set("ee_partner", "mindo-bird-watching");
      safe.searchParams.set("ee_profile", eeProfile);
      var eeLanguage = current.get("ee_language");
      if (["en", "es"].indexOf(eeLanguage) !== -1) safe.searchParams.set("ee_language", eeLanguage);
    }
    return safe.toString().slice(0, 2048);
  }

  function safeReferrer() {
    if (!document.referrer) return null;
    try {
      var referrer = new URL(document.referrer);
      if (referrer.origin === window.location.origin || /^(?:www\.)?mindobirdwatching\.com$/i.test(referrer.hostname)) return null;
      return referrer.origin.slice(0, 2048);
    } catch (error) {
      return null;
    }
  }

  function referrerHost() {
    if (!document.referrer) return "";
    try {
      var referrer = new URL(document.referrer);
      return referrer.origin === window.location.origin || /^(?:www\.)?mindobirdwatching\.com$/i.test(referrer.hostname) ? "" : referrer.hostname.toLowerCase();
    } catch (error) {
      return "";
    }
  }

  function isInternalReferrer() {
    try { var ref = new URL(document.referrer); return ref.origin === window.location.origin || /^(?:www\.)?mindobirdwatching\.com$/i.test(ref.hostname); }
    catch (error) { return false; }
  }

  function classifyTouch(params) {
    var host = referrerHost();
    var source = params.utm_source;
    var medium = source ? params.utm_medium : null;
    if (/^(chatgpt|perplexity|claude|gemini|copilot)$/.test(source || "")) medium = "ai_referral";

    if (!source && (params.gclid || params.gbraid || params.wbraid)) {
      source = "google";
      medium = "paid_search";
    } else if (!source && params.fbclid) {
      source = "meta";
      medium = params.meta_ad_id || params.meta_campaign_id ? "paid_social" : "social";
    } else if (!source && host) {
      // Explicit Google domain list: https://www.google.com/supported_domains (2026-12-08).
      // Match domain boundaries; never accept arbitrary google.* or lookalike suffixes.
      var domains = {
        ai_referral: { chatgpt: ["chatgpt.com", "chat.openai.com"], perplexity: ["perplexity.ai"], claude: ["claude.ai"], gemini: ["gemini.google.com"], copilot: ["copilot.microsoft.com"] },
        organic: { google: ["google.com", "google.ad", "google.ae", "google.com.af", "google.com.ag", "google.al", "google.am", "google.co.ao", "google.com.ar", "google.as", "google.at", "google.com.au", "google.az", "google.ba", "google.com.bd", "google.be", "google.bf", "google.bg", "google.com.bh", "google.bi", "google.bj", "google.com.bn", "google.com.bo", "google.com.br", "google.bs", "google.bt", "google.co.bw", "google.by", "google.com.bz", "google.ca", "google.cd", "google.cf", "google.cg", "google.ch", "google.ci", "google.co.ck", "google.cl", "google.cm", "google.cn", "google.com.co", "google.co.cr", "google.com.cu", "google.cv", "google.com.cy", "google.cz", "google.de", "google.dj", "google.dk", "google.dm", "google.com.do", "google.dz", "google.com.ec", "google.ee", "google.com.eg", "google.es", "google.com.et", "google.fi", "google.com.fj", "google.fm", "google.fr", "google.ga", "google.ge", "google.gg", "google.com.gh", "google.com.gi", "google.gl", "google.gm", "google.gr", "google.com.gt", "google.gy", "google.com.hk", "google.hn", "google.hr", "google.ht", "google.hu", "google.co.id", "google.ie", "google.co.il", "google.im", "google.co.in", "google.iq", "google.is", "google.it", "google.je", "google.com.jm", "google.jo", "google.co.jp", "google.co.ke", "google.com.kh", "google.ki", "google.kg", "google.co.kr", "google.com.kw", "google.kz", "google.la", "google.com.lb", "google.li", "google.lk", "google.co.ls", "google.lt", "google.lu", "google.lv", "google.com.ly", "google.co.ma", "google.md", "google.me", "google.mg", "google.mk", "google.ml", "google.com.mm", "google.mn", "google.com.mt", "google.mu", "google.mv", "google.mw", "google.com.mx", "google.com.my", "google.co.mz", "google.com.na", "google.com.ng", "google.com.ni", "google.ne", "google.nl", "google.no", "google.com.np", "google.nr", "google.nu", "google.co.nz", "google.com.om", "google.com.pa", "google.com.pe", "google.com.pg", "google.com.ph", "google.com.pk", "google.pl", "google.pn", "google.com.pr", "google.ps", "google.pt", "google.com.py", "google.com.qa", "google.ro", "google.ru", "google.rw", "google.com.sa", "google.com.sb", "google.sc", "google.se", "google.com.sg", "google.sh", "google.si", "google.sk", "google.com.sl", "google.sn", "google.so", "google.sm", "google.sr", "google.st", "google.com.sv", "google.td", "google.tg", "google.co.th", "google.com.tj", "google.tl", "google.tm", "google.tn", "google.to", "google.com.tr", "google.tt", "google.com.tw", "google.co.tz", "google.com.ua", "google.co.ug", "google.co.uk", "google.com.uy", "google.co.uz", "google.com.vc", "google.co.ve", "google.co.vi", "google.com.vn", "google.vu", "google.ws", "google.rs", "google.co.za", "google.co.zm", "google.co.zw", "google.cat"], bing: ["bing.com"], yahoo: ["yahoo.com"], duckduckgo: ["duckduckgo.com"], ecosia: ["ecosia.org"] },
        referral: { tripadvisor: ["tripadvisor.com"], viator: ["viator.com"], experienceecuador: ["experienceecuador.com"] },
        social: { whatsapp: ["whatsapp.com"], facebook: ["facebook.com"], instagram: ["instagram.com"], x: ["x.com", "twitter.com", "t.co"], linkedin: ["linkedin.com"], tiktok: ["tiktok.com"], youtube: ["youtube.com"], reddit: ["reddit.com"], pinterest: ["pinterest.com"] }
      };
      Object.keys(domains).some(function (group) {
        return Object.keys(domains[group]).some(function (label) {
          if (!domains[group][label].some(function (domain) { return host === domain || host.endsWith("." + domain); })) return false;
          source = label;
          medium = group;
          return true;
        });
      });
      if (!source) {
        source = "unknown";
        medium = "referral";
      }
    } else if (!source) {
      source = "unknown";
      medium = "unknown";
    }

    return {
      source: cleanValue(source),
      medium: cleanValue(medium || (source ? "unknown" : null)),
      campaign: params.utm_campaign,
      content: params.utm_content,
      term: params.utm_term,
      landing_page: safeLandingPage(),
      referrer: safeReferrer(),
      date: nowIso()
    };
  }

  function hasInboundSignal(params) {
    return TRACKING_KEYS.some(function (key) { return Boolean(params[key]); }) || Boolean(referrerHost());
  }

  function createState() {
    var timestamp = nowIso();
    var params = trackingParameters();
    var touch = classifyTouch(params);
    return {
      version: VERSION,
      visitor_id: makeId("v"),
      first_seen_at: timestamp,
      last_seen_at: timestamp,
      consent_status: "accepted",
      first_touch: touch,
      last_touch: touch,
      click_ids: {
        gclid: params.gclid,
        gbraid: params.gbraid,
        wbraid: params.wbraid,
        fbclid: params.fbclid
      },
      meta: {
        meta_campaign_id: params.meta_campaign_id,
        meta_adset_id: params.meta_adset_id,
        meta_ad_id: params.meta_ad_id
      },
      session_id: makeId("s"),
      session_started_at: timestamp,
      last_activity_at: timestamp,
      updated_at: timestamp
    };
  }

  function updateState(existing) {
    var state = existing || createState();
    var timestamp = nowIso();
    var params = trackingParameters();
    var isNewSession = !validDate(state.last_activity_at) ||
      validDate(state.last_activity_at) < Date.now() - SESSION_TIMEOUT_MS;

    if (!state.visitor_id || !state.first_touch) return createState();

    if (!state.click_ids || typeof state.click_ids !== "object") {
      state.click_ids = { gclid: null, gbraid: null, wbraid: null, fbclid: null };
    }

    if (!state.meta || typeof state.meta !== "object") {
      state.meta = { meta_campaign_id: null, meta_adset_id: null, meta_ad_id: null };
    }

    if (!state.session_id || !state.session_started_at) {
      isNewSession = true;
    }

    if (isNewSession) {
      state.session_id = makeId("s");
      state.session_started_at = timestamp;
    }

    if (hasInboundSignal(params) || (isNewSession && !isInternalReferrer())) {
      state.last_touch = classifyTouch(params);
      Object.keys(state.click_ids).forEach(function (key) { state.click_ids[key] = params[key] || null; });
      Object.keys(state.meta).forEach(function (key) { state.meta[key] = params[key] || null; });
    }

    state.last_seen_at = timestamp;
    state.last_activity_at = timestamp;
    state.updated_at = timestamp;
    state.version = VERSION;
    return state;
  }

  function currentUtm(state) {
    var touch = state.last_touch || {};
    return {
      source: touch.source,
      medium: touch.medium,
      campaign: touch.campaign,
      content: touch.content,
      term: touch.term
    };
  }

  function statusFor(state) {
    var touch = state.last_touch || {};
    if (touch.source === "unknown") return "unavailable";
    if (touch.source === "direct") return "direct";
    if (touch.source && touch.medium && touch.medium !== "unknown") return "captured";
    if (touch.source || touch.medium) return "partial";
    return "unavailable";
  }

  function payloadFor(state) {
    return {
      visitor: {
        visitor_id: state.visitor_id,
        first_seen_at: state.first_seen_at,
        last_seen_at: state.last_seen_at,
        consent_status: state.consent_status || "unknown"
      },
      session: {
        session_id: state.session_id,
        session_started_at: state.session_started_at,
        last_activity_at: state.last_activity_at,
        first_touch: state.first_touch,
        last_touch: state.last_touch,
        utm: currentUtm(state),
        click_ids: state.click_ids,
        meta: state.meta,
        attribution_status: statusFor(state)
      }
    };
  }

  function send(state, events) {
    if (!state || consentStatus() !== "accepted") return Promise.resolve({ ok: false });
    var payload = payloadFor(state);
    if (events && events.length) payload.journey = events;
    return window.fetch(ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (response) {
      if (!response.ok) throw new Error("Attribution endpoint returned " + response.status);
      return response.json();
    }).catch(function (error) {
      if (window.MBW_SITE_CONFIG && typeof window.MBW_SITE_CONFIG.reportAttributionClientError === "function") {
        window.MBW_SITE_CONFIG.reportAttributionClientError("collector_unavailable");
      }
      if (window.console && typeof window.console.warn === "function") {
        window.console.warn("MBW attribution was not saved", error);
      }
      return { ok: false };
    });
  }

  function contactType(anchor) {
    var href = (anchor.getAttribute("href") || "").trim();
    if (!href) return null;
    if (anchor.hasAttribute("data-whatsapp-message-key")) return "whatsapp";
    if (/^(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)(?:\/|$)/i.test(href)) return "whatsapp";
    if (/^whatsapp:/i.test(href)) return "whatsapp";
    if (/^mailto:/i.test(href)) return "email_link";
    return null;
  }

  function existingContactIntentId(href) {
    var url;
    try {
      url = new URL(href || "", window.location.origin);
    } catch (error) {
      return null;
    }

    var message = cleanValue(url.searchParams.get("text"), 3500) ||
      cleanValue(url.searchParams.get("body"), 3500) || "";
    var match = message.match(/(?:Reference|Referencia):\s*(ci_[A-Za-z0-9_-]{4,120})/i);
    return match ? match[1] : null;
  }

  function whatsappDestination(url, anchor) {
    var configured = cleanValue(anchor.getAttribute("data-whatsapp-number"), 32);
    if (configured) return configured.replace(/\D/g, "");

    var pathNumber = (url.pathname || "").replace(/\D/g, "");
    if (pathNumber) return pathNumber;

    return cleanValue(url.searchParams.get("phone"), 32);
  }

  function agentForDestination(destination, anchor) {
    var explicit = cleanValue(anchor.getAttribute("data-agent-id"), 64);
    if (explicit) return explicit;

    var digits = String(destination || "").replace(/\D/g, "");
    if (digits === "13054585402") return "susana";
    if (digits === "593969076501") return "mbw_admin";
    return null;
  }

  function addReferenceToWhatsApp(anchor, contactIntentId) {
    var href = anchor.getAttribute("href") || "";
    var url;
    try {
      url = new URL(href, window.location.origin);
    } catch (error) {
      return null;
    }

    var language = (document.documentElement.lang || "en").toLowerCase();
    var referenceLabel = language.indexOf("es") === 0 ? "Referencia" : "Reference";
    var referenceLine = referenceLabel + ": " + contactIntentId;
    var message = cleanValue(url.searchParams.get("text"), 3500) || "";
    if (message.indexOf(contactIntentId) === -1) {
      message = message ? message + "\n\n" + referenceLine : referenceLine;
    }
    url.searchParams.set("text", message);
    anchor.setAttribute("href", url.toString());

    return {
      destination: whatsappDestination(url, anchor),
      agent_id: agentForDestination(whatsappDestination(url, anchor), anchor)
    };
  }

  function addReferenceToEmail(anchor, contactIntentId) {
    var href = anchor.getAttribute("href") || "";
    var url;
    try {
      url = new URL(href);
    } catch (error) {
      return null;
    }

    var language = (document.documentElement.lang || "en").toLowerCase();
    var referenceLabel = language.indexOf("es") === 0 ? "Referencia" : "Reference";
    var referenceLine = referenceLabel + ": " + contactIntentId;
    var body = cleanValue(url.searchParams.get("body"), 3500) || "";
    if (body.indexOf(contactIntentId) === -1) {
      body = body ? body + "\n\n" + referenceLine : referenceLine;
    }
    url.searchParams.set("body", body);
    anchor.setAttribute("href", url.toString());

    return {
      destination: cleanValue(url.pathname, 320),
      agent_id: cleanValue(anchor.getAttribute("data-agent-id"), 64)
    };
  }

  function contactPayload(anchor, channel, contactIntentId, details) {
    var dataset = anchor.dataset || {};
    var label = cleanValue(dataset.analyticsLabel, 320) ||
      cleanValue(anchor.getAttribute("aria-label"), 320) ||
      cleanValue(anchor.textContent, 320);

    return {
      contact_intent_id: contactIntentId,
      visitor_id: state.visitor_id,
      session_id: state.session_id,
      channel: channel,
      agent_id: details && details.agent_id,
      destination: details && details.destination,
      message_key: cleanValue(anchor.getAttribute("data-whatsapp-message-key"), 128),
      tour_interest: cleanValue(dataset.analyticsTour || dataset.analyticsGuide || label, 320),
      page_url: safeLandingPage(),
      cta_location: cleanValue(dataset.analyticsLocation, 128),
      cta_label: label,
      page_language: cleanValue(dataset.analyticsPageLanguage || document.documentElement.lang || "en", 12),
      intent_status: "opened",
      attribution_quality: statusFor(state) === "captured" ? "verified" : "partial",
      occurred_at: nowIso()
    };
  }

  function sendContactIntent(payload) {
    var originState = activeState();
    if (!originState) return Promise.resolve(null);
    // Freeze the touch that caused this enquiry before later tabs change the session.
    payload.attribution = JSON.parse(JSON.stringify(payloadFor(originState)));
    return window.fetch(CONTACT_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (response) {
      if (response.status === 409 && activeState() === originState) {
        return send(originState).then(function () {
          if (activeState() !== originState) return null;
          return window.fetch(CONTACT_ENDPOINT, {
            method: "POST",
            credentials: "same-origin",
            keepalive: true,
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload)
          });
        });
      }
      return response;
    }).then(function (response) {
      if (!response || !response.ok || activeState() !== originState) return false;
      return response.json().then(function (body) {
        return activeState() === originState && body.ok === true && body.contact_intent_id === payload.contact_intent_id;
      });
    }).catch(function (error) {
      if (window.console && typeof window.console.warn === "function") {
        window.console.warn("MBW contact intent was not saved", error);
      }
      return null;
    });
  }

  function setHiddenField(form, name, value) {
    var field = form.querySelector('input[type="hidden"][name="' + name + '"]');
    if (!field) {
      field = document.createElement("input");
      field.type = "hidden";
      field.name = name;
      form.appendChild(field);
    }
    field.value = value == null ? "" : String(value);
  }

  function touchFields(prefix, touch) {
    var value = touch || {};
    var fields = {};
    fields[prefix + "_source"] = value.source;
    fields[prefix + "_medium"] = value.medium;
    fields[prefix + "_campaign"] = value.campaign;
    fields[prefix + "_content"] = value.content;
    fields[prefix + "_term"] = value.term;
    fields[prefix + "_landing_page"] = value.landing_page;
    fields[prefix + "_referrer"] = value.referrer;
    fields[prefix + "_date"] = value.date;
    return fields;
  }

  function contactFormPath(form) {
    var action = form.getAttribute("action") || "";
    var pathname;
    try {
      pathname = new URL(action, window.location.origin).pathname;
    } catch (error) {
      return null;
    }
    if (pathname === "/api/contact" || pathname === "/api/book-tour") return pathname;
    return null;
  }

  function handleContactFormSubmit(event) {
    if (!qaTraffic && !activeState()) return;
    var form = event.target;
    if (!form || form.tagName !== "FORM") return;

    var formPath = contactFormPath(form);
    if (!formPath) return;

    // Send only synthetic campaign fields to CRM for this controlled test.
    // QA traffic still skips visitor storage, contact intents, and analytics.
    if (qaTraffic && formPath === "/api/contact") {
      var params = new URLSearchParams(window.location.search || "");
      var campaign = "internal-contact-router-verification";
      if (params.get("mbw_qa") === "1" && params.get("utm_campaign") === campaign &&
          params.get("utm_source") === "qa_contact" && params.get("utm_medium") === "referral") {
        var accepted = privacyChoice() === "accepted";
        setHiddenField(form, "consent_status", accepted ? "accepted" : "rejected");
        setHiddenField(form, "contact_intent_id", accepted ? makeContactIntentId() : "");
        setHiddenField(form, "utm_source", accepted ? "qa_contact" : "");
        setHiddenField(form, "utm_medium", accepted ? "referral" : "");
        setHiddenField(form, "utm_campaign", accepted ? campaign : "");
        setHiddenField(form, "attribution_status", accepted ? "captured" : "");
        setHiddenField(form, "attribution_quality", accepted ? "partial" : "");
      }
      return;
    }
    if (!activeState()) return;

    var contactIntentId = makeContactIntentId();
    var utm = currentUtm(state);
    var fields = {
      contact_intent_id: contactIntentId,
      meta_event_id: "lead_" + contactIntentId,
      website_visitor_id: state.visitor_id,
      website_session_id: state.session_id,
      consent_status: state.consent_status || "unknown",
      attribution_status: statusFor(state),
      attribution_quality: statusFor(state) === "captured" ? "verified" : "partial",
      utm_source: utm.source,
      utm_medium: utm.medium,
      utm_campaign: utm.campaign,
      utm_content: utm.content,
      utm_term: utm.term,
      gclid: state.click_ids && state.click_ids.gclid,
      gbraid: state.click_ids && state.click_ids.gbraid,
      wbraid: state.click_ids && state.click_ids.wbraid,
      fbclid: state.click_ids && state.click_ids.fbclid,
      meta_fbp: readCookie("_fbp"),
      meta_fbc: readCookie("_fbc"),
      meta_campaign_id: state.meta && state.meta.meta_campaign_id,
      meta_adset_id: state.meta && state.meta.meta_adset_id,
      meta_ad_id: state.meta && state.meta.meta_ad_id
    };
    Object.assign(fields, touchFields("first_touch", state.first_touch));
    Object.assign(fields, touchFields("last_touch", state.last_touch));
    Object.keys(fields).forEach(function (name) {
      setHiddenField(form, name, fields[name]);
    });

    var submitter = event.submitter;
    var submitLabel = cleanValue(submitter && submitter.textContent, 320) ||
      cleanValue(form.getAttribute("data-analytics-label"), 320) ||
      "Contact form submission";
    var action = form.getAttribute("action") || "/api/contact";
    sendContactIntent({
      contact_intent_id: contactIntentId,
      visitor_id: state.visitor_id,
      session_id: state.session_id,
      channel: "email_form",
      destination: action,
      message_key: null,
      tour_interest: null,
      page_url: safeLandingPage(),
      cta_location: cleanValue(form.getAttribute("data-analytics-location"), 128) || "contact_form",
      cta_label: submitLabel,
      page_language: cleanValue(form.getAttribute("data-analytics-page-language") || document.documentElement.lang || "en", 12),
      intent_status: "submitted",
      attribution_quality: fields.attribution_quality,
      occurred_at: nowIso()
    });
  }

  function handleContactClick(event) {
    if (!activeState()) return;
    var target = event.target;
    var anchor = target && typeof target.closest === "function" ? target.closest("a") : null;
    if (!anchor) return;

    var channel = contactType(anchor);
    var href = anchor.getAttribute("href") || "";
    if (/^tel:/i.test(href)) recordJourney("contact_click", placement(anchor));
    try {
      var destination = new URL(href, window.location.origin);
      if ((destination.origin === window.location.origin && /^\/(?:book-tour|es\/reservar-tour)\/?$/.test(destination.pathname)) ||
          /(?:^|\.)(?:checkout\.stripe\.com|viator\.com|getyourguide\.com|fareharbor\.com|bokun\.io|rezdy\.com)$/.test(destination.hostname)) {
        recordJourney("booking_click", placement(anchor));
      }
    } catch (error) { /* Other links retain normal browser behavior. */ }
    if (!channel) return;
    // site-config owns WhatsApp routing, including on pages that preload this script.
    if (channel === "whatsapp" && window.MBW_SITE_CONFIG && window.MBW_SITE_CONFIG.prepareAttributedWhatsAppUrl) return;

    if (existingContactIntentId(anchor.getAttribute("href") || "")) return;

    var contactIntentId = makeContactIntentId();
    var details = channel === "whatsapp"
      ? addReferenceToWhatsApp(anchor, contactIntentId)
      : addReferenceToEmail(anchor, contactIntentId);

    if (!details) return;
    sendContactIntent(contactPayload(anchor, channel, contactIntentId, details));
  }

  var state = null;
  var pageId;
  var milestones;

  function placement(anchor) {
    var location = anchor.getAttribute("data-analytics-location") || "";
    if (/floating|sticky|widget/i.test(location)) return "floating";
    if (/hero/i.test(location)) return "hero";
    if (/nav|header/i.test(location) || anchor.closest("header")) return "header";
    if (/footer/i.test(location) || anchor.closest("footer")) return "footer";
    return "content";
  }

  function pageCategory() {
    var path = (window.location.pathname || "/").replace(/^\/es(?=\/|$)/, "");
    if (!path || path === "/") return "home";
    if (/^\/(?:book-tour|reservar-tour)(?:\/|$)/.test(path)) return "booking";
    if (/^\/(?:tours|mindo-cloud-forest-tours)(?:\/|$)/.test(path)) return "tour";
    if (/^\/(?:activities|actividades)(?:\/|$)/.test(path)) return "activity";
    if (/^\/(?:contact|contacto)(?:\/|$)/.test(path)) return "contact";
    if (/^\/(?:recommendations|recomendaciones)(?:\/|$)/.test(path)) return "recommendations";
    if (/^\/(?:shop|tienda)(?:\/|$)/.test(path)) return "shop";
    if (/^\/(?:guide|guia|guides|guias)(?:\/|$)/.test(path)) return "guide";
    return "other";
  }

  function eventId(prefix) {
    return window.crypto && window.crypto.randomUUID && prefix + "_" + window.crypto.randomUUID().replace(/-/g, "");
  }

  function journeyEvent(name, detail) {
    if (!pageId) return null;
    var entry = { page_id: pageId, name: name, category: pageCategory(), language: /^es/i.test(document.documentElement.lang || "") ? "es" : "en", occurred_at: nowIso() };
    if (detail != null) entry.detail = detail;
    if (/click$/.test(name) || name === "recommendation_map_use" || name === "tour_inquiry_completed") entry.action_id = eventId("a");
    return entry;
  }

  function recordJourney(name, detail) {
    if (!activeState()) return;
    var event = journeyEvent(name, detail);
    if (event) send(state, [event]);
  }

  function recordScroll() {
    if (!activeState() || !pageId || !document.scrollingElement) return;
    var root = document.scrollingElement;
    var length = root.scrollHeight - root.clientHeight;
    if (length <= 0) return;
    var percent = 100 * root.scrollTop / length;
    var events = [25, 50, 75, 90].filter(function (value) {
      return percent >= value && !milestones.has(value);
    }).map(function (value) {
      milestones.add(value);
      return journeyEvent("scroll_depth", value);
    });
    if (events.length) send(state, events);
  }

  function activeState() {
    return consentStatus() === "accepted" ? state : null;
  }

  function syncConsent(status) {
    if (status !== "accepted" || consentStatus() !== "accepted") {
      var previous = state || readStorage();
      state = null;
      if (status === "rejected" || consentStatus() === "rejected") {
        try { window.localStorage.removeItem(STORAGE_KEY); }
        catch (error) { /* Collection stays disabled if storage is unavailable. */ }
        if (previous && previous.visitor_id && previous.session_id && !qaTraffic) {
          window.fetch(ENDPOINT, {
            method: "DELETE", credentials: "same-origin", keepalive: true,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ visitor_id: previous.visitor_id, session_id: previous.session_id })
          }).catch(function () {});
        }
      }
      return;
    }
    if (state) return;
    state = updateState(readStorage());
    writeStorage(state);
    pageId = eventId("p");
    milestones = new Set();
    var entry = journeyEvent("page_view");
    send(state, entry ? [entry] : []);
  }

  window.MBWAttribution = {
    version: VERSION,
    trackRecommendation: function (name, detail) {
      if (!/^(?:recommendation_map_use|lodging_profile_view|partner_booking_click|partner_website_click|tour_inquiry_completed)$/.test(name)) return;
      recordJourney(name, detail);
    },
    getPageUrl: function () { return activeState() ? safeLandingPage() : null; },
    getIds: function () {
      var allowed = activeState();
      return {
        visitor_id: allowed ? allowed.visitor_id : null,
        session_id: allowed ? allowed.session_id : null
      };
    },
    getAttribution: function () {
      var allowed = activeState();
      return allowed ? JSON.parse(JSON.stringify(payloadFor(allowed))) : null;
    },
    setConsent: function (status) {
      if (["unknown", "accepted", "rejected"].indexOf(status) === -1) return false;
      syncConsent(status);
      return true;
    },
    refresh: function () {
      if (!activeState()) return Promise.resolve({ ok: false });
      state = updateState(state);
      writeStorage(state);
      return send(state);
    },
    createContactIntent: function (anchor) {
      if (!activeState()) return null;
      if (!anchor || anchor.tagName !== "A") return null;
      var channel = contactType(anchor);
      if (!channel) return null;
      var existingId = existingContactIntentId(anchor.getAttribute("href") || "");
      if (existingId) return existingId;
      var contactIntentId = makeContactIntentId();
      var details = channel === "whatsapp"
        ? addReferenceToWhatsApp(anchor, contactIntentId)
        : addReferenceToEmail(anchor, contactIntentId);
      if (!details) return null;
      sendContactIntent(contactPayload(anchor, channel, contactIntentId, details));
      return contactIntentId;
    },
    prepareContactUrl: function (href, metadata) {
      if (!activeState()) return { url: String(href || ""), contact_intent_id: null };
      var anchor = document.createElement("a");
      var meta = metadata || {};
      anchor.setAttribute("href", String(href || ""));
      if (meta.label) anchor.setAttribute("data-analytics-label", String(meta.label));
      if (meta.location) anchor.setAttribute("data-analytics-location", String(meta.location));
      if (meta.tour) anchor.setAttribute("data-analytics-tour", String(meta.tour));
      if (meta.message_key) anchor.setAttribute("data-whatsapp-message-key", String(meta.message_key));
      if (meta.agent_id) anchor.setAttribute("data-agent-id", String(meta.agent_id));

      var channel = contactType(anchor);
      if (!channel) return { url: String(href || ""), contact_intent_id: null };

      var existingId = existingContactIntentId(anchor.getAttribute("href") || "");
      if (existingId) {
        return {
          url: anchor.getAttribute("href") || String(href || ""),
          contact_intent_id: existingId,
          saved: Promise.resolve(false)
        };
      }

      var contactIntentId = makeContactIntentId();
      var details = channel === "whatsapp"
        ? addReferenceToWhatsApp(anchor, contactIntentId)
        : addReferenceToEmail(anchor, contactIntentId);
      if (!details) return { url: String(href || ""), contact_intent_id: null };

      var saved = sendContactIntent(contactPayload(anchor, channel, contactIntentId, details));
      return {
        url: anchor.getAttribute("href") || String(href || ""),
        contact_intent_id: contactIntentId,
        saved: saved
      };
    }
  };

  document.addEventListener("click", handleContactClick, true);
  document.addEventListener("submit", handleContactFormSubmit, true);
  if (window.addEventListener) window.addEventListener("scroll", recordScroll, { passive: true });
  document.addEventListener("mbw:consent-update", function (event) {
    syncConsent(event.detail && event.detail.status);
  });
  syncConsent(consentStatus());
})();
