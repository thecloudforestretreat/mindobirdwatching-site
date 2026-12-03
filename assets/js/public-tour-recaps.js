const recentSightingsPhotos = {
  andcot1: "/assets/images/bird-gallery/MBW-Bird-gallery-andean-cock-of-the-rock.jpg",
  chotou1: "/assets/images/bird-gallery/MBW-Bird-gallery-choco-toucan.jpg",
  toubar1: "/assets/images/birds/mbw_toucan_barbet_01.jpg",
  torduc1: "/assets/images/birds/mbw_torrent_ducks_01.jpg",
  vepcor1: "/assets/images/birds/mbw_velvet_purple_coronet_01.jpg",
  goltan1: "/assets/images/birds/mbw_golden_tanager_01.jpg",
  gontan1: "/assets/images/birds/mbw_golden_naped_tanager_01.jpg",
  bkmtou1: "/assets/images/birds/mbw_yellow_throated_toucan_01-web.webp"
};

(() => {
  const section = document.getElementById("tour-recaps");
  const archiveSection = document.getElementById("recap-archive");
  if (!section || !archiveSection) return;
  const spanish = document.documentElement.lang.startsWith("es");
  const copy = spanish ? {
    half: "Medio día", full: "Día completo", check: "Ver lista completa",
    viewSpecies: count => count === 1 ? "Ver la especie" : "Ver las " + count + " especies",
    latest: { "half-day": "Última salida de medio día", "full-day": "Última salida de día completo" },
    ask: "Consultar por esta salida",
    species: "especies registradas", empty: "No hay listas que coincidan con estos filtros.",
    browse: "Ver todas las especies registradas", reports: "listas", more: "Ver más listas",
    areas: { "san-lorenzo": "Ruta San Lorenzo", "rio-nambillo": "Río Nambillo y senderos del bosque" }
  } : {
    half: "Half day", full: "Full day", check: "View full checklist",
    viewSpecies: count => count === 1 ? "View the species" : "View all " + count + " species",
    latest: { "half-day": "Latest half-day tour", "full-day": "Latest full-day tour" },
    ask: "Ask about this outing",
    species: "species recorded", empty: "No checklists match these filters.",
    browse: "Browse all recorded species", reports: "checklists", more: "Show more checklists",
    areas: { "san-lorenzo": "San Lorenzo Route", "rio-nambillo": "Río Nambillo and forest trails" }
  };
  const target = archiveSection.querySelector("[data-recap-list]");
  const recentBirds = document.querySelector("[data-recent-birds]");
  const featured = section.querySelector("[data-recap-featured]");
  const filters = [...archiveSection.querySelectorAll("[data-recap-filter]")];
  const search = archiveSection.querySelector("[data-recap-search]");
  const speciesIndex = archiveSection.querySelector("[data-recap-species]");
  const status = archiveSection.querySelector("[data-recap-status]");
  const more = archiveSection.querySelector("[data-recap-more]");
  const tourLength = document.querySelector("[data-inquiry-duration]");
  const routeInterest = document.querySelector("[name=route_interests]");
  const note = document.querySelector("[name=visitor_notes]");
  const dialog = document.getElementById("sightings-checklist");
  const dialogTitle = dialog?.querySelector("#sightings-checklist-title");
  const dialogContext = dialog?.querySelector("[data-checklist-context]");
  const dialogBody = dialog?.querySelector("[data-checklist-body]");
  const dialogRequest = dialog?.querySelector("[data-checklist-request]");
  const canShowChecklist = typeof dialog?.showModal === "function";
  let checklistTrigger;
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
  if (canShowChecklist) {
    dialog.querySelector("[data-checklist-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      checklistTrigger?.focus({ preventScroll: true });
      checklistTrigger = null;
    });
    dialogRequest.addEventListener("click", () => {
      checklistTrigger = null;
      dialog.close();
      document.getElementById("recentSightingsForm").focus({ preventScroll: true });
    });
  }
  document.querySelector("main").addEventListener("click", event => {
    if (event.target.closest("[data-recap-search-link]")) archiveSection.open = true;
    const link = event.target.closest("[data-recap-action], [data-recap-resource]");
    if (!link) return;
    if (link.dataset.recapResource) {
      track("recent_sightings_resource_click", { destination: link.dataset.recapResource });
      return;
    }
    const duration = link.dataset.duration || "";
    if (duration && tourLength) tourLength.value = duration;
    if (link.dataset.area && routeInterest) routeInterest.value = link.dataset.area.replaceAll("-", "_");
    if (link.dataset.bird && note) {
      const interest = (spanish ? "Ave de interés: " : "Target bird: ") + link.dataset.bird;
      if (!note.value.includes(interest)) note.value = [note.value.trim(), interest].filter(Boolean).join("\n");
      const optional = note.closest("details");
      if (optional) optional.open = true;
    }
    track("recent_sightings_booking_click", { destination: link.dataset.recapAction, tour_duration: duration });
  });

  function renderBirdList(report, birds) {
    const list = element("ol", null, "tourRecapBirds");
    for (const code of report.birds) {
      const bird = birds[code];
      const li = element("li");
      li.append(element("strong", birdName(bird)), element("span", spanish ? bird.en : bird.es),
        element("i", bird.sci));
      list.append(li);
    }
    return list;
  }

  function openChecklist(trigger, title, report, birds, matchedBird) {
    checklistTrigger = trigger;
    dialogTitle.textContent = title;
    dialogContext.textContent = report.birds.length + " " + copy.species + " · " + copy.areas[report.area];
    dialogBody.replaceChildren(renderBirdList(report, birds));
    dialogRequest.dataset.duration = report.duration;
    dialogRequest.dataset.area = report.area;
    if (matchedBird) dialogRequest.dataset.bird = birdName(matchedBird);
    else delete dialogRequest.dataset.bird;
    dialog.showModal();
    dialogBody.scrollTop = 0;
    track("recent_sightings_checklist_open", reportMetadata(report));
  }

  function renderCard(report, birds, isFeatured = false, matchedBird) {
    const article = element(isFeatured ? "div" : "article", null,
      isFeatured ? "tourRecapCard" : "infoCard tourRecapCard");
    const duration = report.duration === "half-day" ? copy.half : copy.full;
    const title = isFeatured ? copy.latest[report.duration] : duration;
    const heading = element(isFeatured ? "h4" : "h3", title);
    const count = element("p", null, "tourRecapCount");
    count.append(element("strong", report.birds.length + " " + copy.species),
      document.createTextNode(" · " + copy.areas[report.area]));
    const highlights = element("p", report.highlights.map(code => birdName(birds[code])).join(" · "), "tourRecapHighlights");
    article.append(heading, count, highlights);
    if (canShowChecklist) {
      const trigger = element("button", copy.viewSpecies(report.birds.length), "btn secondary tourRecapOpen");
      trigger.type = "button";
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-controls", dialog.id);
      trigger.addEventListener("click", () => openChecklist(trigger, title, report, birds, matchedBird));
      article.append(trigger);
    } else {
      const details = element("details");
      details.addEventListener("toggle", () => {
        if (details.open) track("recent_sightings_checklist_open", reportMetadata(report));
      });
      details.append(element("summary", copy.check), renderBirdList(report, birds));
      article.append(details);
    }
    if (isFeatured) return article;
    const link = element("a", copy.ask, "tourRecapTourLink");
    link.href = "#recentSightingsForm";
    link.dataset.recapAction = "archive_checklist";
    link.dataset.duration = report.duration;
    link.dataset.area = report.area;
    if (matchedBird) link.dataset.bird = birdName(matchedBird);
    article.append(link);
    return article;
  }

  function renderRecentBirds(reports, birds) {
    const picks = new Map();
    // Keep guide-highlighted birds in report order. No within-tour observation times are published.
    for (const key of ["highlights", "birds"]) {
      for (const report of reports) {
        for (const code of report[key]) {
          if (picks.size === 8) break;
          if (!picks.has(code)) picks.set(code, report.area);
        }
        if (picks.size === 8) break;
      }
      if (picks.size === 8) break;
    }
    recentBirds.replaceChildren(...[...picks].map(([code, area]) => {
      const card = element("a", null, "relatedCard");
      card.href = "#recap-archive";
      card.dataset.recentBird = code;
      const source = recentSightingsPhotos[code];
      if (source) {
        const photo = element("img", null, "relatedMedia");
        photo.src = source;
        photo.alt = "";
        photo.loading = "lazy";
        photo.decoding = "async";
        card.append(photo);
      }
      const body = element("div", null, "relatedBody");
      body.append(element("h3", birdName(birds[code])), element("p", copy.areas[area]));
      card.append(body);
      return card;
    }));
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
      renderRecentBirds(sorted, birds);
      const latest = ["full-day", "half-day"].map(duration =>
        sorted.find(report => report.duration === duration)).filter(Boolean);
      featured.querySelectorAll("[data-featured-report]").forEach(slot => {
        const report = latest.find(report => report.duration === slot.dataset.featuredReport);
        if (report) slot.replaceChildren(renderCard(report, birds, true));
      });
      const requested = new URLSearchParams(location.search).get("duration");
      let duration = filters.some(button => button.dataset.recapFilter === requested) ? requested : "all";
      if (duration !== "all" && tourLength) tourLength.value = duration;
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
          ? archive.slice(0, limit).map(report => {
            const matched = terms.length ? report.birds.filter(matchingSpecies) : [];
            return renderCard(report, birds, false, matched.length === 1 ? birds[matched[0]] : null);
          })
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
      archiveSection.hidden = false;
      section.querySelector("[data-recap-search-link]").hidden = false;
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
      recentBirds.addEventListener("click", event => {
        const card = event.target.closest("[data-recent-bird]");
        if (!card) return;
        archiveSection.open = true;
        duration = "all";
        limit = 4;
        search.value = birdName(birds[card.dataset.recentBird]);
        render();
        track("recent_sightings_bird_click", { species_code: card.dataset.recentBird });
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
