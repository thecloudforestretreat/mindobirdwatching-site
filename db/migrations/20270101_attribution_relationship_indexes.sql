-- Apply only to MBW_ATTRIBUTION_DB. Verify the session and visitor cleanup plans
-- before running synthetic storage checks. No visitor or event rows are modified.
-- The partial website_journey index cannot satisfy unfiltered foreign-key lookups.
CREATE INDEX IF NOT EXISTS idx_mbw_events_by_session_visitor
    ON attribution_events(session_id, visitor_id);
CREATE INDEX IF NOT EXISTS idx_mbw_events_by_visitor
    ON attribution_events(visitor_id);
CREATE INDEX IF NOT EXISTS idx_mbw_contacts_by_session
    ON crm_contacts(session_id);
CREATE INDEX IF NOT EXISTS idx_mbw_contacts_by_visitor
    ON crm_contacts(visitor_id);
CREATE INDEX IF NOT EXISTS idx_mbw_intents_by_visitor
    ON contact_intents(visitor_id);
