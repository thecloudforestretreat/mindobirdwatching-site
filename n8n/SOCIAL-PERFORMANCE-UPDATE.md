# Social performance update — 11 December 2026

Production workflow updates use the supported n8n import/publish commands with current live static data preserved. Never import stale static data from a saved export.

Apply `node n8n/apply_social_performance_update.mjs current-export.json patched-export.json` as the final step when updating these production workflows. This preserves unrelated nodes, credentials references, connections and settings. Existing historical builders predate parts of the live analytics workflow; do not import their output over production without reconciling the current export and applying these patches.

Analytics collect hourly at :35 Eastern, away from reel :00 and carousel :10 publishers. Facebook discovery follows up to ten pages and combines their records. Exact IDs/permalinks and existing conservative caption/date matching remain unchanged. Persist valid 24-hour and seven-day observations and their engagement details. Historical windows with no observation remain missing; no late lifetime measurement is substituted.

New reel default: 14:00 Eastern, or noon when a carousel is already scheduled. New standard carousel defaults: weekdays 15:10, weekends 11:10; 16:10 when a reel is already scheduled. Carousels retain their hourly :10 publisher. User-edited times and existing approved schedules are preserved. Guest-review editorial slots remain Tuesday/Thursday as configured.

Facebook timing test enrolls new human approvals dated 14 December onward at 14:00 with Instagram/Facebook/YouTube selected, and post_id above 81. The gateway alternates 14:00/17:00 within weekdays, records assignment and subject in durable workflow static data and supervision notes, and never changes existing approved records. Duration is not currently available in queue metadata; duration matching and subject balance require review before drawing conclusions. Enrollment does not itself approve or publish any content.

The 17:00 arm keeps Facebook in TIMING_TEST_PENDING_17 while the other destinations publish. Subsequent hourly checks skip it until due. Facebook then acquires the usual durable claim; existing IDs and ambiguous claims retain duplicate prevention. Studio distinguishes intentional deferral from a missing receipt. Evaluate seven-day Facebook results after at least ten valid observations per arm; do not infer an engagement boost merely from staggering.

Known residual Facebook gaps: after live pagination repair, 101/112 records matched and 100 had view data. Eleven unresolved identities and one visibility gap remain explicit in data_health. Instagram 109/112, YouTube 78/78. Historical absent observations cannot be recreated honestly.
