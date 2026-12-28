(() => {
  "use strict";
  const CATALOG_API="/api/admin/bird-species",SUBMIT_API="/api/guide-tour-recap",DRAFT_KEY="mbw-guide-recap-draft-v3",PROFILE_KEY="mbw-contributor-profile-v1",IS_ES=document.documentElement.lang==="es";
  const msg=(en,es)=>IS_ES?es:en,$=id=>document.getElementById(id),esc=value=>String(value??"").replace(/[&<>\"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'\"':"&quot;"}[ch]));
  const searchable=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let birds=[],checklistBirds=[],checklistFilter="all",pendingReference="",referenceTour="",sending=false;
  const selected=new Map();
  const bookingKey=value=>String(value||"").trim().slice(0,80);
  const tourKey=(date,booking)=>JSON.stringify([date||"",bookingKey(booking)]);
  const currentTourKey=()=>tourKey($("tourDate").value,$("bookingReference").value);
  const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Guayaquil",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  function routeName(){return $("routeName").value==="other"?$("otherRoute").value.trim():($("routeName").selectedOptions[0]?.textContent.trim()||"")}
  function normalizeBird(bird){return{...bird,seen_or_heard:bird.seen_or_heard||"seen",quantity:Number(bird.quantity)||1}}

  function saveDraft() {
    const data={
      recap_id:pendingReference, reference_tour:referenceTour,
      contributor_number:$("contributorNumber").value, tour_date:$("tourDate").value,
      tour_type:$("tourType").value, route_cluster:$("routeName").value,
      other_route:$("otherRoute").value, booking_reference:bookingKey($("bookingReference").value),
      general_notes:$("generalNotes").value, species:[...selected.values()],
    };
    try {
      localStorage.setItem(DRAFT_KEY,JSON.stringify(data));
      localStorage.setItem(PROFILE_KEY,JSON.stringify({
        route_cluster:data.route_cluster, contributor_number:data.contributor_number,
      }));
      $("draftStatus").textContent=msg("Draft saved","Borrador guardado");
    } catch {
      $("draftStatus").textContent=msg("Keep this tab open to retain the draft.","Mantén esta pestaña abierta para conservar el borrador.");
    }
  }

  function restore() {
    let profile={},draft={};
    try {
      profile=JSON.parse(localStorage.getItem(PROFILE_KEY)||"{}")||{};
      draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||"{}")||{};
    } catch {}
    const params=new URLSearchParams(location.search);
    const booking=bookingKey(params.get("booking"));
    const date=params.get("date")||"";
    const validDate=/^\d{4}-\d{2}-\d{2}$/.test(date);
    const sameDraft=(!booking||bookingKey(draft.booking_reference)===booking)
      && (!validDate||draft.tour_date===date);
    const type=params.get("tour_type")||"",route=params.get("route")||"";
    const other=params.get("other_route")||"",contributor=(params.get("contributor")||"").trim();
    $("contributorNumber").value=/^\d{3}$/.test(contributor)?contributor:(sameDraft&&draft.contributor_number)||profile.contributor_number||"";
    $("tourDate").value=validDate?date:(sameDraft&&draft.tour_date)||today();
    $("tourType").value=["half_day","full_day","custom_private","multi_day"].includes(type)?type:(sameDraft&&draft.tour_type)||"half_day";
    const routeOption=[...$("routeName").options].some(option=>option.value===route);
    $("routeName").value=route&&routeOption?route:route?"other":((sameDraft&&draft.route_cluster)||profile.route_cluster||"");
    $("otherRoute").value=other||(route&&!routeOption?route:"")||(sameDraft&&draft.other_route)||"";
    $("bookingReference").value=booking||(sameDraft&&draft.booking_reference)||"";
    $("generalNotes").value=(sameDraft&&draft.general_notes)||"";
    if(sameDraft&&draft.tour_date) {
      pendingReference=draft.recap_id||"";
      referenceTour=pendingReference?(draft.reference_tour||tourKey(draft.tour_date,draft.booking_reference)):"";
      (draft.species||[]).forEach(bird=>selected.set(bird.speciesCode,normalizeBird(bird)));
    }
    const languageLink=document.querySelector(".recapLanguage a");
    if(languageLink)languageLink.href=languageLink.getAttribute("href").split("?")[0]+location.search;
    toggleOtherRoute();
    renderSelected();
  }
  function renderSelected(){$("selectedCount").textContent=selected.size;$("selectedSummary").textContent=msg(`${selected.size} bird${selected.size===1?"":"s"} selected`,`${selected.size} ave${selected.size===1?"":"s"} seleccionada${selected.size===1?"":"s"}`);$("selectedBirds").innerHTML=selected.size?[...selected.values()].map(bird=>`<div class="recapBird" data-code="${esc(bird.speciesCode)}"><div class="recapBirdName"><strong>${esc(IS_ES&&bird.spanishName?bird.spanishName:bird.englishName)}</strong><small>${esc(IS_ES?bird.englishName:(bird.spanishName||""))} · ${esc(bird.speciesCode)}</small></div><select aria-label="${msg("Seen or heard","Vista o escuchada")}"><option value="seen"${bird.seen_or_heard==="seen"?" selected":""}>${msg("Seen","Vista")}</option><option value="heard"${bird.seen_or_heard==="heard"?" selected":""}>${msg("Heard","Escuchada")}</option><option value="seen_and_heard"${bird.seen_or_heard==="seen_and_heard"?" selected":""}>${msg("Both","Ambas")}</option></select><input aria-label="${msg("Quantity","Cantidad")}" type="number" min="1" max="999" value="${Number(bird.quantity)||1}"><button class="recapRemove" data-remove="${esc(bird.speciesCode)}" type="button" aria-label="${msg("Remove","Quitar")} ${esc(bird.englishName)}">×</button></div>`).join(""):`<div class="recapEmpty">${msg("Tap birds in the route checklist or use search for an unusual sighting.","Toca las aves en la lista de la ruta o usa la búsqueda para un avistamiento inusual.")}</div>`;renderChecklist();saveDraft()}
  function toggleBird(bird){if(!bird)return;if(selected.has(bird.speciesCode))selected.delete(bird.speciesCode);else selected.set(bird.speciesCode,normalizeBird(bird));renderSelected();if($("birdSearch").value.trim())search()}
  function search(){const terms=searchable($("birdSearch").value).split(" ").filter(Boolean);if(!terms.length){$("birdSearchResults").classList.add("hidden");return}const matches=birds.filter(b=>{const haystack=searchable([b.englishName,b.spanishName,b.scientificName,b.speciesCode].join(" "));return terms.every(term=>haystack.includes(term))}).slice(0,16);$("birdSearchResults").innerHTML=matches.map(b=>{const on=selected.has(b.speciesCode);return`<button class="recapResult${on?" is-selected":""}" type="button" data-search-toggle="${esc(b.speciesCode)}"><span class="recapCheck" aria-hidden="true">${on?"✓":"+"}</span><span><strong>${esc(IS_ES&&b.spanishName?b.spanishName:b.englishName)}</strong><small>${esc(IS_ES?b.englishName:(b.spanishName||""))} · ${esc(b.speciesCode)}</small></span></button>`}).join("")||`<div class="recapEmpty">${msg("No matching bird","Sin resultados")}</div>`;$("birdSearchResults").classList.remove("hidden")}
  function compatibleTour(b,type){if(type==="half_day")return b.tourFit==="half_day";if(type==="full_day")return b.tourFit==="half_day"||b.tourFit==="full_day";if(type==="multi_day")return true;return b.tourFit!=="multi_day"}
  function priorityRank(b){return({signature:4,high:3,medium:2,low:1})[b.priority]||0}
  function buildChecklist(){const route=$("routeName").value;if(!route){$("catalogStatus").textContent=msg("Choose the route first so the checklist shows the right birds.","Elige primero la ruta para mostrar las aves correctas.");$("catalogStatus").dataset.tone="error";$("routeName").focus();return}const type=$("tourType").value,limit=type==="half_day"?55:type==="full_day"?90:type==="multi_day"?140:75;checklistBirds=birds.filter(b=>route==="other"?compatibleTour(b,type):(b.routeCluster===route||compatibleTour(b,type))).sort((a,b)=>((b.routeCluster===route)-(a.routeCluster===route))||(Number(b.reliability)-Number(a.reliability))||(priorityRank(b)-priorityRank(a))||a.englishName.localeCompare(b.englishName)).slice(0,limit);checklistFilter="all";document.querySelectorAll("[data-checklist-filter]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.checklistFilter==="all")));$("quickChecklist").classList.remove("hidden");renderChecklist();$("catalogStatus").textContent=msg(`${checklistBirds.length} likely birds loaded for this route and tour length. Tap only the birds observed; use search for anything unusual.`,`${checklistBirds.length} aves probables cargadas para esta ruta y duración. Toca solo las observadas; usa la búsqueda para aves inusuales.`);$("catalogStatus").dataset.tone="success"}
  function checklistGroup(b){if(b.priority==="signature"||b.iconic)return"signature";if(Number(b.reliability)>=70)return"likely";return"possible"}
  function renderChecklist(){if(!checklistBirds.length)return;const visible=checklistBirds.filter(b=>checklistFilter==="all"||checklistGroup(b)===checklistFilter);$("checklistGrid").innerHTML=visible.map(b=>{const on=selected.has(b.speciesCode),primary=IS_ES&&b.spanishName?b.spanishName:b.englishName,secondary=IS_ES?b.englishName:b.spanishName;return`<button class="recapChecklistBird${on?" is-selected":""}" type="button" data-checklist-toggle="${esc(b.speciesCode)}" aria-pressed="${on}"><span class="recapCheck" aria-hidden="true">${on?"✓":""}</span><span><strong>${esc(primary)}</strong>${secondary?`<small>${esc(secondary)}</small>`:""}</span></button>`}).join("");$("checklistVisibleCount").textContent=msg(`${visible.length} likely birds`,`${visible.length} aves probables`)}
  function toggleOtherRoute(){const other=$("routeName").value==="other";$("otherRouteWrap").classList.toggle("hidden",!other);$("otherRoute").required=other}
  async function loadCatalog(){try{const response=await fetch(CATALOG_API,{cache:"no-store"});if(!response.ok)throw new Error(msg(`Bird list returned ${response.status}`,`La lista de aves devolvió ${response.status}`));const data=await response.json();birds=Array.isArray(data.birds)?data.birds:[];$("catalogStatus").textContent=msg(`${birds.length} birds ready. Choose the route and build the quick checklist.`,`${birds.length} aves listas. Elige la ruta y crea la lista rápida.`);$("catalogStatus").dataset.tone="success"}catch(error){$("catalogStatus").textContent=error.message+msg(". Try refreshing the page.",". Intenta actualizar la página.");$("catalogStatus").dataset.tone="error"}}
  function readSpecies(){return[...selected.values()].map(b=>({speciesCode:b.speciesCode,englishName:b.englishName,spanishName:b.spanishName,seen_or_heard:b.seen_or_heard,quantity:Number(b.quantity)||1}))}
  async function submit(event) {
    event.preventDefault();
    const form = $("recapForm");
    const status = $("submitStatus");
    if (sending || !form.reportValidity()) return;
    if (!selected.size) {
      status.textContent = msg("Add at least one bird.", "Agrega al menos un ave.");
      status.dataset.tone = "error";
      return;
    }
    const turnstile = document.querySelector('[name="cf-turnstile-response"]')?.value || "";
    if (!turnstile) {
      status.textContent = msg("Complete the security check before submitting.", "Completa la verificación de seguridad antes de enviar.");
      status.dataset.tone = "error";
      return;
    }
    const tour=currentTourKey();
    if (!pendingReference || referenceTour !== tour) {
      pendingReference="recap_" + crypto.randomUUID();
      referenceTour=tour;
    }
    const payload = {
      recap_id: pendingReference,
      contributor_number: $("contributorNumber").value,
      tour_date: $("tourDate").value,
      tour_type: $("tourType").value,
      route_name: routeName(),
      booking_reference: bookingKey($("bookingReference").value),
      general_notes: $("generalNotes").value.trim(),
      species: readSpecies(),
      turnstile_token: turnstile,
    };
    saveDraft();
    const button = $("submitButton");
    sending = true;
    button.disabled = true;
    button.textContent = msg("Saving…", "Guardando…");
    status.textContent = msg("Verifying the saved checklist…", "Verificando la lista guardada…");
    status.dataset.tone = "";
    const controls = [...form.querySelectorAll("input, select, textarea, button")].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled = true; });
    try {
      const response = await fetch(SUBMIT_API, {
        method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true || data.saved !== true || data.recap_id !== payload.recap_id || data.tour_date !== payload.tour_date || data.species_count !== payload.species.length) {
        throw new Error(data?.message || msg("We could not verify the save.", "No pudimos confirmar el guardado."));
      }
      pendingReference = "";
      referenceTour = "";
      try {
        const draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||"{}");
        if(draft.recap_id===payload.recap_id && draft.reference_tour===tour)localStorage.removeItem(DRAFT_KEY);
      } catch {}
      status.textContent = "";
      $("contributorNumber").value = "";
      $("successDate").textContent = data.tour_date;
      $("successSpeciesCount").textContent = data.species_count;
      $("successReference").textContent = data.recap_id;
      form.classList.add("hidden");
      $("successPanel").classList.remove("hidden");
      $("successPanel").focus();
      window.scrollTo({top:0,behavior:"smooth"});
    } catch (error) {
      status.textContent = msg(
        "Checklist kept. Reference: " + payload.recap_id + ". " + error.message,
        "Conservamos tu lista. Referencia: " + payload.recap_id + ". " + error.message
      );
      status.dataset.tone = "error";
      if (window.turnstile) try { window.turnstile.reset(); } catch {}
    } finally {
      controls.forEach(control => { control.disabled = false; });
      button.disabled = false;
      button.textContent = msg("Submit report", "Enviar reporte");
      sending = false;
    }
  }
  $("routeName").addEventListener("change",()=>{toggleOtherRoute();checklistBirds=[];$("quickChecklist").classList.add("hidden");saveDraft()});$("tourType").addEventListener("change",()=>{checklistBirds=[];$("quickChecklist").classList.add("hidden");saveDraft()});$("birdSearch").addEventListener("input",search);$("birdSearchResults").addEventListener("click",event=>{const button=event.target.closest("[data-search-toggle]");if(button)toggleBird(birds.find(b=>b.speciesCode===button.dataset.searchToggle))});$("checklistGrid").addEventListener("click",event=>{const button=event.target.closest("[data-checklist-toggle]");if(button)toggleBird(checklistBirds.find(b=>b.speciesCode===button.dataset.checklistToggle))});$("checklistFilters").addEventListener("click",event=>{const button=event.target.closest("[data-checklist-filter]");if(!button)return;checklistFilter=button.dataset.checklistFilter;document.querySelectorAll("[data-checklist-filter]").forEach(item=>item.setAttribute("aria-pressed",String(item===button)));renderChecklist()});$("selectedBirds").addEventListener("click",event=>{const button=event.target.closest("[data-remove]");if(button){selected.delete(button.dataset.remove);renderSelected()}});$("selectedBirds").addEventListener("change",event=>{const row=event.target.closest(".recapBird");if(!row)return;const bird=selected.get(row.dataset.code);bird.seen_or_heard=row.querySelector("select").value;bird.quantity=Number(row.querySelector("input").value)||1;saveDraft()});$("presetButton").addEventListener("click",buildChecklist);$("clearSelectedButton").addEventListener("click",()=>{selected.clear();renderSelected()});$("recapForm").addEventListener("input",event=>{if(event.target.id!=="birdSearch"&&event.target.id!=="contributorNumber")saveDraft()});$("recapForm").addEventListener("submit",submit);
  function startNewReport() {
    if(sending)return;
    pendingReference="";
    referenceTour="";
    selected.clear();
    checklistBirds=[];
    $("recapForm").reset();
    $("tourDate").value=today();
    $("successPanel").classList.add("hidden");
    $("recapForm").classList.remove("hidden");
    $("quickChecklist").classList.add("hidden");
    $("birdSearchResults").classList.add("hidden");
    $("submitStatus").textContent="";
    $("submitStatus").dataset.tone="";
    toggleOtherRoute();
    if(window.turnstile)try{window.turnstile.reset()}catch{}
    renderSelected();
    $("tourDate").focus();
  }
  $("newRecapButton").addEventListener("click",startNewReport);
  $("startNewDraftButton").addEventListener("click",()=>{
    const hasDraft=selected.size||pendingReference||$("generalNotes").value.trim();
    if(!hasDraft||window.confirm(msg(
      "Start a new report and discard the current draft?",
      "¿Empezar otro reporte y descartar el borrador actual?"
    )))startNewReport();
  });
  restore();
  loadCatalog();
})();
