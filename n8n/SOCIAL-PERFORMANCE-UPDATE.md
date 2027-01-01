# Social performance update — 11 December 2026

Production workflow updates use the supported n8n import/publish commands with current live static data preserved. Never import stale static data from a saved export.

Apply `node n8n/apply_social_performance_update.mjs current-export.json patched-export.json` as the final step when updating these production workflows. This preserves unrelated nodes, credentials references, connections and settings. Existing historical builders predate parts of the live analytics workflow; do not import their output over production without reconciling the current export and applying these patches.

Analytics collect hourly at :35 Eastern, away from reel :00 and carousel :10 publishers. Facebook discovery follows up to ten pages and combines their records. Exact IDs/permalinks and existing conservative caption/date matching remain unchanged. Persist valid 24-hour and seven-day observations and their engagement details. Historical windows with no observation remain missing; no late lifetime measurement is substituted.

New reel default: 14:00 Eastern, or noon when a carousel is already scheduled. New standard carousel defaults: weekdays 15:10, weekends 11:10; 16:10 when a reel is already scheduled. Carousels retain their hourly :10 publisher. User-edited times and existing approved schedules are preserved. Guest-review editorial slots remain Tuesday/Thursday as configured.

Facebook timing test enrolls new human approvals dated 14 December onward at 14:00 with Instagram/Facebook/YouTube selected, and post_id above 81. The gateway alternates 14:00/17:00 within weekdays, records assignment and subject in durable workflow static data and supervision notes, and never changes existing approved records. Duration is not currently available in queue metadata; duration matching and subject balance require review before drawing conclusions. Enrollment does not itself approve or publish any content.

The 17:00 arm keeps Facebook in TIMING_TEST_PENDING_17 while the other destinations publish. Subsequent hourly checks skip it until due. Facebook then acquires the usual durable claim; existing IDs and ambiguous claims retain duplicate prevention. Studio distinguishes intentional deferral from a missing receipt. Evaluate seven-day Facebook results after at least ten valid observations per arm; do not infer an engagement boost merely from staggering.

Known residual Facebook gaps: after live pagination repair, 101/112 records matched and 100 had view data. Eleven unresolved identities and one visibility gap remain explicit in data_health. Instagram 109/112, YouTube 78/78. Historical absent observations cannot be recreated honestly.

For January 2027 Instagram reels, the hourly analytics collector records the first available Meta reach observation at each existing post-age window. It uses the actual Instagram publication time and Eastern calendar date. Each saved observation carries the canonical Instagram media ID and capture time. Zero reach is valid when explicitly reported. Missing reach stays blank, and an older unlabeled or differently matched observation cannot fill either window.

### Initial queue read quota recovery — December 15, 2026

Executions 557666 and 558191 failed on the initial AI Reels read with Google Sheets HTTP 429, before any publishing claims or social calls. They require no reposting. The normal next scheduler pass reads the current queue rather than replaying those executions.

Apply `node n8n/sheets-read-backoff.mjs current-export.json protected-export.json` to a fresh export of the reel and carousel publishers. The patch preserves the successful path and retries only the initial Google Sheets read on a quota error, using persistent waits of 65, 130 and 260 seconds. Other errors fail immediately; the fourth quota failure exhausts the budget. Fast native retries are disabled on those two reads. Social requests, publication claims, stored receipts and existing write-recovery handlers are unchanged. Reloads later in publishing are deliberately outside this patch.

The Reels gateway timing enrollment also distinguishes automatic validated copy from an existing human approval. A newly human-reviewed, eligible 2 PM reel can enter the existing test even if local generation approved its draft first. Existing human approvals, noon schedules, published receipts and ambiguous claims remain excluded. Apply the current `social-performance-patches.json` with its supported applicator to the fresh gateway export. Preserve current workflow static data when importing; publish and reload only while idle. Main-server rollback snapshots and failure reconciliation are stored under `09-Admin/Publishing-Read-Quota-20261215`.

Unpublished test reels moved in the calendar retain their assigned arm, with weekday counts and the audit marker updated atomically by the gateway. Moving away from an eligible 2 PM schedule removes the pending experiment assignment; publication receipts or unresolved claims block this bookkeeping change.

Owner-corrected weekly feed plan (December 15): Sunday reel, Monday carousel, Tuesday guest review, Wednesday reel, Thursday guest review, Friday carousel, Saturday reel. Tuesday and Thursday are both required feed-review days. This is three reels, two carousels and two guest reviews per week (seven feed posts). Empty calendar days are not automatically reel openings. Mindo Night Walk (reel 85) is assigned to Wednesday, December 23, 2026 at 2 PM Eastern, per the owner's explicit instruction. This note records the scheduling policy; it does not enable Story automation or move other commitments.

### Monthly coverage cards — December 15, 2026

Media Studio now has separate monthly cards for reels, standard carousels and guest reviews. Targets are calculated from the selected month's actual Sunday/Wednesday/Saturday, Monday/Friday and Tuesday/Thursday dates. A required date is covered once by a verified published post or an approved, ready scheduled post of the correct type. Duplicate dates and off-plan merchandise posts appear as extras; pending approval never inflates coverage. Earlier scheduled dates without publication evidence remain uncovered, and earlier gaps are separated from upcoming work in the expanded card.

Green means every required slot is covered. Amber means the next seven planning days are covered with later gaps; red means an earlier, overdue or next-week slot is uncovered. Future months use their opening seven days for planning urgency. Both queues must refresh successfully before coverage is confirmed; incomplete refreshes show a neutral state. Monthly totals ignore display filters, stay synchronized with month/week navigation and the planning-month selector, and link to the relevant date and editor without changing queue records or publication schedules.

### Monthly inventory and remaining coverage correction
Monthly cards count every loaded post in the selected month, including off-weekday posts and duplicates, with all published and approved-ready scheduled totals. Monthly targets remain separate reference values. Remaining gaps and card colors use only dates today or later (next seven days red, later gaps amber, no remaining gaps green). Earlier unmatched dates remain history only; extra posts do not fill a different future date. Guest reviews stay separate from ordinary carousels.
