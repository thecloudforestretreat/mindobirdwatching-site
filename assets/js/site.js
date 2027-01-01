/* MBW privacy consent preferences for first-party attribution and GA4. */
(function loadMBWConsent() {
  "use strict";

  var STORAGE_KEY = "mbw_consent_v1";
  var CONSENT_VERSION = 1;
  var path = window.location.pathname || "/";
  if (/^\/(?:es\/)?(?:admin|testing|video-preview|previews)(?:\/|$)/i.test(path) ||
      /^\/(?:es\/)?(?:book-tour\/pay|reservar-tour\/pagar)(?:\/|$)/i.test(path)) return;

  function readChoice() {
    if (window.navigator && window.navigator.globalPrivacyControl === true) return { choice: "rejected" };
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== CONSENT_VERSION) return null;
      if (parsed.choice !== "accepted" && parsed.choice !== "rejected") return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  var savedChoice = readChoice();
  window.__mbwConsentStatus = savedChoice ? savedChoice.choice : "unknown";
  window["ga-disable-G-1ZYLW22XWP"] = window.__mbwConsentStatus !== "accepted";

  function expireCookie(name) {
    var host = window.location.hostname || "";
    var domains = ["", host, "." + host];
    if (host.indexOf("www.") === 0) domains.push("." + host.slice(4));
    domains.forEach(function (domain) {
      var domainPart = domain ? "; domain=" + domain : "";
      document.cookie = name + "=; Max-Age=0; path=/" + domainPart + "; SameSite=Lax";
    });
  }

  function clearOptionalCookies() {
    var names = (document.cookie || "").split(";").map(function (part) {
      return part.split("=")[0].trim();
    }).filter(function (name) {
      return /^_ga(?:_|$)/.test(name) || name === "_gid" || name === "_gat" || name === "_fbp" || name === "_fbc";
    });
    names.forEach(expireCookie);
  }

  function persistChoice(choice) {
    var record = {
      version: CONSENT_VERSION,
      choice: choice,
      updated_at: new Date().toISOString()
    };
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record)); }
    catch (error) { /* Consent still applies for this page even if storage is unavailable. */ }
    return record;
  }

  function emitChoice(choice) {
    if (window.navigator && window.navigator.globalPrivacyControl === true) choice = "rejected";
    window.__mbwConsentStatus = choice;
    window["ga-disable-G-1ZYLW22XWP"] = choice !== "accepted";
    if (choice === "rejected") clearOptionalCookies();

    try {
      document.dispatchEvent(new CustomEvent("mbw:consent-update", {
        detail: { status: choice }
      }));
    } catch (error) { /* The stored choice continues to apply. */ }
  }

  window.addEventListener("storage", function (event) {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    var saved = readChoice();
    var choice = saved ? saved.choice : "rejected";
    if (window.__mbwConsentStatus !== choice) emitChoice(choice);
  });

  function isSpanish() {
    var lang = (document.documentElement.getAttribute("lang") || "").toLowerCase();
    return lang.indexOf("es") === 0 || /^\/es(?:\/|$)/i.test(window.location.pathname || "");
  }

  function addStyles() {
    if (document.getElementById("mbw-consent-styles")) return;
    var style = document.createElement("style");
    style.id = "mbw-consent-styles";
    style.textContent = [
      ".mbwConsent{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;max-width:760px;margin:0 auto;padding:16px;border:1px solid rgba(10,87,42,.22);border-radius:16px;background:#fff;color:#10231a;box-shadow:0 12px 38px rgba(0,0,0,.22);font:15px/1.45 system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif}",
      ".mbwConsent[hidden]{display:none!important}",
      ".mbwConsent__row{display:flex;align-items:center;gap:16px}",
      ".mbwConsent__copy{flex:1;min-width:0}",
      ".mbwConsent__title{margin:0 0 4px;color:#0a572a;font-size:17px;font-weight:800}",
      ".mbwConsent__text{margin:0;color:#33463b}",
      ".mbwConsent__text a{color:#0a572a;font-weight:700}",
      ".mbwConsent__actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}",
      ".mbwConsent__button{min-height:42px;padding:9px 15px;border:1px solid #0a572a;border-radius:999px;background:#fff;color:#0a572a;font:inherit;font-weight:800;cursor:pointer}",
      ".mbwConsent__button--accept{background:#0a572a;color:#fff}",
      ".mbwConsent__button:focus-visible,.mbwConsentManage:focus-visible{outline:3px solid #f2c94c;outline-offset:2px}",
      ".mbwConsentManage{position:fixed;left:12px;bottom:12px;z-index:2147482999;padding:7px 11px;border:1px solid rgba(10,87,42,.28);border-radius:999px;background:rgba(255,255,255,.96);color:#0a572a;box-shadow:0 4px 16px rgba(0,0,0,.14);font:700 12px/1 system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;cursor:pointer}",
      ".mbwConsentManage[hidden]{display:none!important}",
      "@media(max-width:680px){.mbwConsent{left:10px;right:10px;bottom:10px;padding:14px}.mbwConsent__row{display:block}.mbwConsent__actions{margin-top:12px}.mbwConsent__button{flex:1}.mbwConsentManage{left:8px;bottom:8px}}"
    ].join("");
    document.head.appendChild(style);
  }

  function buildBanner() {
    if (!document.body || document.getElementById("mbw-consent")) return;
    addStyles();

    var spanish = isSpanish();
    var banner = document.createElement("section");
    banner.id = "mbw-consent";
    banner.className = "mbwConsent";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-live", "polite");
    banner.setAttribute("aria-labelledby", "mbw-consent-title");
    banner.innerHTML =
      '<div class="mbwConsent__row">' +
        '<div class="mbwConsent__copy">' +
          '<h2 class="mbwConsent__title" id="mbw-consent-title">' +
            (spanish ? "Tu privacidad" : "Your privacy") +
          '</h2>' +
          '<p class="mbwConsent__text">' +
            (spanish
              ? 'Usamos analítica opcional para mejorar el sitio y medir nuestros anuncios. El sitio, WhatsApp y los formularios funcionan aunque rechaces. <a href="/es/politica-de-privacidad/">Política de privacidad</a>.'
              : 'We use optional analytics to improve the site and measure our ads. The site, WhatsApp, and forms still work if you decline. <a href="/privacy-policy/">Privacy policy</a>.') +
          '</p>' +
        '</div>' +
        '<div class="mbwConsent__actions">' +
          '<button class="mbwConsent__button" type="button" data-mbw-consent="reject">' +
            (spanish ? "Rechazar" : "Decline") +
          '</button>' +
          '<button class="mbwConsent__button mbwConsent__button--accept" type="button" data-mbw-consent="accept">' +
            (spanish ? "Aceptar" : "Accept") +
          '</button>' +
        '</div>' +
      '</div>';

    var manage = document.createElement("button");
    manage.type = "button";
    manage.id = "mbw-consent-manage";
    manage.className = "mbwConsentManage";
    manage.textContent = spanish ? "Privacidad" : "Privacy";
    manage.setAttribute("aria-label", spanish ? "Cambiar preferencias de privacidad" : "Change privacy preferences");

    function showBanner() {
      banner.hidden = false;
      manage.hidden = true;
      window.setTimeout(function () {
        var first = banner.querySelector("button");
        if (first) first.focus();
      }, 0);
    }

    function hideBanner() {
      banner.hidden = true;
      manage.hidden = false;
    }

    banner.addEventListener("click", function (event) {
      var button = event.target && event.target.closest ? event.target.closest("[data-mbw-consent]") : null;
      if (!button) return;
      var choice = button.getAttribute("data-mbw-consent") === "accept" ? "accepted" : "rejected";
      persistChoice(choice);
      emitChoice(choice);
      hideBanner();
    });

    manage.addEventListener("click", showBanner);
    document.body.appendChild(banner);
    document.body.appendChild(manage);

    if (savedChoice) hideBanner();
    else showBanner();

    window.MBWConsent = {
      version: "1.0.0",
      getStatus: function () { return window.__mbwConsentStatus || "unknown"; },
      open: showBanner,
      accept: function () { persistChoice("accepted"); emitChoice("accepted"); hideBanner(); },
      reject: function () { persistChoice("rejected"); emitChoice("rejected"); hideBanner(); }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildBanner);
  else buildBanner();
})();

/* Third-party video players load only with an active optional consent choice. */
(function () {
  "use strict";
  var placeholders = new WeakMap();
  var visibility = typeof IntersectionObserver === "function" ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      visibility.unobserve(entry.target);
      mountPlayer(entry.target);
    });
  }, { rootMargin: "300px 0px" }) : null;

  function videoConsentAllowed() {
    if (window.__mbwConsentStatus !== "accepted" || window.navigator.globalPrivacyControl === true) return false;
    var query = new URLSearchParams(window.location.search || "");
    if (query.get("mbw_qa") === "1") return false;
    try { if (window.sessionStorage.getItem("mbw_qa") === "1") return false; }
    catch (error) { /* GPC and the current page's consent still apply. */ }
    return true;
  }

  function slideIsActive(frame) {
    return !frame.closest(".videoCarouselSlide:not(.active)");
  }

  function mountPlayer(frame) {
    if (!frame.isConnected || !videoConsentAllowed() || !slideIsActive(frame)) return;
    // The placeholder may have a pending native lazy navigation to srcdoc.
    // Start a fresh, eager iframe only once it is near the viewport.
    var player = document.createElement("iframe");
    Array.from(frame.attributes).forEach(function (attribute) {
      if (["src", "srcdoc", "loading"].indexOf(attribute.name) === -1) {
        player.setAttribute(attribute.name, attribute.value);
      }
    });
    player.setAttribute("src", frame.getAttribute("data-mbw-video-src"));
    placeholders.set(player, frame);
    frame.replaceWith(player);
  }

  function syncVideoConsent() {
    var allowed = videoConsentAllowed();
    document.querySelectorAll("iframe[data-mbw-video-src]").forEach(function (frame) {
      var source = frame.getAttribute("data-mbw-video-src");
      if (!/^https:\/\/www\.youtube-nocookie\.com\/embed\//.test(source || "")) return;
      if (allowed && slideIsActive(frame)) {
        if (frame.hasAttribute("srcdoc")) {
          if (visibility) visibility.observe(frame);
          else mountPlayer(frame);
        } else if (frame.getAttribute("src") !== source) {
          frame.setAttribute("src", source);
        }
        return;
      }
      if (visibility) visibility.unobserve(frame);
      if (!frame.getAttribute("src")) return;
      var placeholder = placeholders.get(frame) || frame.mbwVideoFacade;
      if (placeholder) {
        frame.replaceWith(placeholder);
        return;
      }
      var link = document.createElement("a");
      link.className = frame.className;
      link.href = frame.getAttribute("data-mbw-video-watch") || "https://www.youtube.com/";
      link.rel = "noopener noreferrer";
      link.textContent = /^es/i.test(document.documentElement.lang) ? "Ver en YouTube" : "Watch on YouTube";
      frame.replaceWith(link);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncVideoConsent);
  else syncVideoConsent();
  document.addEventListener("mbw:consent-update", syncVideoConsent);
  document.addEventListener("mbw:video-slide-change", syncVideoConsent);
})();

/* MBW shared attribution loader */
(function loadMBWAttribution() {
  "use strict";

  var path = window.location.pathname || "/";
  if (/^\/admin(?:\/|$)/i.test(path) || /^\/book-tour\/pay(?:\/|$)/i.test(path)) return;
  if (window.MBWAttribution) {
    window.MBWAttributionReady = window.MBWAttributionReady || Promise.resolve(window.MBWAttribution);
    window.MBWLoadAttribution = window.MBWLoadAttribution || function () { return window.MBWAttributionReady; };
    return;
  }

  var existingScript = document.querySelector('script[data-mbw-attribution="true"]');
  if (existingScript) {
    window.MBWLoadAttribution = window.MBWLoadAttribution || function () {
      return window.MBWAttributionReady || Promise.reject(new Error("MBW attribution collector is unavailable"));
    };
    return;
  }

  var script = document.createElement("script");
  script.src = "/assets/js/mbw-attribution.js?v=20261216-recommendations";
  script.async = true;
  script.setAttribute("data-mbw-attribution", "true");
  window.MBWAttributionReady = new Promise(function (resolve, reject) {
    script.addEventListener("load", function () {
      if (window.MBWAttribution) resolve(window.MBWAttribution);
      else reject(new Error("MBW attribution collector did not initialize"));
    }, { once: true });
    script.addEventListener("error", function () {
      if (window.console && typeof window.console.warn === "function") {
        window.console.warn("MBW attribution collector could not be loaded");
      }
      reject(new Error("MBW attribution collector could not be loaded"));
    }, { once: true });
  });
  window.MBWLoadAttribution = function () { return window.MBWAttributionReady; };
  document.head.appendChild(script);
})();

/* Mindo Bird Watching global site controller and consented GA4 events. */
(function () {
  "use strict";

  var GA_ID = "G-1ZYLW22XWP";
  var SCROLL_MILESTONES = [25, 50, 75, 90];
  var sentScroll = {};
  var startedForms = {};
  var visibleFormStates = {};
  var analyticsPageViewSent = false;

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function absUrl(value) {
    try { return new URL(value || window.location.href, window.location.origin).href; }
    catch (e) { return value || ""; }
  }

  function cleanText(value) {
    return (value || "").toString().replace(/\s+/g, " ").trim();
  }

  function safeDataset(el, key) {
    if (!el || !el.dataset) return "";
    return el.dataset[key] || "";
  }

  function getMeta(name) {
    var el = document.querySelector('meta[name="' + name + '"]') || document.querySelector('meta[property="' + name + '"]');
    return el ? (el.getAttribute("content") || "") : "";
  }

  function getPageType() {
    if (!document.body) return "unknown";
    return document.body.getAttribute("data-page-type") ||
      document.body.getAttribute("data-analytics-page-type") ||
      "unknown";
  }

  function getPageLanguage() {
    var htmlLang = document.documentElement ? document.documentElement.getAttribute("lang") : "";
    if (!document.body) return htmlLang || "unknown";
    return document.body.getAttribute("data-page-language") ||
      document.body.getAttribute("data-analytics-page-language") ||
      htmlLang ||
      "unknown";
  }

  var recommendationSlug = /^(?:terrabambu|mindo-glambird|mindoloft|cabanas-armonia|el-septimo-paraiso|sachatamia|casa-de-vista-alta|bellavista-cloud-forest|mindo-eco|roca-mia|royal-river-suites|toucan-platinum-suites)$/;

  function getDeviceType() {
    var width = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 0;
    if (width > 0 && width < 768) return "mobile";
    if (width >= 768 && width < 1024) return "tablet";
    return "desktop";
  }

  function taggedAnalyticsTest() {
    var query = new URLSearchParams(window.location.search || "");
    return query.get("mbw_qa") === "1" || query.get("mbw_debug") === "true" || query.get("debug_mode") === "true" ||
      ["utm_source", "utm_content", "utm_campaign"].some(function (key) { return /^qa(?:_|-|$)/i.test(query.get(key) || ""); });
  }

  // A noopener booking tab has its own sessionStorage. Propagate just the QA
  // flag to the two local booking forms, never campaign or visitor values.
  function retainBookingTestFlag() {
    var flagged = taggedAnalyticsTest();
    try { flagged = flagged || window.sessionStorage.getItem("mbw_qa") === "1"; } catch (ignore) {}
    if (!flagged) return;
    document.querySelectorAll('a[target="_blank"][data-analytics-event="tour_booking_click"][href]').forEach(function (link) {
      var target = new URL(link.href, window.location.origin);
      if (target.origin !== window.location.origin ||
          (target.pathname !== "/book-tour/" && target.pathname !== "/es/reservar-tour/")) return;
      target.searchParams.set("mbw_qa", "1");
      link.href = target.href;
    });
  }

  function analyticsAllowed() {
    if (window.__mbwConsentStatus !== "accepted" || window.navigator.globalPrivacyControl === true ||
        !/^(?:www\.)?mindobirdwatching\.com$/i.test(window.location.hostname)) return false;
    var tagged = taggedAnalyticsTest();
    try {
      if (tagged || window.localStorage.getItem("debug_mode") === "true") window.sessionStorage.setItem("mbw_qa", "1");
      return !tagged && window.sessionStorage.getItem("mbw_qa") !== "1";
    } catch (error) { return !tagged; }
  }

  // Keep Meta delivery independent of the legacy GTM container's GA4 tags.
  var metaPixelInitialized = false;

  function syncMetaPixel() {
    if (!analyticsAllowed()) {
      if (metaPixelInitialized) window.fbq("consent", "revoke");
      return;
    }
    if (metaPixelInitialized) {
      window.fbq("consent", "grant");
      return;
    }

    if (!window.fbq) {
      var pixel = window.fbq = function () {
        if (pixel.callMethod) pixel.callMethod.apply(pixel, arguments);
        else pixel.queue.push(arguments);
      };
      window._fbq = window._fbq || pixel;
      pixel.push = pixel;
      pixel.loaded = true;
      pixel.version = "2.0";
      pixel.queue = [];
      var script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      (document.head || document.documentElement).appendChild(script);
    }
    metaPixelInitialized = true;
    window.fbq("consent", "grant");
    window.fbq("init", "1403765671468161");
    window.fbq("trackSingle", "1403765671468161", "PageView");
  }

  var sentMetaLeadIds = new Set();
  document.addEventListener("mbw:tour-inquiry-completed", function (event) {
    var reference = event.detail && event.detail.reference;
    if (!analyticsAllowed() || typeof reference !== "string" ||
        !/^ci_(?!o_)[a-z0-9_-]{9,120}$/i.test(reference)) return;
    var eventId = "lead_" + reference;
    if (sentMetaLeadIds.has(eventId)) return;
    if (!metaPixelInitialized) syncMetaPixel();
    if (!metaPixelInitialized) return;
    sentMetaLeadIds.add(eventId);
    window.fbq("trackSingle", "1403765671468161", "Lead", {}, { eventID: eventId });
  });

  function getPageContext() {
    var path = window.location.pathname || "/";
    return {
      page_title: document.title || "",
      page_path: path,
      page_location: window.location.origin + path,
      page_language: /^es/i.test(getPageLanguage()) ? "es" : "en",
      content_group: document.body && document.body.getAttribute("data-content-group") || "",
      device_type: getDeviceType()
    };
  }

  function ensureGtag() {
    if (!analyticsAllowed()) return false;
    if (window.__mbwGa4Configured) return true;
    window.__mbwGa4Configured = true;
    window.dataLayer = window.dataLayer || [];
    // gtag.js expects Arguments objects. Keep the command queue private to this sender.
    gaCommand("js", new Date());
    gaCommand("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    gaCommand("config", GA_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: getPageContext().page_location,
      page_referrer: ""
    });
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    (document.head || document.documentElement).appendChild(script);
    return true;
  }

  function gaCommand() {
    window.dataLayer.push(arguments);
  }

  var reviewProviders = /^(?:google|tripadvisor|website)$/;
  var reviewLinkTypes = /^(?:business_profile|tour_listing|individual_review|write_review|site_reviews)$/;

  function sendEvent(name, payload, sourcePath) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(name || "") || !ensureGtag()) return;
    var context = getPageContext();
    var safe = {
      page_location: context.page_location,
      page_referrer: "",
      page_language: context.page_language,
      device_type: context.device_type
    };
    var data = payload || {};
    if (name === "internal_link_click" && data.cta_location === "tour_formats") {
      var expectedLabel = {
        "/tours/": "Choose your target birds",
        "/es/tours/": "Elige las aves que buscas"
      }[context.page_path];
      if (expectedLabel && data.event_label === expectedLabel) {
        safe.event_label = expectedLabel;
        safe.cta_location = "tour_formats";
      }
    }
    if (name === "review_link_click") {
      if (!reviewProviders.test(data.review_provider || "") || !reviewLinkTypes.test(data.review_link_type || "")) return;
      safe.review_provider = data.review_provider;
      safe.review_link_type = data.review_link_type;
    }
    if (name === "bird_audio_request") {
      var source = /^(?:https:\/\/xeno-canto\.org\/\d{1,10}|https:\/\/media\.ebird\.org\/catalog\?taxonCode=[a-z0-9]{1,20}&mediaType=audio)$/i;
      if (!source.test(data.link_url || "")) return;
      safe.link_url = data.link_url;
      if (/^[\p{L}\p{M} .’'()–-]{1,80}$/u.test(data.bird_name || "")) safe.bird_name = data.bird_name;
      if (/^(?:bird_gallery|bird_week|bird_quest|bird_comparison|bird_profile)$/.test(data.cta_location || "")) {
        safe.cta_location = data.cta_location;
      }
    }
    if (name === "page_view" && window.MBWAttribution) {
      var attribution = window.MBWAttribution.getAttribution();
      var touch = attribution && attribution.session.last_touch;
      if (touch && /^(?:chatgpt|perplexity|claude|gemini|copilot|google|bing|yahoo|duckduckgo|facebook|instagram|meta|x|linkedin|tiktok|youtube|reddit|pinterest|whatsapp|newsletter|experienceecuador|tripadvisor|viator)$/.test(touch.source || "")) {
        safe.campaign_source = touch.source;
        if (/^(?:ai_referral|organic|social|paid_search|paid_social|cpc|ppc|email|referral|qr|partner|organic_social|affiliate|sms)$/.test(touch.medium || "")) safe.campaign_medium = touch.medium;
      }
    }
    if (name === "page_view" && touch && touch.source === "mbw_lodging_partner" && touch.medium === "partner"
        && touch.campaign === "mindo_lodging_guide" && recommendationSlug.test(touch.content || "")) {
      safe.campaign_source = "mbw_lodging_partner";
      safe.campaign_medium = "partner";
      safe.campaign_name = "mindo_lodging_guide";
      safe.campaign_content = touch.content;
    }
    if (/^(?:recommendation_map_use|lodging_profile_view|partner_booking_click|partner_website_click|tour_inquiry_completed)$/.test(name)) {
      if (!/^(?:recommendations_hub|lodging_profile|tour_request)$/.test(data.surface || "")) return;
      safe.content_group = data.surface;
      if (recommendationSlug.test(data.lodging_id || "")) safe.lodging_id = data.lodging_id;
      if (/^(?:filter_type|filter_radius|sort|show_lodging|lodging_pin|cluster|landmark_photo|fit_all|reset|expand|collapse|drag_toggle|drag|zoom_in|zoom_out|walking_directions|driving_directions)$/.test(data.map_action || "")) safe.map_action = data.map_action;
      if (/^(?:recommendation_map|lodging_hero|lodging_content)$/.test(data.placement || "")) safe.cta_location = data.placement;
      if (/^(?:airbnb|cloudbeds|direct)$/.test(data.booking_provider || "")) safe.booking_provider = data.booking_provider;
      if (/^(?:chalet|suite|glamping)$/.test(data.lodging_option || "") && safe.lodging_id === "mindo-eco") safe.lodging_option = data.lodging_option;
      if (name === "tour_inquiry_completed" && /^(?:hub|profile|none)$/.test(data.recommendation_assist || "")) safe.recommendation_assist = data.recommendation_assist;
    }
    if ([25, 50, 75, 90].indexOf(data.scroll_percent) !== -1) safe.scroll_percent = data.scroll_percent;
    if (/^(?:header|hero|content|footer|floating|contact_form|final_cta|sticky_cta|mobile_nav|desktop_nav)$/.test(data.cta_location || "")) safe.cta_location = data.cta_location;
    if (name === "internal_link_click" && data.cta_location === "activity_itinerary" &&
        planningDestination(sourcePath || context.page_path, data.cta_location)) {
      safe.cta_location = data.cta_location;
    }
    if ((name === "itinerary_select" && /^(?:itinerary_card|quick_chooser)$/.test(data.cta_location)) ||
        (name === "itinerary_continue" && data.cta_location === "itinerary_builder")) {
      safe.cta_location = data.cta_location;
    }
    if (Object.prototype.hasOwnProperty.call(bearDestinations, context.page_path) &&
        (name === "bear_tour_click" || name === "internal_cta") &&
        /^(?:date_planning|quick_answer|media_opportunity_card|duration_options|related_content|closing|bear_format_comparison)$/.test(data.cta_location || "")) {
      safe.cta_location = data.cta_location;
    }
    if (name === "internal_link_click") {
      var destination = birdDestination(sourcePath || context.page_path, data.cta_location);
      if (destination) {
        safe.cta_location = data.cta_location;
        safe.link_url = window.location.origin + destination;
      }
    }
    if (sourcePath && planningDestination(sourcePath, data.cta_location)) safe.page_location = window.location.origin + sourcePath;
    if (/^(?:whatsapp|email|phone|internal|outbound|anchor)$/.test(data.link_type || "")) safe.link_type = data.link_type;
    gaCommand("event", name, safe);
  }

  // Legacy page scripts use gtag for events. Apply the same consent and payload rules.
  window.gtag = function (command, name, payload) {
    if (command === "event") sendEvent(name, payload);
  };

  function recordAnalyticsPage() {
    if (analyticsPageViewSent || !analyticsAllowed()) return;
    analyticsPageViewSent = true;
    var pending = window.MBWAttributionReady;
    if (pending) pending.then(function () { sendEvent("page_view"); }, function () { sendEvent("page_view"); });
    else sendEvent("page_view");
  }
  document.addEventListener("mbw:consent-update", function (event) {
    if (event.detail && event.detail.status === "accepted") {
      if (window.__mbwGa4Configured && analyticsAllowed()) gaCommand("consent", "update", { analytics_storage: "granted" });
      recordAnalyticsPage();
    }
    else {
      try { window.sessionStorage.removeItem(bearHandoffKey); } catch (error) {}
      try { window.sessionStorage.removeItem("mbw_recommendation_context_v1"); } catch (error) {}
      if (window.__mbwGa4Configured) gaCommand("consent", "update", { analytics_storage: "denied" });
    }
  });

  document.addEventListener("mbw:consent-update", syncMetaPixel);
  syncMetaPixel();

  // Record the visible page when a visitor returns after an idle interval.
  // No timer creates page views; only a real return or interaction does.
  var lastPageActivity = Date.now();
  var RETURN_PAGE_VIEW_IDLE_MS = 30 * 60 * 1000;
  function notePageActivity() {
    if (document.visibilityState === "hidden") return;
    var now = Date.now();
    if (now - lastPageActivity >= RETURN_PAGE_VIEW_IDLE_MS) {
      sendEvent("page_view", {page_view_reason:"return_after_inactivity"});
    }
    lastPageActivity = now;
  }
  document.addEventListener("visibilitychange", function() {
    if (document.visibilityState === "visible") notePageActivity();
  });
  window.addEventListener("pointerdown", notePageActivity, true);
  window.addEventListener("keydown", notePageActivity, true);
  window.addEventListener("scroll", notePageActivity, {passive:true});
  window.addEventListener("pageshow", function(event) {
    if (!event.persisted || !/^(www\.)?mindobirdwatching\.com$/i.test(window.location.hostname)) return;
    lastPageActivity = Date.now();
    sendEvent("page_view", {page_view_reason:"browser_history_restore"});
  });
  window.mbwAnalyticsTrack = sendEvent;
  window.mbwAnalyticsAllowed = analyticsAllowed;
  window.mbwAnalyticsContext = getPageContext;

  window.mbwAnalyticsDebugTest = function () {
    sendEvent("debug_test_event", {
      label: "Debug test event",
      event_label: "Debug test event",
      test_source: "window.mbwAnalyticsDebugTest"
    });
  };

  window.mbwAnalyticsFormSuccess = function (formName, extra) {
    var payload = extra || {};
    payload.form_name = formName || payload.form_name || "form";
    sendEvent("form_submit_success", payload);
  };

  window.mbwAnalyticsFormError = function (formName, errorMessage, extra) {
    var payload = extra || {};
    payload.form_name = formName || payload.form_name || "form";
    payload.error_message = errorMessage || payload.error_message || "Form submission error";
    sendEvent("form_submit_error", payload);
  };

  function isSameHost(url) {
    try { return new URL(url, window.location.origin).hostname === window.location.hostname; }
    catch (e) { return false; }
  }

  function classifyLink(a) {
    var href = a.getAttribute("href") || "";
    var lower = href.toLowerCase();

    if (!href || href.charAt(0) === "#") return "anchor";
    if (lower.indexOf("wa.me/") !== -1 || lower.indexOf("api.whatsapp.com") !== -1 || lower.indexOf("whatsapp://") === 0) return "whatsapp";
    if (lower.indexOf("mailto:") === 0) return "email";
    if (lower.indexOf("tel:") === 0) return "phone";
    if (isSameHost(href)) return "internal";
    return "outbound";
  }

  function inferLinkEvent(a) {
    var linkType = classifyLink(a);
    if (linkType === "whatsapp") return "whatsapp_click";
    if (linkType === "email") return "email_click";
    if (linkType === "phone") return "phone_click";
    if (linkType === "internal" || linkType === "anchor") return "internal_link_click";
    if (linkType === "outbound") return "outbound_link_click";
    return "link_click";
  }

  function payloadFromElement(el) {
    var d = el.dataset || {};
    var label = d.analyticsLabel || cleanText(el.textContent) || el.getAttribute("aria-label") || el.getAttribute("title") || "";
    var payload = {
      label: label,
      event_label: label,
      cta_label: d.analyticsLabel || label,
      cta_location: d.analyticsLocation || "",
      link_text: label,
      section_name: d.analyticsSection || "",
      page_type: d.analyticsPageType || getPageType(),
      page_language: d.analyticsPageLanguage || getPageLanguage(),
      region: d.analyticsRegion || "",
      location_name: d.analyticsLocationName || "",
      bird_name: d.analyticsBird || "",
      species_name: d.analyticsSpecies || "",
      habitat: d.analyticsHabitat || "",
      tour_name: d.analyticsTour || "",
      tour_type: d.analyticsTourType || "",
      tour_location: d.analyticsTourLocation || "",
      guide_name: d.analyticsGuide || "",
      experience_type: d.analyticsExperience || "",
      partner_name: d.analyticsPartner || "",
      form_name: d.analyticsForm || "",
      target_language: d.analyticsTargetLanguage || "",
      content_group: d.analyticsContentGroup || getPageContext().content_group || "",
      media_label: d.analyticsMedia || "",
      media_location: d.analyticsMediaLocation || d.analyticsLocation || "",
      error_message: d.analyticsErrorMessage || ""
    };

    if (el.tagName && el.tagName.toLowerCase() === "a") {
      payload.link_url = absUrl(el.getAttribute("href") || "");
      payload.link_type = classifyLink(el);
    }
    if (d.analyticsEvent === "bird_audio_request" && d.analyticsLinkUrl) payload.link_url = d.analyticsLinkUrl;

    return payload;
  }

  // A normal click can unload the page before gtag flushes its batch.
  // Carry only the known source path and timestamp, never the guest URL.
  var bearHandoffKey = "mbw_bear_planning_v1";
  var bearDestinations = {
    "/es/oso-de-anteojos-ecuador/": "/es/tours/tour-oso-de-anteojos-ecuador/",
    "/es/tours/tour-oso-de-anteojos-ecuador/": "/es/oso-de-anteojos-ecuador/#chances-title",
    "/spectacled-bear-ecuador/": "/tours/spectacled-bear-tour-ecuador/",
    "/tours/spectacled-bear-tour-ecuador/": "/spectacled-bear-ecuador/#chances-title"
  };

  function bearClickName(path) {
    return path.indexOf("/tours/") === -1 ? "bear_tour_click" : "internal_cta";
  }

  // Same-tab links can navigate before GA has drained the source page queue.
  // Allow only known pairs and placements; never retain query strings or guest data.
  var quitoDestinations = {
    "/quito-to-mindo-cloud-forest-day-trip/": "/quito-to-mindo-day-trip/",
    "/es/excursion-quito-mindo-bosque-nublado/": "/es/viaje-de-un-dia-quito-mindo/"
  };

  var itineraryDestinations = {
    "/mindo-birdwatching-itineraries/": "/contact/",
    "/es/itinerarios-avistamiento-aves-mindo/": "/es/contacto/"
  };

  var activityItineraries = {
    "/activities/chocolate-tour/": "/mindo-birdwatching-itineraries/#day-2",
    "/es/actividades/tour-de-chocolate/": "/es/itinerarios-avistamiento-aves-mindo/#day-2",
    "/activities/night-walk/": "/mindo-birdwatching-itineraries/#day-2",
    "/es/actividades/caminata-nocturna/": "/es/itinerarios-avistamiento-aves-mindo/#day-2"
  };

  // The same tour comparison page has distinct guide links. Only known routes can claim a click.
  var birdGuideRoutes = {
    "racket_guide": {
        "/tours/birds-you-can-see-in-mindo-half-day-vs-full-day/": "/booted-racket-tail/",
        "/es/tours/aves-que-puedes-ver-en-mindo-tour-medio-dia-vs-dia-completo/": "/es/colibri-cola-raqueta/"
    },
    "barbet_guide": {
        "/tours/birds-you-can-see-in-mindo-half-day-vs-full-day/": "/toucan-barbet/",
        "/es/tours/aves-que-puedes-ver-en-mindo-tour-medio-dia-vs-dia-completo/": "/es/barbudo-tucan/"
    },
    "racket_duration": {
        "/booted-racket-tail/": "/tours/birds-you-can-see-in-mindo-half-day-vs-full-day/",
        "/es/colibri-cola-raqueta/": "/es/tours/aves-que-puedes-ver-en-mindo-tour-medio-dia-vs-dia-completo/"
    },
    "barbet_route": {
        "/toucan-barbet/": "/tours/quest-five-toucans-guide/",
        "/es/barbudo-tucan/": "/es/tours/busqueda-cinco-tucanes-y-gallo-de-la-pena/"
    },
    "toucan_guide": {
      "/tours/birds-you-can-see-in-mindo-half-day-vs-full-day/": "/plate-billed-mountain-toucan/",
      "/es/tours/aves-que-puedes-ver-en-mindo-tour-medio-dia-vs-dia-completo/": "/es/tucan-andino-pico-laminado/"
    },
    "tanager_guide": {
      "/tours/birds-you-can-see-in-mindo-half-day-vs-full-day/": "/golden-naped-tanager/",
      "/es/tours/aves-que-puedes-ver-en-mindo-tour-medio-dia-vs-dia-completo/": "/es/tangara-nuquidorada/"
    },
    "toucan_route": {
      "/plate-billed-mountain-toucan/": "/tours/quest-five-toucans-guide/",
      "/es/tucan-andino-pico-laminado/": "/es/tours/busqueda-cinco-tucanes-y-gallo-de-la-pena/"
    },
    "tanager_duration": {
      "/golden-naped-tanager/": "/tours/birds-you-can-see-in-mindo-half-day-vs-full-day/",
      "/es/tangara-nuquidorada/": "/es/tours/aves-que-puedes-ver-en-mindo-tour-medio-dia-vs-dia-completo/"
    }
  };

  function birdDestination(source, placement) {
    if (!Object.prototype.hasOwnProperty.call(birdGuideRoutes, placement)) return null;
    var links = birdGuideRoutes[placement];
    return Object.prototype.hasOwnProperty.call(links, source) ? links[source] : null;
  }

  function planningDestination(source, placement) {
    var birdTarget = birdDestination(source, placement);
    if (birdTarget) return birdTarget;
    if (placement === "activity_itinerary" && Object.prototype.hasOwnProperty.call(activityItineraries, source)) {
      return activityItineraries[source];
    }
    if (placement === "itinerary_builder" && Object.prototype.hasOwnProperty.call(itineraryDestinations, source)) {
      return itineraryDestinations[source];
    }
    if (placement === "date_planning" && Object.prototype.hasOwnProperty.call(bearDestinations, source)) {
      return bearDestinations[source];
    }
    if ((placement === "hero" || placement === "final_cta") &&
        Object.prototype.hasOwnProperty.call(quitoDestinations, source)) return quitoDestinations[source];
    return null;
  }

  function planningEvent(placement, source) {
    if (birdDestination(source, placement)) return "internal_link_click";
    if (placement === "activity_itinerary") return "internal_link_click";
    if (placement === "itinerary_builder") return "itinerary_continue";
    return placement === "date_planning" ? bearClickName(source) : "cta_click";
  }

  function queueBearHandoff(e, el, name, data) {
    var source = window.location.pathname;
    var destination = planningDestination(source, data.cta_location);
    if (!destination || name !== planningEvent(data.cta_location, source) ||
        e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ||
        !el.matches("a[href]:not([download])") || (el.target && el.target !== "_self") ||
        el.href !== window.location.origin + destination || !analyticsAllowed()) return false;
    try {
      storePlanningClick(source, data.cta_location);
      return true;
    } catch (error) {
      return false; // Storage unavailable: use the ordinary consented click path.
    }
  }

  function storePlanningClick(source, placement) {
    var pending = { source: source, at: Date.now() };
    if (placement !== "date_planning") pending.placement = placement;
    window.sessionStorage.setItem(bearHandoffKey, JSON.stringify(pending));
  }

  function isPlanningTarget(routes) {
    return Object.keys(routes).some(function (key) { return routes[key] === window.location.pathname || routes[key] === window.location.pathname + window.location.hash; });
  }

  function consumeBearHandoff() {
    if (!Object.prototype.hasOwnProperty.call(bearDestinations, window.location.pathname) &&
        !isPlanningTarget(quitoDestinations) && !isPlanningTarget(itineraryDestinations) &&
        !isPlanningTarget(activityItineraries) &&
        !Object.keys(birdGuideRoutes).some(function (key) { return isPlanningTarget(birdGuideRoutes[key]); })) return;
    var pending;
    try {
      var raw = window.sessionStorage.getItem(bearHandoffKey);
      if (!raw) return;
      window.sessionStorage.removeItem(bearHandoffKey);
      pending = JSON.parse(raw);
    } catch (error) { return; }
    if (!pending || typeof pending.at !== "number" || typeof pending.source !== "string" ||
        (pending.placement !== undefined && typeof pending.placement !== "string") ||
        Date.now() < pending.at || Date.now() - pending.at > 15000 ||
        planningDestination(pending.source, pending.placement || "date_planning") !== window.location.pathname + window.location.hash ||
        !analyticsAllowed()) return;
    var location = pending.placement || "date_planning";
    if (location === "itinerary_builder") {
      var params = new URLSearchParams(window.location.search);
      if (params.get("itinerary") !== "1" || params.get("source_page") !== pending.source) return;
    }
    sendEvent(planningEvent(location, pending.source), { cta_location: location, link_type: "internal" }, pending.source);
  }

  function trackAttributedClick(e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-analytics-event]") : null;
    if (!el) return false;
    var eventName = el.getAttribute("data-analytics-event");
    var data = payloadFromElement(el);
    if (!queueBearHandoff(e, el, eventName, data)) sendEvent(eventName, data);
    return true;
  }

  function trackUnattributedLink(e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    if (a.closest("[data-analytics-event]")) return;

    var eventName = inferLinkEvent(a);
    var payload = payloadFromElement(a);
    payload.event_label = cleanText(a.textContent) || a.getAttribute("aria-label") || a.getAttribute("title") || payload.link_url;
    payload.label = payload.event_label;
    payload.link_text = payload.event_label;
    // The comparison module owns data-analytics-event. Keep plain field links on the global listener only.
    if (birdDestination(window.location.pathname, payload.cta_location) &&
        queueBearHandoff(e, a, eventName, payload)) return;
    sendEvent(eventName, payload);
  }

  function getReviewLink(a) {
    var href = a.getAttribute("href");
    if (!href || href.charAt(0) === "#" || a.hasAttribute("hreflang")) return null;

    var url = new URL(href, window.location.href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    var path = url.pathname;
    var host = url.hostname;
    if (url.origin === window.location.origin && /^\/(?:reviews|es\/resenas)\/?$/.test(path)) {
      return { review_provider: "website", review_link_type: "site_reviews" };
    }

    if (/^(?:www\.)?tripadvisor\.com$/.test(host) && /-d(?:34192556|34861950)-/.test(path)) {
      if (/^\/UserReviewEdit-/.test(path)) return { review_provider: "tripadvisor", review_link_type: "write_review" };
      if (/^\/ShowUserReviews-/.test(path)) return { review_provider: "tripadvisor", review_link_type: "individual_review" };
      if (/^\/AttractionProductReview-/.test(path)) return { review_provider: "tripadvisor", review_link_type: "tour_listing" };
      if (/^\/Attraction_Review-/.test(path)) return { review_provider: "tripadvisor", review_link_type: "business_profile" };
    }

    if (/^(?:(?:www|maps|search)\.)?google\.com$/.test(host) || /^(?:maps\.app\.goo\.gl|g\.page)$/.test(host)) {
      if (path === "/local/writereview" || url.searchParams.get("laa") === "merchant-review-solicitation" ||
          (host === "g.page" && /\/review\/?$/.test(path))) {
        return { review_provider: "google", review_link_type: "write_review" };
      }
      if (path.startsWith("/maps/reviews/") || a.dataset.reviewLinkType === "individual_review") {
        return { review_provider: "google", review_link_type: "individual_review" };
      }
      if (a.hasAttribute("data-google-review-summary") || a.dataset.reviewLinkType === "business_profile") {
        return { review_provider: "google", review_link_type: "business_profile" };
      }
    }
    return null;
  }

  function trackReviewLink(e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var review;
    try { review = getReviewLink(a); } catch (error) { return; }
    if (review) sendEvent("review_link_click", review);
  }

  function initCustomFaqClickTracking() {
    if (document.__mbwCustomFaqBound) return;
    document.__mbwCustomFaqBound = true;

    document.addEventListener("click", function (e) {
      var el = e.target && e.target.closest ? e.target.closest("[data-faq-question], .faq-question, .faq-toggle, .faq-card, .faq-item button, [aria-controls][aria-expanded]") : null;
      if (!el) return;
      if (el.closest("[data-analytics-event], [data-recommendation-map]")) return;
      if (el.tagName && el.tagName.toLowerCase() === "a") return;

      var expanded = el.getAttribute("aria-expanded");
      if (expanded === "false") return;

      var faqLabel = cleanText(el.textContent) || el.getAttribute("aria-label") || "FAQ expanded";
      sendEvent("faq_expand", {
        label: faqLabel,
        event_label: faqLabel,
        section_name: "faq"
      });
    }, true);
  }

  function trackPageView() {
    recordAnalyticsPage();
    if (window.__mbwPageViewEnhancedSent) return;
    window.__mbwPageViewEnhancedSent = true;
    sendEvent("page_view_enhanced", {
      meta_description: getMeta("description"),
      og_url: getMeta("og:url"),
      referrer: document.referrer || "",
      viewport_width: window.innerWidth || 0,
      viewport_height: window.innerHeight || 0
    });
  }

  function getScrollPercent() {
    var doc = document.documentElement;
    var body = document.body;
    var scrollTop = window.pageYOffset || doc.scrollTop || (body && body.scrollTop) || 0;
    var scrollHeight = Math.max(
      body ? body.scrollHeight : 0,
      body ? body.offsetHeight : 0,
      doc.clientHeight,
      doc.scrollHeight,
      doc.offsetHeight
    );
    var winHeight = window.innerHeight || doc.clientHeight || 0;
    var trackLength = Math.max(scrollHeight - winHeight, 1);
    return Math.min(100, Math.round((scrollTop / trackLength) * 100));
  }

  function checkScrollDepth() {
    var pct = getScrollPercent();
    SCROLL_MILESTONES.forEach(function (m) {
      if (!sentScroll[m] && pct >= m) {
        sentScroll[m] = true;
        sendEvent("scroll_depth", { scroll_percent: m });
      }
    });
  }

  function initScrollTracking() {
    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        checkScrollDepth();
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    checkScrollDepth();
  }

  function initNativeDetailsFaqTracking() {
    document.addEventListener("toggle", function (e) {
      var details = e.target;
      if (!details || details.tagName !== "DETAILS" || !details.open) return;
      if (details.getAttribute("data-analytics-event")) return;
      var summary = details.querySelector("summary");
      var faqLabel = summary ? cleanText(summary.textContent) : "FAQ expanded";
      sendEvent("faq_expand", {
        label: faqLabel,
        event_label: faqLabel,
        section_name: "faq"
      });
    }, true);
  }

  function getFormName(form) {
    return form.getAttribute("data-analytics-form") || form.getAttribute("name") || form.getAttribute("id") || "form";
  }

  function formPayload(form, extra) {
    var payload = extra || {};
    payload.form_name = getFormName(form);
    payload.section_name = safeDataset(form, "analyticsSection") || payload.section_name;
    return payload;
  }

  function initExperienceSelectionTracking() {
    document.addEventListener("change", function (event) {
      var field = event.target;
      if (!field || !field.closest || !field.closest("#bookTourForm")) return;
      if (field.name === "preferred_tour_type" && (field.tagName === "SELECT" || field.checked)) {
        var allowed = ["Half-Day Tour", "Full-Day Tour", "Photography-Focused Tour", "Night Walk", "Quito to Mindo Day Trip", "Custom / Private Tour", "Activity", "Not Sure Yet"];
        if (allowed.indexOf(field.value) !== -1) sendEvent("tour_selection", {form_name:"bookTourForm", experience_type:field.value, label:field.value});
      }
      if (field.name === "activity_choice" && !field.disabled) {
        var catalog = window.MBWExperienceCatalog || [];
        var activity = catalog.find(function (item) { return item.en === field.value; });
        if (activity) sendEvent("activity_selection", {form_name:"bookTourForm", experience_type:"Activity", label:activity.en});
      }
    });
  }

  function initFormTracking() {
    document.addEventListener("focusin", function (e) {
      var field = e.target;
      if (!field || !field.closest) return;
      var form = field.closest("form");
      if (!form) return;
      var name = getFormName(form);
      if (startedForms[name]) return;
      startedForms[name] = true;
      sendEvent("form_start", formPayload(form));
    });

    document.addEventListener("submit", function (e) {
      var form = e.target;
      if (!form || form.tagName !== "FORM") return;

      // Each genuine submission can produce one new confirmed event.
      // Hide/show polling still deduplicates repeated observations.
      var submittedName = getFormName(form);
      Object.keys(visibleFormStates).forEach(function (key) {
        if (key.indexOf("success:" + submittedName + ":") === 0 || key.indexOf("error:" + submittedName + ":") === 0) delete visibleFormStates[key];
      });
      // The planner navigates to a request form. Only intake can confirm an inquiry.
      if (form.id === "itineraryForm" && form.getAttribute("data-analytics-form") === "birdwatching_itinerary_builder") {
        if (e.isTrusted && form.checkValidity() && planningDestination(window.location.pathname, "itinerary_builder") && analyticsAllowed()) {
          try { storePlanningClick(window.location.pathname, "itinerary_builder"); }
          catch (unavailable) { sendEvent("itinerary_continue", {cta_location:"itinerary_builder", link_type:"internal"}); }
        }
        return;
      }
      var explicit = form.getAttribute("data-analytics-event");
      if (explicit) {
        sendEvent(explicit, payloadFromElement(form));
        return;
      }
      sendEvent("form_submit_attempt", formPayload(form));
    }, true);

    document.addEventListener("mbw:form-success", function (e) {
      var detail = e.detail || {};
      window.mbwAnalyticsFormSuccess(detail.form_name || detail.formName || "form", detail);
    });

    document.addEventListener("mbw:form-error", function (e) {
      var detail = e.detail || {};
      window.mbwAnalyticsFormError(detail.form_name || detail.formName || "form", detail.error_message || detail.errorMessage || "Form submission error", detail);
    });
  }

  function elementIsVisible(el) {
    if (!el) return false;
    var style = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (style && (style.display === "none" || style.visibility === "hidden" || style.opacity === "0")) return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function detectVisibleFormStates() {
    var successSelectors = [
      "[data-form-success]",
      ".form-success",
      ".success-message",
      ".contact-success",
      "[role='status']"
    ];

    var errorSelectors = [
      "[data-form-error]",
      ".form-error",
      ".error-message",
      ".contact-error",
      "[role='alert']"
    ];

    successSelectors.forEach(function (sel) {
      Array.prototype.slice.call(document.querySelectorAll(sel)).forEach(function (el) {
        if (!elementIsVisible(el) || el.closest("[data-recommendation-map]")) return;
        var formName = el.getAttribute("data-analytics-form") || el.getAttribute("data-form-success") || "form";
        var key = "success:" + formName + ":" + cleanText(el.textContent);
        if (visibleFormStates[key]) return;
        visibleFormStates[key] = true;
        var successLabel = cleanText(el.textContent) || "Form success";
        sendEvent("form_submit_success", {
          label: successLabel,
          form_name: formName,
          event_label: successLabel
        });
      });
    });

    errorSelectors.forEach(function (sel) {
      Array.prototype.slice.call(document.querySelectorAll(sel)).forEach(function (el) {
        if (!elementIsVisible(el)) return;
        var formName = el.getAttribute("data-analytics-form") || el.getAttribute("data-form-error") || "form";
        var msg = cleanText(el.textContent) || "Form submission error";
        var key = "error:" + formName + ":" + msg;
        if (visibleFormStates[key]) return;
        visibleFormStates[key] = true;
        sendEvent("form_submit_error", {
          label: msg,
          form_name: formName,
          error_message: msg,
          event_label: msg
        });
      });
    });
  }

  function initVisibleFormStateObserver() {
    detectVisibleFormStates();
    if (!window.MutationObserver || window.__mbwFormStateObserver) return;
    window.__mbwFormStateObserver = new MutationObserver(function () {
      detectVisibleFormStates();
    });
    window.__mbwFormStateObserver.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "aria-hidden"]
    });
  }

  function bootAnalytics() {
    retainBookingTestFlag();
    trackPageView();
    consumeBearHandoff();
    initScrollTracking();
    initNativeDetailsFaqTracking();
    initCustomFaqClickTracking();
    initFormTracking();
    initExperienceSelectionTracking();
    initVisibleFormStateObserver();

    if (!document.__mbwAnalyticsClickBound) {
      document.__mbwAnalyticsClickBound = true;
      document.addEventListener("click", function (e) {
        trackReviewLink(e);
        if (trackAttributedClick(e)) return;
        trackUnattributedLink(e);
      }, true);
      document.addEventListener("auxclick", function (e) {
        if (e.button !== 1) return;
        trackReviewLink(e);
        var birdLink = e.target && e.target.closest ? e.target.closest('a[data-analytics-event="bird_audio_request"]') : null;
        if (birdLink) sendEvent("bird_audio_request", payloadFromElement(birdLink));
      }, true);
    }
  }

  ready(bootAnalytics);
})();

/* /assets/js/site.js
   MBW mobile menu controller (drill-down) - STABLE
   Works even if:
   - header is <div class="topbar"> (not <header>)
   - data-mbw-header attribute is missing
   - menu button/panel use ids (#menuBtn/#menuPanel) or classes (.menuBtn/.menuPanel)
   - legacy CSS shipped submenus visible

   Behavior:
   - Hamburger toggles panel
   - On open: show main menu only, hide all submenus
   - .m-next opens submenu via data-target selector
   - .m-back goes back via data-back selector
*/

(function () {
  function qs(root, sel) { return (root || document).querySelector(sel); }
  function qsa(root, sel) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function findBtn(header) {
    return qs(header, ".menuBtn") || qs(header, "#menuBtn") || qs(header, "[data-menu-btn]");
  }

  function findPanel(header) {
    return qs(header, ".menuPanel") || qs(header, "#menuPanel") || qs(header, "[data-menu-panel]");
  }

  function forceHide(el) {
    if (!el) return;
    el.setAttribute("hidden", "");
    el.style.display = "none";
    el.setAttribute("aria-hidden", "true");
  }

  function forceShow(el) {
    if (!el) return;
    el.removeAttribute("hidden");
    el.style.display = "";
    el.setAttribute("aria-hidden", "false");
  }

  function initHeader(topbar) {
    if (!topbar) return;
    // The modern shared header is controlled by includes.js.
    // Avoid attaching a second toggle to statically rendered homepages.
    if (topbar.hasAttribute("data-mbw-header")) return;

    var btn = findBtn(topbar);
    var panel = findPanel(topbar);
    if (!btn || !panel) return;

    var mainView =
      qs(panel, ".m-main") ||
      qs(panel, ".menuList") ||
      panel;

    var subViews = qsa(panel, ".m-submenu");

    if (subViews.length === 0) {
      qsa(panel, "[id^='m-']").forEach(function (el) {
        if (el !== mainView) subViews.push(el);
      });
    }

    function legacySubmenuBlocks() {
      return qsa(panel, ".submenu, .subMenu, .submenuList, .menuSub, ul ul, ol ol");
    }

    function resetDrilldown() {
      subViews.forEach(forceHide);
      legacySubmenuBlocks().forEach(function (el) {
        if (el === mainView) return;
        forceHide(el);
      });
      forceShow(mainView);
    }

    function openPanel() {
      panel.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
      resetDrilldown();
    }

    function closePanel() {
      panel.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
      resetDrilldown();
    }

    function togglePanel(e) {
      if (e) e.preventDefault();
      if (panel.classList.contains("is-open")) closePanel();
      else openPanel();
    }

    if (!btn.__mbwBound) {
      btn.__mbwBound = true;
      btn.addEventListener("click", togglePanel, { passive: false });
      btn.addEventListener("touchend", togglePanel, { passive: false });
    }

    if (!document.__mbwDocBound) {
      document.__mbwDocBound = true;
      document.addEventListener("click", function (e) {
        var openPanels = qsa(document, "#siteHeader .menuPanel.is-open, #siteHeader #menuPanel.is-open");
        if (openPanels.length === 0) return;

        openPanels.forEach(function (p) {
          var h = p.closest("#siteHeader .topbar") || p.closest(".topbar");
          if (h && h.contains(e.target)) return;
          p.classList.remove("is-open");
        });
      });
    }

    if (!panel.__mbwBound) {
      panel.__mbwBound = true;
      panel.addEventListener("click", function (e) {
        var el = e.target;

        while (el && el !== panel && !(el.classList && el.classList.contains("m-next"))) {
          el = el.parentNode;
        }
        if (el && el.classList && el.classList.contains("m-next")) {
          var targetSel = el.getAttribute("data-target");
          if (!targetSel) return;
          var targetMenu = qs(panel, targetSel);
          if (!targetMenu) return;

          forceHide(mainView);
          subViews.forEach(forceHide);
          forceShow(targetMenu);
          e.preventDefault();
          return;
        }

        el = e.target;
        while (el && el !== panel && !(el.classList && el.classList.contains("m-back"))) {
          el = el.parentNode;
        }
        if (el && el.classList && el.classList.contains("m-back")) {
          var backSel = el.getAttribute("data-back");

          subViews.forEach(forceHide);

          if (backSel) {
            var backMenu = qs(panel, backSel);
            if (backMenu) forceShow(backMenu);
            else forceShow(mainView);
          } else {
            forceShow(mainView);
          }

          e.preventDefault();
          return;
        }
      });
    }

    resetDrilldown();
    btn.setAttribute("aria-expanded", "false");
  }

  function boot() {
    var bars = qsa(document, "#siteHeader .topbar");
    if (bars.length === 0) bars = qsa(document, ".topbar");
    bars.forEach(initHeader);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  if (!window.__mbwHeaderObserver && "MutationObserver" in window) {
    window.__mbwHeaderObserver = new MutationObserver(function () { boot(); });
    window.__mbwHeaderObserver.observe(document.documentElement || document.body, { childList: true, subtree: true });
  }
})();

/* MBW desktop dropdown controller - click-open with hover grace
   Keeps parent navigation available through the first submenu item. */

(function () {
  "use strict";

  function qsa(root, sel) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function isDesktop() {
    return (window.matchMedia && window.matchMedia("(min-width: 901px)").matches) ||
      (window.innerWidth || 0) >= 901;
  }

  function initHeaderDropdowns(topbar) {
    if (topbar && topbar.hasAttribute("data-mbw-header")) return; // Shared header is owned by includes.js.
    if (!topbar || topbar.__mbwDesktopDropdownsBound) return;

    var dropdowns = qsa(topbar, ".dropdown");
    if (!dropdowns.length) return;

    topbar.__mbwDesktopDropdownsBound = true;

    function closeDropdown(dropdown) {
      if (!dropdown) return;
      dropdown.classList.remove("is-open");
      var trigger = dropdown.querySelector(":scope > .pill");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
    }

    function closeAll(except) {
      dropdowns.forEach(function (dropdown) {
        if (dropdown !== except) closeDropdown(dropdown);
      });
    }

    function openDropdown(dropdown) {
      if (!dropdown || !isDesktop()) return;
      closeAll(dropdown);
      dropdown.classList.add("is-open");
      var trigger = dropdown.querySelector(":scope > .pill");
      if (trigger) trigger.setAttribute("aria-expanded", "true");
    }

    dropdowns.forEach(function (dropdown) {
      var trigger = dropdown.querySelector(":scope > .pill");
      var closeTimer = null;

      if (!trigger) return;

      function clearCloseTimer() {
        if (!closeTimer) return;
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }

      function scheduleClose() {
        clearCloseTimer();
        closeTimer = window.setTimeout(function () {
          closeDropdown(dropdown);
        }, 450);
      }

      trigger.addEventListener("click", function (event) {
        if (!isDesktop()) return;

        event.preventDefault();
        clearCloseTimer();

        if (dropdown.classList.contains("is-open")) {
          closeDropdown(dropdown);
        } else {
          openDropdown(dropdown);
        }
      });

      dropdown.addEventListener("mouseenter", function () {
        if (!isDesktop()) return;
        clearCloseTimer();
        openDropdown(dropdown);
      });

      dropdown.addEventListener("mouseleave", function () {
        if (!isDesktop()) return;
        scheduleClose();
      });

      dropdown.addEventListener("focusin", function () {
        if (!isDesktop()) return;
        clearCloseTimer();
        openDropdown(dropdown);
      });

      dropdown.addEventListener("focusout", function () {
        if (!isDesktop()) return;
        window.setTimeout(function () {
          if (!dropdown.contains(document.activeElement)) closeDropdown(dropdown);
        }, 80);
      });

      var menu = dropdown.querySelector(".dropdownMenu");
      if (menu) {
        menu.addEventListener("click", function () {
          closeDropdown(dropdown);
        });
      }
    });

    if (!document.__mbwDesktopDropdownDocBound) {
      document.__mbwDesktopDropdownDocBound = true;

      document.addEventListener("click", function (event) {
        if (!isDesktop()) return;
        var openDropdowns = qsa(document, "#siteHeader .dropdown.is-open");
        openDropdowns.forEach(function (dropdown) {
          if (!dropdown.contains(event.target)) closeDropdown(dropdown);
        });
      });

      document.addEventListener("keydown", function (event) {
        if (event.key !== "Escape") return;
        qsa(document, "#siteHeader .dropdown.is-open").forEach(closeDropdown);
      });

      window.addEventListener("resize", function () {
        if (isDesktop()) return;
        qsa(document, "#siteHeader .dropdown.is-open").forEach(closeDropdown);
      });
    }
  }

  function bootDesktopDropdowns() {
    qsa(document, "#siteHeader .topbar, .topbar[data-mbw-header]").forEach(initHeaderDropdowns);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootDesktopDropdowns);
  else bootDesktopDropdowns();

  if (!window.__mbwDesktopDropdownObserver && "MutationObserver" in window) {
    window.__mbwDesktopDropdownObserver = new MutationObserver(bootDesktopDropdowns);
    window.__mbwDesktopDropdownObserver.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true
    });
  }
})();

/* WhatsApp Smart CTA (MBW) v4 */

(function () {
  function getInlineWaQuestions() {
    var el = document.getElementById("mbwWaQuestions");
    if (!el) return null;
    try { return JSON.parse(el.textContent || el.innerText || "{}"); } catch (e) { return null; }
  }

  function normalizePath(p) {
    p = p || "/";
    if (p.length > 1 && p.charAt(p.length - 1) !== "/") p = p + "/";
    return p;
  }

  function isSpanishPath(p) {
    return p === "/es/" || p.indexOf("/es/") === 0;
  }

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function cleanText(value) {
    return (value || "").toString().replace(/\s+/g, " ").trim();
  }

  function isMobileLike() {
    var byWidth = window.matchMedia && window.matchMedia("(max-width: 900px)").matches;
    var byPointer = window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    var byTouch = ("ontouchstart" in window) || (navigator && navigator.maxTouchPoints && navigator.maxTouchPoints > 0);
    return !!(byWidth || byPointer || byTouch);
  }

  function getPageLabel() {
    var t = document.title || "";
    t = t.replace(/\s*\|\s*Mindo Bird Watching\s*$/i, "");
    return t.trim();
  }

  function setImgForViewport(root) {
    var img = qs(".mbwWaBirdImg", root);
    if (!img) return;

    var d = (root.getAttribute("data-wa-img-desktop") || "").toString();
    var m = (root.getAttribute("data-wa-img-mobile") || "").toString();
    var target = isMobileLike() ? (m || d) : (d || m);

    if (target && img.getAttribute("src") !== target) img.setAttribute("src", target);
  }

  function init(root) {
    if (!root || root.__mbwWaBirdInit) return;
    root.__mbwWaBirdInit = true;

    var btn = qs(".mbwWaBirdBtn", root);
    var closeBtn = qs(".mbwWaBirdClose", root);
    var backdrop = qs(".mbwWaBirdBackdrop", root);
    var actions = qsa(".mbwWaBirdAction", root);

    (function applyPerPageQuestions() {
      if (!actions || actions.length < 4) return;
      var data = getInlineWaQuestions();
      if (!data || !data.pages) return;

      var p = normalizePath(window.location.pathname || "/");
      var row = data.pages[p];
      if (!row) {
        var def = isSpanishPath(p) ? data.default_es : data.default_en;
        if (!def) return;
        row = def;
      }

      if (row.q1) actions[0].textContent = row.q1;
      if (row.q2) actions[1].textContent = row.q2;
      if (row.q3) actions[2].textContent = row.q3;
      if (row.q4) actions[3].textContent = row.q4;

      if (row.t1) actions[0].setAttribute("data-wa-template", row.t1);
      if (row.t2) actions[1].setAttribute("data-wa-template", row.t2);
      if (row.t3) actions[2].setAttribute("data-wa-template", row.t3);
      if (row.t4) actions[3].setAttribute("data-wa-template", row.t4);
    })();

    if (!btn) return;

    function getConfiguredWhatsAppNumber() {
      var config = window.MBW_SITE_CONFIG || {};
      var contact = config.contact || {};
      var configured = String(contact.whatsappNumberDigits || "").replace(/[^\d]/g, "");
      var fallback = String(root.getAttribute("data-wa-number") || "").replace(/[^\d]/g, "");

      return configured || fallback;
    }

    function buildLink(template) {
      var num = getConfiguredWhatsAppNumber();
      if (!num) return "";

      var config = window.MBW_SITE_CONFIG || {};
      var url = typeof config.whatsappPageUrl === "function"
        ? config.whatsappPageUrl()
        : window.location.origin + window.location.pathname;
      var msg = (template || "").replace("{url}", url);
      return "https://wa.me/" + num + "?text=" + encodeURIComponent(msg);
    }

    function prepareAttributedWhatsAppLink(link, label, location) {
      var config = window.MBW_SITE_CONFIG || {};
      if (typeof config.prepareAttributedWhatsAppUrl === "function") {
        return config.prepareAttributedWhatsAppUrl(link, {
          label: label || "WhatsApp smart CTA",
          location: location || "floating_whatsapp"
        });
      }

      var attribution = window.MBWAttribution;
      if (!attribution || typeof attribution.prepareContactUrl !== "function") {
        return Promise.reject(new Error("MBW attribution collector is unavailable"));
      }

      var prepared = attribution.prepareContactUrl(link, {
        label: label || "WhatsApp smart CTA",
        location: location || "floating_whatsapp"
      });
      if (!prepared || !prepared.url || !prepared.contact_intent_id || !prepared.saved) {
        return Promise.reject(new Error("WhatsApp reference save confirmation unavailable"));
      }
      return Promise.race([
        Promise.resolve(prepared.saved).then(function (saved) {
          if (!saved || window.__mbwConsentStatus !== "accepted" || (window.navigator && window.navigator.globalPrivacyControl)) throw new Error("WhatsApp reference was not saved");
          return prepared;
        }),
        new Promise(function (_, reject) { window.setTimeout(function () { reject(new Error("MBW attribution timed out")); }, 1800); })
      ]);
    }

    function reportAttributionFailure(error, label, location) {
      var config = window.MBW_SITE_CONFIG || {};
      if (typeof config.reportAttributionFailure === "function") {
        config.reportAttributionFailure(error, {
          label: label || "WhatsApp smart CTA",
          location: location || "floating_whatsapp"
        });
      }
    }

    function openAttributedWhatsApp(link, label, location, useNewWindow) {
      var pendingWindow = useNewWindow ? window.open("", "_blank") : null;
      if (pendingWindow) pendingWindow.opener = null;

      function openDestination(destination) {
        if (pendingWindow && !pendingWindow.closed) {
          pendingWindow.location.replace(destination);
          return;
        }
        window.location.href = destination;
      }

      prepareAttributedWhatsAppLink(link, label, location).then(function (prepared) {
        var destination = prepared && prepared.url ? prepared.url : link;
        if (window.__mbwConsentStatus === "accepted") {
          trackWhatsApp(label || "WhatsApp smart CTA", location || "floating_whatsapp", destination);
        }
        openDestination(destination);
      }).catch(function (error) {
        reportAttributionFailure(error, label, location);
        openDestination(link);
      });
    }

    function openPanel() {
      root.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
    }

    function closePanel() {
      root.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    }

    function trackWhatsApp(label, location, link) {
      if (window.mbwAnalyticsTrack) {
        window.mbwAnalyticsTrack("whatsapp_click", {
          label: label,
          event_label: label,
          cta_label: label,
          cta_location: location,
          link_url: link,
          link_type: "whatsapp"
        });
      }
    }

    function getPrimaryTemplate() {
      var data = getInlineWaQuestions();
      var p = normalizePath(window.location.pathname || "/");
      var row = (data && data.pages) ? data.pages[p] : null;
      if (!row && data) row = isSpanishPath(p) ? data.default_es : data.default_en;
      return (row && row.t1) ? row.t1 : ("Hi! I am interested in:\n" + (getPageLabel() || "a birding tour") + "\n\nPage: {url}");
    }

    function goWhatsApp(template, label, location) {
      var link = buildLink(template);
      if (!link) return;
      openAttributedWhatsApp(link, label, location, false);
    }

    function onBtnClick(e) {
      e.preventDefault();

      if (isMobileLike()) {
        goWhatsApp(getPrimaryTemplate(), "WhatsApp smart CTA", "floating_whatsapp_mobile");
        return;
      }

      if (root.classList.contains("is-open")) closePanel();
      else openPanel();
    }

    setImgForViewport(root);
    window.addEventListener("resize", function () { setImgForViewport(root); }, { passive: true });

    btn.addEventListener("click", onBtnClick, { passive: false });

    btn.addEventListener("touchstart", function (e) {
      if (!isMobileLike()) return;
      e.preventDefault();
      e.stopPropagation();
      onBtnClick(e);
    }, { passive: false });

    if (closeBtn) closeBtn.addEventListener("click", function (e) { e.preventDefault(); closePanel(); }, { passive: false });
    if (backdrop) backdrop.addEventListener("click", function () { closePanel(); }, { passive: true });

    actions.forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();

        if (isMobileLike()) {
          goWhatsApp(getPrimaryTemplate(), "WhatsApp smart CTA", "floating_whatsapp_mobile");
          return;
        }

        var template = a.getAttribute("data-wa-template") || "";
        var link = buildLink(template);
        if (!link) return;

        var actionLabel = cleanText(a.textContent) || "WhatsApp smart CTA option";
        closePanel();
        openAttributedWhatsApp(link, actionLabel, "floating_whatsapp_panel", true);
      }, { passive: false });
    });
  }

  function refreshCentralizedWhatsAppLinks() {
    if (
      window.MBW_SITE_CONFIG &&
      typeof window.MBW_SITE_CONFIG.updateWhatsAppLinks === "function"
    ) {
      window.MBW_SITE_CONFIG.updateWhatsAppLinks(document);
    }
  }

  function boot() {
    qsa(".mbwWaBirdFab").forEach(init);
    refreshCentralizedWhatsAppLinks();
  }

  function bootSoon() {
    boot();
    window.setTimeout(boot, 400);
    window.setTimeout(boot, 1200);
    window.setTimeout(boot, 2500);
  }

  bootSoon();

  if (!window.__mbwWaBirdObserver && "MutationObserver" in window) {
    window.__mbwWaBirdObserver = new MutationObserver(function () {
      boot();
    });
    window.__mbwWaBirdObserver.observe(document.documentElement || document.body, { childList: true, subtree: true });
  }
})();

/* WhatsApp Legacy Cleanup (FINAL)
   This removes older widgets from previous attempts and prevents duplicate UI on mobile.
*/

(function () {
  function removeAll(sel) {
    document.querySelectorAll(sel).forEach(function (n) { n.remove(); });
  }

  function cleanup() {
    removeAll(".mbwWaFab");

    var birds = Array.prototype.slice.call(document.querySelectorAll(".mbwWaBirdFab"));
    if (birds.length > 1) {
      birds.slice(0, birds.length - 1).forEach(function (n) { n.remove(); });
    }

    removeAll(".mbwWaFabPanel");
    removeAll(".mbwWaFabBackdrop");
    removeAll(".mbwWaFabActions");
  }

  cleanup();
  window.setTimeout(cleanup, 500);
  window.setTimeout(cleanup, 1500);

  if (!window.__mbwWaCleanupObserver && "MutationObserver" in window) {
    window.__mbwWaCleanupObserver = new MutationObserver(function () { cleanup(); });
    window.__mbwWaCleanupObserver.observe(document.documentElement || document.body, { childList: true, subtree: true });
  }
})();
