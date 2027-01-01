import {configuredRole,verifyIdentity} from "../../../_middleware.js";

const ADMIN_ORIGIN = "https://admin.mindobirdwatching.com";
const PREVIEW_WORKFLOW = "https://n8n.mindobirdwatching.com/webhook/mbw-crm-sightings-preview";
const SELECTION_WORKFLOW = "https://n8n.mindobirdwatching.com/webhook/mbw-crm-sightings-selection";

function json(body, status = 200) {
  return Response.json(body, {status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
}

function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value+"T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0,10) === value;
}

export function isSightingsRequest(value) {
  if (!value || typeof value.inquiryId !== "string" || !/^INQ-[A-Za-z0-9-]{1,80}$/.test(value.inquiryId) ||
      !isDate(value.tourDate) || typeof value.includeInvitation !== "boolean") return false;
  if (value.action === "preview") return ["en","es"].includes(value.language);
  return value.action === "save" && (value.expectedDate === "" || isDate(value.expectedDate)) &&
    (value.includeInvitation || value.expectedDate === value.tourDate);
}

export function onRequestGet() {
  return json({ok:false,error:"Use the preview buttons in the Guest CRM."},405);
}

export async function onRequestPost({request,env}) {
  if (new URL(request.url).origin !== ADMIN_ORIGIN || request.headers.get("origin") !== ADMIN_ORIGIN)
    return json({ok:false,error:"Open the sightings preview through MBW Admin."},403);
  const token = env.MBW_SIGHTINGS_PREVIEW_TOKEN;
  if (!token) return json({ok:false,error:"Sightings preview is not enabled."},503);
  let email;
  try {
    email = await verifyIdentity(request.headers.get("cf-access-jwt-assertion"));
  } catch {
    return json({ok:false,error:"Sign in to MBW Admin to preview a report."},401);
  }
  if (!["owner","agent"].includes(configuredRole(env,email)))
    return json({ok:false,error:"Admin access required."},403);
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 1024) return json({ok:false,error:"Preview request is too large."},413);
    input = JSON.parse(raw);
  } catch {
    return json({ok:false,error:"Invalid preview request."},400);
  }
  if (!isSightingsRequest(input)) return json({ok:false,error:"Choose a valid inquiry and completed tour date."},400);
  const {action,inquiryId,tourDate,language,includeInvitation,expectedDate} = input;
  try {
    const upstream = await fetch(action === "save" ? SELECTION_WORKFLOW : PREVIEW_WORKFLOW,{method:"POST",redirect:"manual",
      headers:{"content-type":"application/json","x-mbw-preview-token":token},
      body:JSON.stringify({inquiryId,tourDate,language,includeInvitation,expectedDate}),signal:AbortSignal.timeout(95000)});
    if (!upstream.ok)
      return json({ok:false,error:`The sightings service returned HTTP ${upstream.status}. Please try again or contact the CRM administrator.`},424);
    const result = await upstream.json();
    if (action === "save") {
      if (result.code === "selection_changed") return json({ok:false,error:"The saved selection changed. Refresh the guest record before saving again."},409);
      if (result.code === "no_tour") return json({ok:false,error:"A matching completed birding tour could not be verified."},404);
      if (result.inquiryId !== inquiryId || result.inviteDate !== (includeInvitation ? tourDate : "")) throw new Error("Invalid selection response");
      return json({ok:true,inviteDate:result.inviteDate});
    }
    if (result.code === "no_report") return json({ok:false,error:"No submitted birding recap was found for this tour date."},404);
    if (!Array.isArray(result.reports) || !result.reports.length || result.reports.length > 20) throw new Error("Invalid preview response");
    const reports = result.reports.map(report=>{
      if (report.language !== language || report.tour_date !== tourDate || report.inquiry_id !== inquiryId ||
          typeof report.subject !== "string" || typeof report.email_html !== "string" ||
          !report.email_html.startsWith("<!doctype html>") || report.email_html.length > 500000)
        throw new Error("Invalid preview item");
      return {subject:report.subject,email_html:report.email_html};
    });
    return json({ok:true,reports});
  } catch {
    return json({ok:false,error:"The sightings service did not return a usable response. Please try again or contact the CRM administrator."},424);
  }
}
