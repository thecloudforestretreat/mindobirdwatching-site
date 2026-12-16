import { lodgingIds, recommendationFields } from './recommendation-event-data.mjs';

const contextKey = 'mbw_recommendation_context_v1';
const contextLifetime = 30 * 60 * 1000;
const publicHost = /^(?:www\.)?mindobirdwatching\.com$/i.test(window.location.hostname);
const path = window.location.pathname;
const recommendationPath = path.match(/^\/(?:recommendations|es\/recomendaciones)(?:\/([^/]+))?\/?$/);
const slug = recommendationPath?.[1];
const profileSlug = slug === 'mindoglambird' ? 'mindo-glambird' : slug?.replaceAll('_', '-');
const lodgingId = lodgingIds.includes(profileSlug) ? profileSlug : undefined;
const surface = lodgingId ? 'lodging_profile' : recommendationPath && !profileSlug ? 'recommendations_hub' : null;
const booking = /^\/(?:book-tour|es\/reservar-tour)\/?$/.test(path);

function consented() {
  return publicHost && window.__mbwConsentStatus === 'accepted'
    && window.navigator.globalPrivacyControl !== true
    && window.mbwAnalyticsAllowed?.() === true;
}

function saveContext() {
  if (!surface || !consented()) return;
  try {
    window.sessionStorage.setItem(contextKey, JSON.stringify({
      assist: lodgingId ? 'profile' : 'hub', lodgingId, at: Date.now(),
    }));
  } catch { /* Storage is optional. */ }
}

function inquiryContext() {
  try {
    const last = JSON.parse(window.sessionStorage.getItem(contextKey) || 'null');
    if (last && Number.isFinite(last.at) && last.at <= Date.now()
        && Date.now() - last.at <= contextLifetime
        && (last.assist === 'hub' || (last.assist === 'profile' && lodgingIds.includes(last.lodgingId)))) {
      return last;
    }
  } catch { /* An unavailable recommendation context leaves the enquiry unattributed to the guide. */ }
  return { assist: 'none' };
}

function record(name, data) {
  if (!consented()) return;
  const fields = recommendationFields(name, data);
  if (!fields) return;
  window.mbwAnalyticsTrack?.(name, fields);
  if (window.MBWAttribution?.trackRecommendation) {
    window.MBWAttribution.trackRecommendation(name, fields);
  } else {
    window.MBWAttributionReady?.then(() => {
      if (consented()) window.MBWAttribution?.trackRecommendation?.(name, fields);
    }, () => {});
  }
}

export function trackMapUse(action, id = lodgingId) {
  if (!surface) return;
  saveContext();
  record('recommendation_map_use', {
    surface, lodging_id: lodgingIds.includes(id) ? id : lodgingId,
    map_action: action, placement: 'recommendation_map',
  });
}

let profileRecorded = false;
function recordRecommendationView() {
  if (!surface || document.visibilityState === 'hidden' || !consented()) return;
  saveContext();
  if (lodgingId && !profileRecorded) {
    profileRecorded = true;
    record('lodging_profile_view', { surface, lodging_id: lodgingId });
  }
}

if (surface) {
  document.addEventListener('mbw:consent-update', recordRecommendationView);
  document.addEventListener('visibilitychange', recordRecommendationView);
  recordRecommendationView();
  if (document.readyState !== 'complete') {
    document.addEventListener('DOMContentLoaded', recordRecommendationView, { once: true });
  }

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-lodging-link]');
    if (!link || !lodgingId) return;
    let destination;
    try { destination = new URL(link.href, window.location.href); }
    catch { return; }
    if (destination.protocol !== 'https:' || destination.origin === window.location.origin) return;
    const kind = link.dataset.lodgingLink;
    if (kind !== 'booking' && kind !== 'website') return;
    saveContext();
    const host = destination.hostname;
    const provider = /(^|\.)airbnb\.com(\.ec)?$/.test(host) ? 'airbnb'
      : /(^|\.)cloudbeds\.com$/.test(host) ? 'cloudbeds' : 'direct';
    record(kind === 'booking' ? 'partner_booking_click' : 'partner_website_click', {
      surface, lodging_id: lodgingId, booking_provider: provider, lodging_option: link.dataset.lodgingOption,
      placement: link.closest('[data-recommendation-map]') ? 'recommendation_map'
        : link.closest('.hero') ? 'lodging_hero' : 'lodging_content',
    });
  }, true);
}

if (booking) {
  document.addEventListener('mbw:tour-inquiry-completed', () => {
    const context = inquiryContext();
    record('tour_inquiry_completed', {
      surface: 'tour_request', recommendation_assist: context.assist, lodging_id: context.lodgingId,
    });
  });
}
