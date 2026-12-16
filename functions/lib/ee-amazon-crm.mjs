import { REF, activity, decodeLead, text } from "./ee-referrals.mjs";
import { listRecords } from "./mobile-crm.mjs";
import { saveVerifiedInquiry } from "../api/admin/crm-save.js";

export const AMAZON_BRAND = "experience-the-amazon";
export const AMAZON_REFERRAL_BRAND = "experience_the_amazon";
export const CRM_ID = /^INQ-[A-Za-z0-9-]{3,70}$/i;
const closedStatuses = new Set(["cancelled", "completed", "did_not_book"]);
const blockedStatuses = new Set(["duplicate", "archived", "spam"]);
const clean = value => String(value ?? "").trim();
const dateIn = value => clean(value).match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
const email = value => clean(value).toLowerCase();
const phone = value => clean(value).replace(/\D/g, "");
const startDate = row => dateIn(row.requested_date_start || row.requested_date || row.requested_date_text)[0] || "";
const endDate = row => dateIn(row.requested_date_end || row.requested_date_text).at(-1) || startDate(row);

export function isAmazonCrmLead(row) {
  return CRM_ID.test(clean(row?.inquiry_id)) && clean(row?.marketing_brand_id) === AMAZON_BRAND;
}

export function visibleAmazonCrmLead(row) {
  return isAmazonCrmLead(row) && !blockedStatuses.has(clean(row.status).toLowerCase()) &&
    !/^(yes|true|1)$/i.test(clean(row.is_archived));
}

export function projectAmazonLead(row) {
  const dates = [startDate(row), endDate(row)].filter(Boolean);
  const dateRange = [...new Set(dates)].join(" to ");
  const crmStatus = clean(row.status).toLowerCase();
  return {
    id: "crm:" + row.inquiry_id, crm_inquiry_id: row.inquiry_id, crm_projection: true,
    reference: row.source_type === "amazon_referral" && REF.test(clean(row.source_record_id))
      ? clean(row.source_record_id) : row.inquiry_id,
    source_id: clean(row.source_record_id) || row.inquiry_id,
    brand: AMAZON_REFERRAL_BRAND,
    name: clean(row.full_name) || [row.first_name, row.last_name].filter(Boolean).join(" "),
    email: clean(row.email), phone: clean(row.phone_number || row.phone_raw),
    request: clean(row.message_questions || row.notes), travel_dates: clean(row.requested_date_text) || dateRange,
    guest_count: clean(row.guest_count), status: closedStatuses.has(crmStatus) ? "Closed" : crmStatus === "new" ? "New" : "Reviewing",
    outcome: "Unknown", channel: "website_form", owner: clean(row.assigned_to),
    next_followup: dateIn(row.followup_date)[0] || "",
    created_at: row.created_at, updated_at: row.updated_at,
  };
}

export async function amazonLinkSchema(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS ee_amazon_crm_links (
    lead_id TEXT PRIMARY KEY, crm_inquiry_id TEXT UNIQUE, lease_token TEXT, lease_until INTEGER NOT NULL DEFAULT 0
  )`).run();
}

export async function linkedCrmInquiry(db, leadId) {
  return (await db.prepare("SELECT crm_inquiry_id FROM ee_amazon_crm_links WHERE lead_id=?").bind(leadId).first())?.crm_inquiry_id || "";
}

export async function linkedReferral(db, inquiryId) {
  return (await db.prepare("SELECT lead_id FROM ee_amazon_crm_links WHERE crm_inquiry_id=?").bind(inquiryId).first())?.lead_id || "";
}

export async function amazonCrmProjections(db, env) {
  const [crm, links] = await Promise.all([
    listRecords(env, "list_inquiries"),
    db.prepare("SELECT crm_inquiry_id FROM ee_amazon_crm_links WHERE crm_inquiry_id IS NOT NULL").all(),
  ]);
  const linked = new Set(links.results.map(row => row.crm_inquiry_id));
  return crm.filter(row => visibleAmazonCrmLead(row) && !linked.has(clean(row.inquiry_id))).map(projectAmazonLead);
}

function matchesIdentity(referral, row) {
  return Boolean((email(referral.email) && email(referral.email) === email(row.email_normalized || row.email)) ||
    (phone(referral.phone).length >= 7 && phone(referral.phone) === phone(row.phone_normalized || row.phone_raw || row.phone_number)));
}

export function matchingCrmInquiry(referral, rows, proposedId) {
  const exact = rows.filter(row => isAmazonCrmLead(row) &&
    (row.inquiry_id === proposedId || clean(row.source_record_id).split("|").map(clean).includes(referral.reference)));
  if (exact.length > 1) throw Error("Multiple CRM records already use this reference.");
  if (exact.length === 1) return exact[0];
  const dates = dateIn(referral.travel_dates);
  const identity = rows.filter(row => visibleAmazonCrmLead(row) && matchesIdentity(referral, row));
  if (!dates.length && identity.length) throw Error("A CRM record already matches this guest. Enter the travel dates before linking.");
  const sameTrip = identity.filter(row => dates[0] === startDate(row) && (dates[1] || dates[0]) === endDate(row));
  if (sameTrip.length > 1) throw Error("Multiple Amazon CRM inquiries match these dates.");
  return sameTrip[0] || null;
}

export function referralCrmRecord(referral, inquiryId, guestId) {
  const name = clean(referral.name);
  const [first, ...rest] = name.split(/\s+/);
  const dates = dateIn(referral.travel_dates);
  return {
    inquiry_id: inquiryId, guest_id: guestId,
    first_name: first, last_name: rest.join(" "), full_name: name,
    email: clean(referral.email), email_normalized: email(referral.email),
    phone_number: clean(referral.phone), phone_raw: clean(referral.phone), phone_normalized: phone(referral.phone),
    source_type: "amazon_referral", source_tab: "amazon_referral", source_record_id: referral.reference,
    source_page: "https://experiencetheamazon.com/contact/", marketing_brand_id: AMAZON_BRAND, billing_brand_id: "mbw",
    requested_date: dates[0] || "", requested_date_start: dates[0] || "", requested_date_end: dates[1] || dates[0] || "",
    requested_date_text: clean(referral.travel_dates), guest_count: clean(referral.guest_count),
    guest_count_text: clean(referral.guest_count), notes: clean(referral.request), message_questions: clean(referral.request),
    internal_notes: "Linked from Guest Referrals · " + referral.reference,
    tour_type: "Amazon trip inquiry", tour_category: "Amazon trip inquiry", interest_category: "Amazon trip inquiry",
    service_type: "Custom", record_type: "guest", status: "new", quote_status: "not_sent", payment_status: "unpaid",
    availability_status: "pending", grouping_status: "unmatched",
    created_at: clean(referral.created_at) || new Date().toISOString(), updated_at: new Date().toISOString(),
  };
}

export async function linkAmazonReferral(db, env, id, actor) {
  const saved = await db.prepare("SELECT * FROM ee_referral_leads WHERE id=?").bind(id).first();
  if (!saved) throw Error("Inquiry not found.");
  const referral = decodeLead(saved);
  if (referral.brand !== AMAZON_REFERRAL_BRAND || !REF.test(clean(referral.reference)) ||
      !clean(referral.reference).startsWith("ETA-")) throw Error("Only Experience The Amazon inquiries can be linked here.");
  if (!clean(referral.name) || !(clean(referral.email) || clean(referral.phone))) throw Error("Add a name and contact method before linking.");
  const currentLink = await linkedCrmInquiry(db, id);
  if (currentLink) return currentLink;

  const token = crypto.randomUUID();
  const now = Date.now();
  const claim = await db.prepare(`INSERT INTO ee_amazon_crm_links (lead_id,lease_token,lease_until) VALUES (?,?,?)
    ON CONFLICT(lead_id) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until
    WHERE crm_inquiry_id IS NULL AND lease_until<? RETURNING lead_id`).bind(id, token, now + 120000, now).first();
  if (!claim) throw Error("This inquiry is already being linked. Refresh shortly.");
  try {
    const rows = await listRecords(env, "list_inquiries");
    const proposed = "INQ-" + referral.reference;
    let target = matchingCrmInquiry(referral, rows, proposed);
    if (!target) {
      const existing = rows.find(row => matchesIdentity(referral, row) && clean(row.guest_id));
      const guestId = existing?.guest_id || "G-" + referral.reference;
      const record = referralCrmRecord(referral, proposed, guestId);
      // Use the same verified write as Guest CRM. Both the request and inquiry
      // identifiers stay stable even when an upstream write times out.
      const result = await saveVerifiedInquiry({
        action: existing ? "create_returning_inquiry" : "create_guest_and_inquiry",
        request_id: referral.reference.slice(4), record,
        guest_row: {
          guest_id: guestId, first_name: record.first_name, last_name: record.last_name, full_name: record.full_name,
          phone_number: record.phone_number, phone_raw: record.phone_raw, phone_normalized: record.phone_normalized,
          email: record.email, guest_email: record.email, status: "active", guest_type: "Amazon trip inquiry",
          total_inquiries: "1", total_confirmed_bookings: "0", created_at: record.created_at, updated_at: record.updated_at,
        },
      }, env, { protectedGateway: true });
      const verified = await result.json();
      target = verified.record;
      if (!result.ok || target?.inquiry_id !== proposed || !isAmazonCrmLead(target)) {
        const status = Number.isInteger(verified.upstream_status) ? ` (gateway HTTP ${verified.upstream_status})` : "";
        throw Error(`The CRM save has not been verified${status}. Refresh before retrying.`);
      }
    }
    const linked = await db.prepare("UPDATE ee_amazon_crm_links SET crm_inquiry_id=?,lease_token=NULL,lease_until=0 WHERE lead_id=? AND lease_token=?")
      .bind(target.inquiry_id, id, token).run();
    if (!linked.meta.changes) throw Error("The link changed. Refresh the inquiry.");
    await activity(db, id, actor, "crm_linked", { inquiry_id: target.inquiry_id }).run();
    return target.inquiry_id;
  } finally {
    await db.prepare("UPDATE ee_amazon_crm_links SET lease_token=NULL,lease_until=0 WHERE lead_id=? AND lease_token=? AND crm_inquiry_id IS NULL")
      .bind(id, token).run();
  }
}
