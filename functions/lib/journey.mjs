export const PAGE_CATEGORIES = ['home', 'tour', 'activity', 'booking', 'contact', 'guide', 'shop', 'other'];
const PLACEMENTS = ['header', 'hero', 'content', 'footer', 'floating', 'form'];
const ACTIONS = ['booking_click', 'contact_click'];
export const QA_ID = /^qa_[vs]_[a-f0-9]{32}$/;

export function journeyEvent(db, event, visitorId, sessionId, now) {
  const { page_id: pageId, category, language, name, detail } = event || {};
  if (!/^p_[a-f0-9]{32}$/.test(pageId) || !PAGE_CATEGORIES.includes(category) || !['en', 'es'].includes(language)) return null;
  if (name === 'scroll_depth' ? ![25, 50, 75, 90].includes(detail) : ACTIONS.includes(name) ? !PLACEMENTS.includes(detail) : name !== 'page_view') return null;
  const actionId = ACTIONS.includes(name) && /^a_[a-f0-9]{32}$/.test(event.action_id) ? event.action_id : '';
  if (ACTIONS.includes(name) && !actionId) return null;
  const id = `j_${pageId}_${name}_${actionId || detail || 'view'}`;
  const time = Date.parse(event.occurred_at);
  const occurredAt = Number.isFinite(time) && Math.abs(time - Date.parse(now)) < 86400000 ? new Date(time).toISOString() : now;
  return db.prepare(`
    INSERT OR IGNORE INTO attribution_events
      (event_id, visitor_id, session_id, event_name, event_source, event_data, occurred_at)
    SELECT ?, visitor_id, session_id, ?, 'website_journey', ?, ?
    FROM sessions WHERE session_id = ? AND visitor_id = ?
      AND EXISTS (SELECT 1 FROM visitors WHERE visitors.visitor_id = sessions.visitor_id AND consent_status = 'accepted')
  `).bind(id, name, JSON.stringify({ page_id: pageId, category, language, detail: name === 'page_view' ? null : detail }), occurredAt, sessionId, visitorId);
}
