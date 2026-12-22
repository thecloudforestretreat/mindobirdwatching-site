(function () {
  "use strict";

  const spanish = document.documentElement.lang.toLowerCase().startsWith("es");
  const messages = spanish ? {
    unavailable: "No hay una grabación disponible.",
    error: "No se pudo reproducir el canto aquí.",
    recording: "Abrir grabación en Xeno-canto",
    catalog: "Escuchar en eBird"
  } : {
    unavailable: "No recording is available.",
    error: "The call could not play here.",
    recording: "Open recording on Xeno-canto",
    catalog: "Listen on eBird"
  };
  let recordings;

  function getRecordings() {
    if (!recordings) {
      recordings = fetch("/assets/data/featured-bird-calls.json?v=rights-v1")
        .then(response => response.ok ? response.json() : {})
        .catch(() => ({}));
    }
    return recordings;
  }

  function identifySource(value) {
    let url;
    try { url = new URL(String(value || "").trim(), location.origin); }
    catch (_) { return null; }

    const local = /^\/assets\/audio\/birds\/xc(\d+)-[a-z0-9-]+\.mp3$/i.exec(url.pathname);
    if (local && (url.origin === location.origin || url.origin === "https://mindobirdwatching.com")) {
      return { id: local[1], link: "https://xeno-canto.org/" + local[1] };
    }
    if (url.origin === "https://xeno-canto.org") {
      const recording = /^\/(\d+)(?:\/download)?\/?$/.exec(url.pathname);
      if (recording) return { id: recording[1], link: "https://xeno-canto.org/" + recording[1] };
    }
    if (url.origin === "https://media.ebird.org" && url.pathname === "/catalog" &&
        url.searchParams.get("mediaType") === "audio" && /^[a-z0-9]+$/i.test(url.searchParams.get("taxonCode") || "")) {
      return { catalog: true, link: "https://media.ebird.org/catalog?taxonCode=" + url.searchParams.get("taxonCode") + "&mediaType=audio" };
    }
    return null;
  }

  async function render({ url, link, credit, bird, surface }) {
    const section = document.querySelector("[data-featured-bird-call]");
    if (!section) return;
    const player = section.querySelector("[data-bird-call-player]");
    const audio = player.querySelector("audio");
    const status = section.querySelector("[data-bird-call-status]");
    const sourceRow = section.querySelector("[data-bird-call-source]");
    const sourceLink = sourceRow.querySelector("a");
    const creditLine = section.querySelector("[data-bird-call-credit]");

    const source = identifySource(url) || identifySource(link);
    if (!source) {
      status.textContent = messages.unavailable;
      status.hidden = false;
      return;
    }

    sourceLink.href = source.link;
    sourceLink.textContent = source.catalog ? messages.catalog : messages.recording;
    sourceLink.dataset.analyticsEvent = "bird_audio_request";
    sourceLink.dataset.analyticsBird = bird || "";
    sourceLink.dataset.analyticsLocation = surface || "";
    sourceRow.hidden = false;
    if (source.catalog) {
      creditLine.textContent = "Macaulay Library";
      creditLine.hidden = false;
      return;
    }

    const record = (await getRecordings())[source.id];
    if (record?.nameEn) sourceLink.dataset.analyticsBird = record.nameEn;
    const creditedRecording = /\b(?:Xeno-canto\s+(?:XC)?|XC)(\d+)\b/i.exec(String(credit || ""));
    creditLine.textContent = record?.credit || (creditedRecording?.[1] === source.id ? credit : "Xeno-canto XC" + source.id);
    creditLine.hidden = false;

    if (!record?.file || record.license !== "https://creativecommons.org/licenses/by-sa/4.0/") return;
    const licenseLink = document.createElement("a");
    licenseLink.href = record.license;
    licenseLink.textContent = "CC BY-SA 4.0";
    creditLine.append(" · ", licenseLink);

    audio.addEventListener("play", () => {
      if (window.mbwAnalyticsTrack) window.mbwAnalyticsTrack("bird_audio_request", {
        bird_name: sourceLink.dataset.analyticsBird,
        link_url: source.link,
        cta_location: surface
      });
    }, { once: true });

    audio.addEventListener("error", () => {
      player.hidden = true;
      status.textContent = messages.error;
      status.hidden = false;
    }, { once: true });
    audio.src = record.file;
    player.hidden = false;
  }

  window.mbwFeaturedBirdAudio = { render };
})();
