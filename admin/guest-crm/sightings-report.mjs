const REPORT_API = "/api/admin/crm-sightings-preview";

export function completedBirdingDates(items) {
  const dates = items.filter(item => {
    const product = String(item.product_selected || "");
    const service = String(item.service_type || "");
    const title = String(item.tour || "");
    return /^(yes|true|1|completed|complete)$/i.test(item.status || "")
      && !/night/i.test(service) && !/^MBW016\b/i.test(product) && !/night walk/i.test(product + " " + title)
      && (/bird/i.test(service) || /^MBW(?:00[1-8]|019)\b/i.test(product)
        || /birdwatch|toucan|cock-of-the-rock|hummingbird/i.test(product + " " + title));
  }).map(item => item.tour_date || item.date).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date || ""));
  return [...new Set(dates)].sort().reverse();
}

export function invitationDate(current, date, checked) {
  return checked ? date : current === date ? "" : current;
}

export function mountSightingsReport({getSelected, tourItems}) {
  const byId = id => document.getElementById(id);
  const panel = byId("sightingsReportPanel");
  const date = byId("sightingsReportDate");
  const checkbox = byId("sightingsInvite");
  const status = byId("sightingsPreviewStatus");
  const dialog = byId("sightingsPreviewDialog");
  const subject = byId("sightingsPreviewSubject");
  const reports = byId("sightingsPreviewReports");
  const saveButton = byId("sightingsSaveInvite");
  const buttons = [byId("sightingsPreviewEn"), byId("sightingsPreviewEs")];
  let recordId = "", savedDate = "", draftDate = "", dateOptions = "", active;

  const updateSaveButton = () => { saveButton.disabled = !!active || !date.value || draftDate === savedDate; };
  const requestReport = async (body, signal) => {
    const response = await fetch(REPORT_API,{
      method:"POST", headers:{"content-type":"application/json","accept":"application/json"},
      body:JSON.stringify(body), signal, cache:"no-store", credentials:"same-origin", redirect:"manual",
    });
    if (response.type === "opaqueredirect" || !response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("The sightings service returned an unexpected response"+(response.status ? " ("+response.status+")." : ". Sign in to MBW Admin and retry."));
    }
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "The sightings service is temporarily unavailable.");
    return result;
  };

  function clearPreview() {
    active?.abort();
    active = undefined;
    status.textContent = "";
    buttons.forEach(button => button.disabled = false);
    date.disabled = checkbox.disabled = false;
    if (dialog.open) dialog.close();
    reports.replaceChildren();
  }

  function refresh() {
    const record = getSelected();
    const id = record?.inquiry_id || "";
    const dates = id && !id.startsWith("INQ-DEMO-") ? completedBirdingDates(tourItems(record)) : [];
    const persisted = String(record?.guest_story_invite_date || "").trim();
    panel.hidden = !id || id.startsWith("INQ-DEMO-") || !dates.length;
    if (recordId !== id || persisted !== savedDate) {
      clearPreview();
      if(recordId !== id) { date.replaceChildren(); dateOptions = ""; }
      recordId = id;
      draftDate = savedDate = persisted;
    }
    const key = dates.join("|");
    if (key !== dateOptions) {
      const previous = date.value;
      date.replaceChildren(...dates.map(day => new Option(day,day)));
      date.value = dates.includes(previous) ? previous : dates.includes(draftDate) ? draftDate : dates[0] || "";
      dateOptions = key;
    }
    checkbox.checked = !!date.value && draftDate === date.value;
    updateSaveButton();
  }

  checkbox.addEventListener("change", () => {
    if (date.value) draftDate = invitationDate(draftDate,date.value,checkbox.checked);
    if (!checkbox.checked && draftDate) status.textContent = "An invitation is still selected for " + draftDate + ".";
    else status.textContent = draftDate === savedDate ? "" : "Save the invitation choice to keep this change.";
    updateSaveButton();
  });
  date.addEventListener("change", () => {
    clearPreview();
    checkbox.checked = draftDate === date.value;
    updateSaveButton();
  });
  dialog.addEventListener("close", () => reports.replaceChildren());

  async function openPreview(language) {
    if (panel.hidden || !date.value || active) return;
    const request = { action:"preview", inquiryId:recordId, tourDate:date.value, language, includeInvitation:checkbox.checked };
    const controller = new AbortController();
    active = controller;
    updateSaveButton();
    buttons.forEach(button => button.disabled = true);
    status.textContent = "Preparing the " + (language === "es" ? "Spanish" : "English") + " preview…";
    try {
      const result = await requestReport(request,controller.signal);
      if (active !== controller) return;
      subject.textContent = result.reports.length === 1 ? result.reports[0].subject : "Sightings report previews";
      reports.replaceChildren();
      for (const report of result.reports) {
        const frame = document.createElement("iframe");
        frame.title = report.subject;
        frame.setAttribute("sandbox","");
        frame.referrerPolicy = "no-referrer";
        frame.srcdoc = report.email_html.replace("<head>",
          '<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https://mindobirdwatching.com https://cdn-icons-png.flaticon.com; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'">');
        reports.append(frame);
      }
      dialog.showModal();
      status.textContent = "Preview ready.";
    } catch(error) {
      if (controller.signal.aborted || active !== controller) return;
      status.textContent = error instanceof SyntaxError ? "Preview is temporarily unavailable." : error.message;
    } finally {
      if (active === controller) {
        active = undefined;
        buttons.forEach(button => button.disabled = false);
        updateSaveButton();
      }
    }
  }
  buttons[0].addEventListener("click",()=>openPreview("en"));
  buttons[1].addEventListener("click",()=>openPreview("es"));
  saveButton.addEventListener("click", async () => {
    const record = getSelected();
    if (!record || panel.hidden || active || draftDate === savedDate) return;
    const selection = draftDate;
    const request = { action:"save", inquiryId:recordId, tourDate:selection || savedDate, includeInvitation:!!selection, expectedDate:savedDate };
    const controller = new AbortController();
    active = controller;
    updateSaveButton();
    buttons.forEach(button=>button.disabled=true);
    date.disabled = checkbox.disabled = true;
    status.textContent = "Saving the invitation choice…";
    try {
      const result = await requestReport(request,controller.signal);
      if (active !== controller) return;
      if (result.inviteDate !== selection) throw new Error("The invitation choice could not be verified. Refresh the guest record.");
      savedDate = selection;
      record.guest_story_invite_date = selection;
      status.textContent = selection ? "Invitation selected for "+selection+"." : "Invitation selection cleared.";
    } catch (error) {
      if (active === controller) status.textContent = error instanceof SyntaxError ? "Could not verify the save. Refresh the guest record." : error.message;
    } finally {
      if (active === controller) {
        active = undefined;
        date.disabled = checkbox.disabled = false;
        buttons.forEach(button=>button.disabled=false);
        updateSaveButton();
      }
    }
  });
  return {refresh};
}
