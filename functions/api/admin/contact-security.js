const ADMIN = "https://admin.mindobirdwatching.com";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const easternDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"
});
const statuses = {
  spam_filter: ["clear", "honeypot", "gambling_promotion", "not_run", "unknown"],
  turnstile: ["passed", "missing_token", "expired_or_reused", "rejected", "action_mismatch", "hostname_mismatch", "service_error", "not_run", "unknown"],
  delivery: ["acknowledged", "not_attempted", "configuration_error", "unsupported_request", "upstream_unreachable", "upstream_http_error", "upstream_invalid_response", "upstream_rejected", "processing_error", "unknown"]
};
const caseKey = /^contact\/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\/[0-9a-f-]{36}$/;
const startedOn = "2026-12-18";

function emptyCounts() {
  return { recorded: 0, spamBlocked: 0, turnstileStopped: 0, delivered: 0 };
}

function countDecision(counts, decision) {
  counts.recorded++;
  if (["honeypot", "gambling_promotion"].includes(decision.spam_filter)) counts.spamBlocked++;
  if (["missing_token", "expired_or_reused", "rejected", "action_mismatch", "hostname_mismatch", "service_error"].includes(decision.turnstile)) counts.turnstileStopped++;
  if (decision.delivery === "acknowledged") counts.delivered++;
}

export async function summarizeContactSecurity(namespace, now = new Date()) {
  const today = easternDay.format(now);
  const calendar = Date.parse(`${today}T00:00:00Z`);
  const daily = Array.from({ length: 7 }, (_, offset) => ({
    date: new Date(calendar - offset * 86400000).toISOString().slice(0, 10),
    ...emptyCounts()
  }));
  const days = new Map(daily.map(day => [day.date, day]));
  const totals = emptyCounts();
  const breakdown = Object.fromEntries(Object.entries(statuses).map(([stage, values]) => [
    stage, Object.fromEntries(values.map(value => [value, 0]))
  ]));

  // List the retained keys and use their small metadata instead of reading every value.
  const entries = new Map();
  let cursor;
  let complete = false;
  for (let page = 0; page < 8; page++) {
    const result = await namespace.list({ prefix: "contact/", cursor });
    for (const { name, metadata } of result.keys) {
      const timestamp = Date.parse(caseKey.exec(name)?.[1]);
      if (!Number.isFinite(timestamp) || timestamp > Number(now)) continue;
      const day = days.get(easternDay.format(timestamp));
      if (day) entries.set(name, { day, decision: metadata });
    }
    complete = result.list_complete;
    if (complete) break;
    cursor = result.cursor;
    if (!cursor) break;
  }

  // Records created before the admin view lack metadata. These expire after seven days.
  const legacy = [...entries].filter(([, entry]) => !entry.decision).map(([name]) => name);
  let previousValues;
  if (legacy.length) {
    try { previousValues = await namespace.get(legacy.slice(0, 100), "json"); }
    catch { complete = false; }
  }
  for (const [name, { day, decision }] of entries) {
    const record = decision || previousValues?.get(name);
    // QA labels are written to the private audit store after verifying the request ID.
    if (record?.traffic === "qa") continue;
    const outcome = {};
    for (const [stage, counts] of Object.entries(breakdown)) {
      const value = record?.[stage];
      const selected = typeof value === "string" && Object.hasOwn(counts, value) ? value : "unknown";
      if (selected === "unknown") complete = false;
      counts[selected]++;
      outcome[stage] = selected;
    }
    countDecision(totals, outcome);
    countDecision(day, outcome);
  }

  return { daily, totals, breakdown, complete, startedOn, updatedAt: now.toISOString() };
}

export async function onRequestGet({ request, env }) {
  // Shared middleware verifies the staff session on this host before the binding is read.
  if (new URL(request.url).origin !== ADMIN) return new Response(null, { status: 404, headers });
  try {
    return Response.json(await summarizeContactSecurity(env.MBW_CONTACT_SECURITY_AUDIT), { headers });
  } catch {
    return Response.json({ error: "Contact security counts unavailable" }, { status: 503, headers });
  }
}
