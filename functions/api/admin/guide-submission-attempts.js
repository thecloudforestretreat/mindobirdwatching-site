import {
  AUDIT_ERRORS, RECAP_ID, TOUR_DATE, auditDatabase, listGuideAttempts,
} from "../../lib/guide-submission-audit.mjs";

const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;",
}[c]));
const headers = {
  "cache-control":"private, no-store",
  "x-content-type-options":"nosniff",
  "x-robots-tag":"noindex",
  "content-type":"text/html; charset=utf-8",
};
const labels = {received:"Received · outcome unconfirmed", saved:"Saved", failed:"Failed"};
const ecuadorTime = new Intl.DateTimeFormat("en-GB", {
  timeZone:"America/Guayaquil", dateStyle:"medium", timeStyle:"long",
});

function render({tourDate, recapId, page, rows, hasNext, notice}) {
  const link = n => "?" + new URLSearchParams({date:tourDate, reference:recapId, page:String(n)});
  const results = rows.map(row => `<tr>
    <td><time datetime="${escape(row.received_at)}">${escape(ecuadorTime.format(new Date(row.received_at)))}</time><br><small>${escape(row.attempt_id)}</small></td>
    <td>${escape(row.tour_date ?? "—")}</td>
    <td><code>${escape(row.recap_id ?? "—")}</code></td>
    <td>${escape(labels[row.status] ?? row.status)}${row.http_status ? `<br><small>HTTP ${escape(row.http_status)}</small>` : ""}</td>
    <td>${escape(AUDIT_ERRORS[row.error_code] ?? row.error_code ?? "—")}${row.workflow_status ? `<br><small>n8n HTTP ${escape(row.workflow_status)}</small>` : ""}</td>
  </tr>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Guide submission log | MBW Admin</title>
<link rel="stylesheet" href="/assets/css/admin.css"><link rel="stylesheet" href="/assets/css/birding.css?v=6">
<style>
.audit-filters{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin-bottom:16px}
.audit-filters label{display:grid;gap:4px}.audit-filters input{padding:8px;max-width:100%}
.audit-table{overflow-x:auto}.audit-table table{width:100%;border-collapse:collapse}
.audit-table :is(th,td){padding:10px;text-align:left;vertical-align:top;border-bottom:1px solid #d6ddd4}
.audit-table small,.audit-table code{overflow-wrap:anywhere}.audit-paging{display:flex;gap:16px;margin:16px 0}
</style></head><body><main class="birdingShell">
<section class="birdingHero"><div class="birdingTop"><div><h1>Guide submission log</h1>
<p>Each attempt has its own row. Timestamps are shown in Ecuador time.</p></div>
<a class="birdingButton" href="/birding/">Back to Birding</a></div></section>
<section class="birdingPanel">
<form class="audit-filters" method="get">
<label>Tour date <input type="date" name="date" value="${escape(tourDate)}"></label>
<label>Recap reference <input name="reference" value="${escape(recapId)}" size="44" maxlength="42"></label>
<button class="birdingButton" type="submit">Filter attempts</button>
<a href="?">Clear filters</a></form>
${notice ? `<p role="status">${escape(notice)}</p>` : results ? `<div class="audit-table"><table>
<thead><tr><th scope="col">Attempted at</th><th scope="col">Tour date</th><th scope="col">Recap reference</th><th scope="col">Outcome</th><th scope="col">Error</th></tr></thead>
<tbody>${results}</tbody></table></div>` : "<p>No matching attempts.</p>"}
<nav class="audit-paging" aria-label="Pages">
${page>1 ? `<a href="${escape(link(page-1))}">Previous</a>` : ""}
${hasNext ? `<a href="${escape(link(page+1))}">Next</a>` : ""}</nav>
</section></main></body></html>`;
}

export async function onRequestGet({request, env}) {
  const url = new URL(request.url);
  // The root middleware checks the signed staff identity on this origin.
  if (url.origin !== "https://admin.mindobirdwatching.com") return new Response("Not found", {status:404});
  const tourDate = (url.searchParams.get("date") || "").trim().slice(0, 10);
  const recapId = (url.searchParams.get("reference") || "").trim().slice(0, 42);
  const rawPage = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 1000000) : 1;
  const filters = {tourDate, recapId, page};
  const reply = (status, result) => new Response(render({...filters, rows:[], hasNext:false, ...result}), {status, headers});
  if ((tourDate && !TOUR_DATE.test(tourDate)) || (recapId && !RECAP_ID.test(recapId))) return reply(400, {notice:"Enter a valid tour date or full recap reference."});
  try {
    return reply(200, await listGuideAttempts(auditDatabase(env), filters));
  } catch (error) {
    console.error("Guide submission audit read failed", {error:error?.name});
    return reply(503, {notice:"The submission log is temporarily unavailable."});
  }
}
