(() => {
  const panel = document.getElementById("contact-security");
  if (!panel) return;
  const refresh = document.getElementById("contactSecurityRefresh");
  const status = document.getElementById("contactSecurityStatus");
  const report = document.getElementById("contactSecurityReport");
  const days = document.getElementById("contactSecurityDays");
  const reasons = document.getElementById("contactSecurityReasons");
  const number = new Intl.NumberFormat("en-US");
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  const dailyColumns = ["spamBlocked", "turnstileStopped", "delivered"];
  let loading = false;

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function shortDate(day) {
    return date.format(new Date(`${day}T00:00:00Z`));
  }

  function breakdownGroup(title, items) {
    const section = element("section", "");
    const list = element("dl", "");
    for (const [label, value] of items) {
      if (!value) continue;
      const row = element("div", "");
      row.append(element("dt", label), element("dd", number.format(value)));
      list.append(row);
    }
    section.append(element("h3", title));
    section.append(list.childElementCount ? list : element("p", "No recorded outcomes"));
    return section;
  }

  function render(data) {
    const { daily, totals, breakdown, complete, startedOn, updatedAt } = data;
    const firstDay = daily.at(-1).date;
    const lastDay = daily[0].date;
    for (const node of report.querySelectorAll("[data-contact-count]")) {
      node.textContent = number.format(totals[node.dataset.contactCount]);
    }
    days.replaceChildren(...daily.map((item, index) => {
      const row = element("tr", "");
      const day = element("th", index === 0 ? `${shortDate(item.date)} (today)` : shortDate(item.date));
      day.scope = "row";
      row.append(day, ...dailyColumns.map(key => element("td", item.date < startedOn ? "—" : number.format(item[key]))));
      return row;
    }));
    const spam = breakdown.spam_filter;
    const turnstile = breakdown.turnstile;
    const delivery = breakdown.delivery;
    reasons.replaceChildren(
      breakdownGroup("Spam filter", [
        ["Passed", spam.clear], ["Gambling promotion", spam.gambling_promotion], ["Bot trap", spam.honeypot],
        ["Skipped", spam.not_run], ["Unknown", spam.unknown]
      ]),
      breakdownGroup("Turnstile", [
        ["Passed", turnstile.passed], ["Missing token", turnstile.missing_token],
        ["Expired or reused", turnstile.expired_or_reused], ["Rejected token", turnstile.rejected],
        ["Wrong action or site", turnstile.action_mismatch + turnstile.hostname_mismatch],
        ["Service error", turnstile.service_error], ["Skipped", turnstile.not_run], ["Unknown", turnstile.unknown]
      ]),
      breakdownGroup("Delivery", [
        ["Acknowledged", delivery.acknowledged], ["Skipped", delivery.not_attempted],
        ["Request rejected", delivery.unsupported_request],
        ["Intake errors", delivery.upstream_unreachable + delivery.upstream_http_error + delivery.upstream_invalid_response + delivery.upstream_rejected],
        ["Other errors", delivery.configuration_error + delivery.processing_error], ["Unknown", delivery.unknown]
      ])
    );
    const notes = [`${shortDate(firstDay)}–${shortDate(lastDay)} ET · Updated ${clock.format(new Date(updatedAt))} ET`, "Verified QA excluded"];
    if (firstDay < startedOn) notes.push(`Logging started ${shortDate(startedOn)}.`);
    if (!complete) notes.push("Some records could not be read. Counts may be incomplete.");
    else if (!totals.recorded) notes.push("No requests recorded in this period.");
    status.textContent = notes.join(" · ");
    report.hidden = false;
  }

  async function load() {
    if (loading) return;
    loading = true;
    refresh.disabled = true;
    status.textContent = "Loading contact security counts…";
    try {
      const response = await fetch("/api/admin/contact-security", { cache: "no-store", signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("Counts unavailable");
      render(await response.json());
    } catch {
      status.textContent = report.hidden ? "Contact security counts are unavailable. Try Refresh." : "Refresh failed. Showing the last loaded counts.";
    } finally {
      loading = false;
      refresh.disabled = false;
    }
  }

  panel.addEventListener("toggle", () => { if (panel.open && report.hidden) load(); });
  refresh.addEventListener("click", load);
  if (window.location.hash === "#contact-security") panel.open = true;
  if (panel.open) load();
})();
