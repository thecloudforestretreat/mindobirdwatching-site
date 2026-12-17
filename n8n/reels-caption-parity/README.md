# Reel caption rule parity — 2026-11-06

These six code-node snapshots match the active local-first workflow `guq5d8gfb8kQVuvX` after the caption-length repair. They preserve the existing natural-voice, factual-authority, independent editor, targeted repair, review-mode, and publication safeguards.

The writer requested 20–80 words, the editor/repair accepted 20–85, while Studio, gateway and publisher required 35–100. All three prompts and validators now use 35–100 words excluding hashtags; prompts aim for 45–65. A rejected editorial draft still receives the existing targeted repair; unresolved failures remain drafts for human review. No model output is guaranteed to be factual or ready to publish solely because its length passes.

The UI now displays the specific saved YouTube title, shows a live caption word count, and refreshes validation feedback as edits change. Save edits does not schedule a reel.

Regression test: `node tests/reels-caption-parity.test.cjs`. It checks 16/34/35/100/101 words in all three validators, all prompt bounds, hashtag exclusion, and display-title preference. Existing upload, local delivery, timing, gateway and copy-quality checks also passed.

A standalone local writing call produced 45 words. This was a length smoke test only, with no queue or publishing calls. Original active-node sources and test evidence are in the master project's `outputs/reel-caption-repair-20261106`; n8n version history retains the previous workflow.

## Review recovery — 2026-12-17

The editor and its existing single targeted repair now have a bounded 4,096-token output budget. Incomplete, empty, or transport-failed review responses preserve the candidate copy, return one review failure, and remain unapproved Drafts, including in auto mode. An explicit output-limit stop also blocks approval even when the partial text happens to parse. Complete model responses still pass every existing factual, length, voice, and hashtag check; a model's PASS verdict cannot override those checks. No additional retry loop or publishing trigger was added.

`node tests/reels-review-recovery.test.cjs` covers eight failure cases plus valid-copy and invented-detail cases. Caption-boundary, gateway-approval, and local-delivery checks also pass. Two isolated local model calls returned complete JSON; both were correctly held for an unsupported dawn claim. These calls made no queue changes or publication attempts.

Reel 87 was repaired through the supported atomic approval gateway, which validated the exact saved copy. Read-back confirmed APPROVED / FINAL / Scheduled, score 100, no saved review errors, December 17 at 2 PM Eastern, Instagram and Facebook selected. Other reels were unchanged. Deployment used the supported n8n import/publish commands and a brief idle-service restart, preserving connections, static data and all 256 workflows (90 active). All four local n8n readiness checks returned 200. Rollback snapshots and deployment/read-back evidence are on the main server under `09-Admin/Reel-Copy-Review-Recovery-20261217`.

Model output can still fail editorial checks. Such failures remain visible for review and cannot silently approve or publish a reel.
