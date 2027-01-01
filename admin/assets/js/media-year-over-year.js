(function () {
  "use strict";

  const endpoint = "/api/admin/media-year-over-year";
  const series = [
    { key: "prior", label: "2026", color: "#6950a0", dashed: true },
    { key: "latest", label: "2027", color: "#126c61", dashed: false }
  ];
  const coverage = {
    instagram: "January 2026 reach at these post ages is unavailable.",
    facebook: "2026 is a partial sample of verified Facebook reel view curves.",
    youtube: "2026 uses YouTube publish dates. Three Shorts had conflicting totals and were excluded from the medians."
  };
  const percent = new Intl.NumberFormat("en-US", { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1 });

  function mount(section, { platformIdentity, fetchInsights, todayKey, demo }) {
    const age = section.querySelector("#yoyPostAge");
    const interval = section.querySelector("#yoyInterval");
    const host = section.querySelector("#yoyCharts");
    const importBox = section.querySelector("#yoyImport");
    const input = importBox.querySelector("input");
    const notice = section.querySelector("#yoyNotice");
    let baseline = [], archive = [], report, longReport, longRequest, baselineRequest;
    let platform = "all";

    const platformNames = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube" };

    function plot() {
      const asOf = todayKey();
      const latest = [...(report?.post_results || []), ...(longReport?.post_results || []), ...archive];
      const rows = window.MBWMediaAnalytics.januaryComparison(baseline, latest, age.value, interval.value, asOf)
        .filter(row => platform === "all" || row.key === platform);
      host.dataset.layout = rows.length === 1 ? "single" : "multi";
      host.innerHTML = rows.length ? rows.map(row => {
        const name = platformNames[row.key];
        const historical = baseline.filter(post => post.platform === row.key);
        const available = row.points.some(point => series.some(line => point[line.key].measured));
        const description = historical.length || row.key === "instagram" ? coverage[row.key] : "January 2026 baseline has not been imported.";
        return `<article class="postTrendCard" data-trend-platform="${row.key}">
          <header>${platformIdentity(row.key, name)}<span>${row.metric}</span></header>
          ${available ? `<div class="postTrendPlot" role="group" tabindex="0" aria-label="${name} year-over-year trend. Use left and right arrow keys to browse January dates."><canvas aria-hidden="true"></canvas></div>
          <div class="postTrendReadout" aria-live="polite"><p class="postTrendDate"></p>
            <dl>${series.map(line => `<div data-window="${line.key}"><dt>${line.label}</dt><dd><strong></strong><small></small></dd></div>`).join("")}</dl>
            <p class="yoyChange"></p>
          </div>` : `<p class="postTrendEmpty">${asOf < "2027-01-01" ? "2027 measurements have not started." : "No comparable measurements at this post age."}</p>`}
          <p class="yoyCoverage">${description}</p>
        </article>`;
      }).join("") : '<p class="postTrendEmpty">Year-over-year post-age data is available for Instagram, Facebook and YouTube.</p>';

      window.MBWMediaTrend.mount(host, rows, null, {
        series, preferredSeries: "latest",
        describe(point, key) {
          const metric = point[key];
          if (metric.eligible) return `${metric.measured}/${metric.eligible} measured`;
          return key === "latest" && !point.complete ? "Collecting" : "No measurement";
        },
        onSelection(output, point) {
          const label = output.querySelector(".yoyChange");
          if (point.delta !== null) label.textContent = `${percent.format(point.delta)} vs. 2026 measured posts`;
          else if (!point.complete) label.textContent = "2027 date range still incomplete";
          else if (point.prior.median === 0 && point.latest.median !== null) label.textContent = "Percent change unavailable from a zero baseline";
          else label.textContent = "No year-over-year change available";
        }
      });
    }

    function showBaseline(data) {
      baseline = data.posts || [];
      archive = data.current_posts || archive;
      importBox.hidden = Boolean(data.imported_at);
      notice.textContent = "";
      plot();
    }

    function loadBaseline() {
      if (demo || baselineRequest) return;
      baselineRequest = fetch(endpoint, { cache: "no-store" })
        .then(async response => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.message || "January 2026 baseline could not be loaded.");
          showBaseline(data);
        })
        .catch(() => {
          baselineRequest = null;
          notice.textContent = "January 2026 baseline could not be loaded.";
        });
    }

    async function importBaseline() {
      const file = input.files?.[0];
      if (!file) return;
      input.disabled = true;
      notice.textContent = "Importing January 2026 measurements…";
      try {
        const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: file });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "The January baseline could not be imported.");
        showBaseline(data);
        notice.textContent = `${baseline.length} January records imported.`;
      } catch (error) {
        notice.textContent = error.message || "The January baseline could not be imported.";
      } finally {
        input.disabled = false;
        input.value = "";
      }
    }

    age.addEventListener("change", plot);
    interval.addEventListener("change", plot);
    input.addEventListener("change", importBaseline);

    return {
      update(data, selection) {
        report = data;
        platform = selection;
        if (data.configured && data.period === "90d") longReport = data;
        plot();
        loadBaseline();

        // Preserve the January cohort when the surrounding Studio view uses a
        // shorter reporting filter, without changing that filter or fetching in December.
        const asOf = todayKey();
        const daysInReport = Number.parseInt(data.period, 10);
        const canCoverJanuary = daysInReport && Date.parse(asOf) - Date.UTC(2027, 0, 1) < daysInReport * 86400000;
        if (demo || asOf < "2027-01-01" || canCoverJanuary || longRequest || longReport) return;
        longRequest = fetchInsights("90d").then(result => {
          if (result.configured) {
            longReport = result;
            plot();
          }
        }).catch(() => {}).finally(() => { longRequest = null; });
      }
    };
  }

  window.MBWMediaYearOverYear = { mount };
})();
