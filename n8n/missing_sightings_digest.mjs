const DAY_MS = 24 * 60 * 60 * 1000;
const WATCH_FROM = "2026-12-27";
const clean = value => String(value ?? "").trim();
const status = value => clean(value).toLowerCase().replace(/[\s-]+/g, "_");
const guideKey = value => clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const completed = value => ["completed","complete","yes","true","1"].includes(status(value));
const inactive = value => ["did_not_book","cancelled","canceled","deleted","no_show","refunded","lost","archived","duplicate"].includes(status(value));
const yes = value => ["yes","true","1"].includes(status(value));
const escape = value => clean(value).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));

function serviceDate(value) {
  const raw = clean(value);
  const direct = raw.match(/^(\d{4}-\d{2}-\d{2})(?:\b|T)/)?.[1];
  const numeric = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const key = direct || (numeric && [numeric[3],numeric[1].padStart(2,"0"),numeric[2].padStart(2,"0")].join("-"));
  if (!key) return "";
  const date = new Date(key + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === key ? key : "";
}

function productCode(row) {
  return clean(row.product_selected || row.tour).match(/^MBW\d+\b/i)?.[0]?.toUpperCase() ?? "";
}

function birding(row, allowCustomGuide=false) {
  const service=status(row.service_type), role=status(row.provider_role), product=productCode(row);
  const text=clean(row.product_selected)+" "+clean(row.tour);
  if (service.includes("night") || role.includes("night_walk") || product==="MBW016" || /night walk|caminata nocturna/i.test(text)) return false;
  return service.includes("bird") || /^MBW00[1-8]$/.test(product) || product==="MBW019"
    || (allowCustomGuide && service==="custom" && role==="guide" && !product)
    || /birdwatch|toucan|cock.of.the.rock|hummingbird|avistamiento|gallo de la peña/i.test(text);
}

function activeAssignment(row) {
  return clean(row.assignment_id) && !yes(row.is_deleted) && !inactive(row.assignment_status);
}

function assignedGuide(row) {
  const name=clean(row.provider_name).slice(0,120);
  const resolved=guideKey(name)==="other" ? clean(row.provider_name_other).slice(0,120) : name;
  return ["","other","otro","tbd","pending","unassigned"].includes(guideKey(resolved)) ? "" : resolved;
}

function timestampForEnd(date, value) {
  const raw=clean(value);
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)) return Date.parse(raw);
  const match=raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(am|pm))?$/i);
  if (!match) return NaN;
  let hours=Number(match[1]);
  const minute=Number(match[2]), second=Number(match[3]||0), meridiem=match[4]?.toLowerCase();
  if (hours>23 || minute>59 || second>59 || (meridiem && (hours<1 || hours>12))) return NaN;
  if (meridiem) hours=hours%12+(meridiem==="pm"?12:0);
  return Date.parse(date+"T"+[hours,minute,second].map(n=>String(n).padStart(2,"0")).join(":")+"-05:00");
}

function serviceEnd(item, date, assignments) {
  const timeFor=row=>{
    const end=serviceDate(row.end_date || item.end_date || item.tour_date_end);
    return timestampForEnd(end && end>=date ? end : date, row.end_time);
  };
  const ends=[item,...assignments].map(timeFor).filter(Number.isFinite);
  if (ends.length) return Math.max(...ends);
  const endDate=serviceDate(item.end_date || item.tour_date_end);
  return Date.parse((endDate && endDate>=date ? endDate : date)+"T23:59:59.999-05:00");
}

function appendBy(map,key,value) {
  if (!key) return;
  if (!map.has(key)) map.set(key,[]);
  map.get(key).push(value);
}

function assignmentMatches(item, sameDay, assigned) {
  const itemId=clean(item.id || item.tour_item_id);
  const exact=assigned.filter(a=>itemId && clean(a.tour_item_id)===itemId);
  if (exact.length) return exact;
  // Older assignments often have no tour-item ID. Only accept a unique service-day
  // association, or a product code that identifies just one completed item that day.
  const unlinked=assigned.filter(a=>!clean(a.tour_item_id));
  const code=productCode(item);
  const byProduct=code && sameDay.filter(x=>productCode(x)===code).length===1
    ? unlinked.filter(a=>productCode(a)===code) : [];
  if (byProduct.length) return byProduct;
  return sameDay.length===1 && unlinked.length===1 &&
    (!code || !productCode(unlinked[0]) || productCode(unlinked[0])===code) ? unlinked : [];
}

function verifyRecap(recap, assignment, date, species, sightings) {
  const name=assignedGuide(assignment);
  if (!name || !clean(recap.guide_id) || status(recap.recap_status)!=="submitted" || serviceDate(recap.tour_date)!==date ||
      guideKey(recap.guide_name)!==guideKey(name) || clean(recap.tour_id)!==clean(assignment.assignment_id)) return false;
  const id=clean(recap.recap_id), birds=species.get(id) ?? [], events=sightings.get(id) ?? [];
  if (!birds.length || birds.length!==events.length) return false;
  const codes=new Set(birds.map(b=>clean(b.speciesCode).toLowerCase()));
  if (codes.size!==birds.length || codes.has("")) return false;
  for (const e of events) {
    const code=clean(e.speciesCode).toLowerCase();
    if (status(e.source)!=="guide" || serviceDate(e.observed_at)!==date || clean(e.tour_id)!==clean(assignment.assignment_id)
        || clean(e.guide_id)!==clean(recap.guide_id) || !codes.delete(code)) return false;
  }
  return codes.size===0;
}

export function missingSightings({inquiries,assignments,recaps,species,sightings,now=Date.now(),watchFrom=WATCH_FROM}) {
  const assignedByDate=new Map(), recapByAssignment=new Map(), speciesByRecap=new Map(), sightingsByRecap=new Map();
  const recapIds=new Map();
  for (const row of assignments) {
    const inquiry=clean(row.inquiry_id), date=serviceDate(row.service_date || row.tour_date || row.date);
    if (inquiry && date && birding(row,true) && activeAssignment(row)) appendBy(assignedByDate,inquiry+"|"+date,row);
  }
  for (const row of recaps) { appendBy(recapByAssignment,clean(row.tour_id),row); appendBy(recapIds,clean(row.recap_id),row); }
  for (const row of species) appendBy(speciesByRecap,clean(row.recap_id),row);
  for (const row of sightings) appendBy(sightingsByRecap,clean(row.recap_id),row);
  const missing=[], seen=new Set();
  for (const guest of inquiries) {
    const inquiry=clean(guest.inquiry_id);
    if (!inquiry || inactive(guest.status) || yes(guest.is_archived)) continue;
    let items;
    try { items=JSON.parse(clean(guest.tour_items_json)||"[]"); } catch { continue; }
    if (!Array.isArray(items)) continue;
    const dates=new Map();
    for (const item of items) {
      if (!item || !completed(item.status) || !birding(item)) continue;
      const date=serviceDate(item.tour_date || item.date);
      if (date && date>=watchFrom) appendBy(dates,date,item);
    }
    for (const [date,sameDay] of dates) {
      const assigned=assignedByDate.get(inquiry+"|"+date) ?? [];
      for (const [index,item] of sameDay.entries()) {
        const key=[inquiry,date,clean(item.id || item.tour_item_id)||index].join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        const matching=assignmentMatches(item,sameDay,assigned);
        if (now < serviceEnd(item,date,matching)+DAY_MS) continue;
        const verified=matching.some(a=>(recapByAssignment.get(clean(a.assignment_id)) ?? []).some(recap=>
          (recapIds.get(clean(recap.recap_id))?.length===1) && verifyRecap(recap,a,date,speciesByRecap,sightingsByRecap)));
        if (verified) continue;
        const names=[...new Set(matching.map(assignedGuide).filter(Boolean))];
        missing.push({
          date, inquiry,
          tour:clean(item.tour || item.product_selected).slice(0,160) || "Birdwatching",
          guide:names.join(", ") || (assigned.length ? "Assignment needs verification" : "Unassigned"),
          bookingUrl:"https://admin.mindobirdwatching.com/guest-crm/?inquiry_id="+encodeURIComponent(inquiry),
        });
      }
    }
  }
  return missing.sort((a,b)=>a.date.localeCompare(b.date)||a.guide.localeCompare(b.guide)||a.inquiry.localeCompare(b.inquiry));
}

export function renderMissingDigest(rows) {
  const heading="<b>Completed birding tours missing a verified checklist</b>\n"+rows.length+
    " overdue · at least 24 hours after the tour ended";
  const parts=[];
  let text=heading;
  for (const r of rows) {
    const line="\n\n<b>"+escape(r.date)+"</b> · "+escape(r.guide)+"\n"+escape(r.tour)+
      '\n<a href="'+escape(r.bookingUrl)+'">Open booking</a> · <code>'+escape(r.inquiry)+"</code>";
    if (text.length+line.length>3500) { parts.push(text); text=heading+" (continued)"; }
    text+=line;
  }
  if (rows.length) parts.push(text);
  return parts;
}
