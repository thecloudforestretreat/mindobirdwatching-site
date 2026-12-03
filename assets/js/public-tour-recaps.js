(() => {
  const section = document.getElementById("tour-recaps");
  if (!section) return;
  const spanish = document.documentElement.lang.startsWith("es");
  const copy = spanish ? {
    half: "Medio día", full: "Día completo", check: "Ver lista completa",
    latest: { "half-day": "Última salida de medio día", "full-day": "Última salida de día completo" },
    species: "especies registradas", empty: "No hay listas que coincidan con estos filtros.",
    browse: "Ver todas las especies registradas", reports: "listas", more: "Ver más listas",
    tours: { "half-day": ["Ver tours de medio día", "/es/tours/medio-dia/"], "full-day": ["Ver tours de día completo", "/es/tours/dia-entero/"] },
    areas: { "san-lorenzo": "Ruta San Lorenzo", "rio-nambillo": "Río Nambillo y senderos del bosque" }
  } : {
    half: "Half day", full: "Full day", check: "View full checklist",
    latest: { "half-day": "Latest half-day tour", "full-day": "Latest full-day tour" },
    species: "species recorded", empty: "No checklists match these filters.",
    browse: "Browse all recorded species", reports: "checklists", more: "Show more checklists",
    tours: { "half-day": ["Explore half-day tours", "/tours/half-day/"], "full-day": ["Explore full-day tours", "/tours/full-day/"] },
    areas: { "san-lorenzo": "San Lorenzo Route", "rio-nambillo": "Río Nambillo and forest trails" }
  };
  const target = section.querySelector("[data-recap-list]");
  const featured = section.querySelector("[data-recap-featured]");
  const filters = [...section.querySelectorAll("[data-recap-filter]")];
  const search = section.querySelector("[data-recap-search]");
  const speciesIndex = section.querySelector("[data-recap-species]");
  const status = section.querySelector("[data-recap-status]");
  const more = section.querySelector("[data-recap-more]");
  const element = (tag, content, className) => {
    const node = document.createElement(tag);
    if (content != null) node.textContent = content;
    if (className) node.className = className;
    return node;
  };
  const birdName = bird => spanish ? bird.es : bird.en;
  const normalize = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function track(event, metadata = {}) {
    window.mbwAnalyticsTrack?.(event, metadata);
  }
  const reportMetadata = report => ({
    recap_id: report.date + "-" + report.duration + "-" + report.area, tour_duration: report.duration
  });
  document.querySelectorAll("[data-recap-action]").forEach(link => {
    link.addEventListener("click", () => track("recent_sightings_booking_click", { destination: link.dataset.recapAction }));
  });

  function renderCard(report, birds, isFeatured = false) {
    const article = element("article", null, "tourRecapCard");
    const duration = report.duration === "half-day" ? copy.half : copy.full;
    const heading = element("h3", isFeatured ? copy.latest[report.duration] : duration);
    const area = element("p", copy.areas[report.area], "tourRecapArea");
    const count = element("p", report.birds.length + " " + copy.species, "tourRecapCount");
    const highlights = element("p", report.highlights.map(code => birdName(birds[code])).join(" · "));
    const details = element("details");
    details.addEventListener("toggle", () => {
      if (details.open) track("recent_sightings_checklist_open", reportMetadata(report));
    });
    const list = element("ol", null, "tourRecapBirds");
    for (const code of report.birds) {
      const bird = birds[code];
      const li = element("li");
      li.append(element("strong", birdName(bird)), element("span", spanish ? bird.en : bird.es),
        element("i", bird.sci));
      list.append(li);
    }
    details.append(element("summary", copy.check), list);
    const [tourLabel, tourUrl] = copy.tours[report.duration];
    const tourLink = element("a", tourLabel, "tourRecapTourLink");
    tourLink.href = tourUrl;
    tourLink.addEventListener("click", () => track("recent_sightings_tour_click", reportMetadata(report)));
    article.append(heading, area, count, highlights, details, tourLink);
    return article;
  }

  fetch("/data/public-tour-recaps.json")
    .then(response => {
      if (!response.ok) throw new Error("Checklists unavailable");
      return response.json();
    })
    .then(({ reports, birds }) => {
      const sorted = reports.filter(report =>
        /^\d{4}-\d{2}-\d{2}$/.test(report.date) &&
        ["half-day", "full-day"].includes(report.duration) &&
        Object.hasOwn(copy.areas, report.area) &&
        report.birds.length > 0 &&
        [...report.birds, ...report.highlights].every(code => Object.hasOwn(birds, code))
      ).sort((a, b) => b.date.localeCompare(a.date));
      if (!sorted.length) return;
      const latest = ["full-day", "half-day"].map(duration =>
        sorted.find(report => report.duration === duration)).filter(Boolean);
      featured.replaceChildren(...latest.map(report => renderCard(report, birds, true)));
      const requested = new URLSearchParams(location.search).get("duration");
      let duration = filters.some(button => button.dataset.recapFilter === requested) ? requested : "all";
      let limit = duration === "all" ? 0 : 4;
      const index = new Map(Object.entries(birds).map(([code, bird]) =>
        [code, normalize([bird.en, bird.es, bird.sci].join(" "))]));
      function render() {
        const terms = normalize(search.value).split(" ").filter(Boolean);
        const matchingSpecies = code => terms.every(term => index.get(code).includes(term));
        const matches = sorted.filter(report => (duration === "all" || report.duration === duration) &&
          (!terms.length || report.birds.some(matchingSpecies)));
        const recorded = [...new Set(matches.flatMap(report => report.birds))]
          .filter(matchingSpecies)
          .sort((a, b) => birdName(birds[a]).localeCompare(birdName(birds[b]), spanish ? "es" : "en"));
        const archive = duration === "all" && !terms.length
          ? matches.filter(report => !latest.includes(report))
          : matches;
        target.replaceChildren(...(matches.length
          ? archive.slice(0, limit).map(report => renderCard(report, birds))
          : [element("p", copy.empty)]));
        target.hidden = target.childElementCount === 0;
        status.textContent = matches.length + " " + copy.reports + " · " + recorded.length + " " + copy.species;
        const list = element("ul", null, "tourRecapSpecies");
        for (const code of recorded) {
          const bird = birds[code];
          list.append(element("li", birdName(bird) + " · " + (spanish ? bird.en : bird.es)));
        }
        speciesIndex.replaceChildren(element("summary", copy.browse), list);
        speciesIndex.hidden = recorded.length === 0;
        more.textContent = copy.more;
        more.hidden = archive.length <= limit;
        for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.recapFilter === duration));
      }
      render();
      section.querySelector("[data-recap-controls]").hidden = false;
      for (const button of filters) button.addEventListener("click", () => {
        duration = button.dataset.recapFilter;
        limit = duration === "all" && !search.value.trim() ? 0 : 4;
        render();
        track("recent_sightings_duration_filter", { tour_duration: duration });
      });
      search.addEventListener("input", () => {
        limit = duration === "all" && !search.value.trim() ? 0 : 4;
        render();
      });
      more.addEventListener("click", () => {
        limit += 4;
        render();
        track("recent_sightings_more_checklists", { tour_duration: duration });
      });
      speciesIndex.addEventListener("toggle", () => {
        if (speciesIndex.open) track("recent_sightings_species_index_open", { tour_duration: duration });
      });
    })
    .catch(() => {
      // The published checklists remain visible when the data cannot load.
    });
})();
