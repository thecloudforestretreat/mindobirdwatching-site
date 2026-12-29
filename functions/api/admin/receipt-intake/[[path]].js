import { configuredRole, verifyIdentity } from "../../../_middleware.js";

const admin = "https://admin.mindobirdwatching.com";
const staging = "https://departure-qa.mindobirdwatching.com";
const base = "/api/admin/receipt-intake";
const reads = new Set(["", "receipts", "receipts.mjs", "receipts.css"]);
const receiptRead = /^receipts\/\d{6,14}\/(download|posting-check)$/;
const receiptWrite = /^receipts\/\d{6,14}\/(review|approve)$/;

const reply = (status, error) => Response.json({ error }, {
  status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
});

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (url.origin !== admin) return reply(403, "Open Receipt Intake through MBW Admin.");
  const method = request.method;
  const path = url.pathname.slice(base.length + 1);
  const read = method === "GET" && (reads.has(path) || receiptRead.test(path));
  const write = method === "POST" && (path === "receipts" || receiptWrite.test(path));
  if (!read && !write) return reply(404, "Receipt Intake route not found.");
  if (write && (request.headers.get("Origin") !== admin || request.headers.get("X-MBW-Review") !== "receipt-intake")) {
    return reply(403, "Open Receipt Intake through MBW Admin.");
  }
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  let email;
  try { email = await verifyIdentity(assertion); }
  catch { return reply(401, "Sign in through MBW Admin."); }
  if (!["owner", "agent"].includes(configuredRole(env, email))) return reply(403, "Staff access required.");
  if (url.pathname === base) return new Response(null, { status: 308, headers: { Location: base + "/" } });

  const headers = { "X-MBW-Admin-Assertion": assertion };
  if (write) Object.assign(headers, { Origin: admin, "X-MBW-Review": "receipt-intake",
    "Content-Type": request.headers.get("Content-Type") || "application/octet-stream" });
  try {
    const response = await fetch(staging + "/admin/accounting/" + path, {
      method, headers, body: write ? request.body : undefined, redirect: "error", signal: AbortSignal.timeout(60000),
    });
    if (response.status === 401 || response.status === 403) return reply(502, "Receipt staging could not verify the Admin session.");
    const safe = new Headers({
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    });
    for (const name of ["content-type", "content-disposition", "content-security-policy", "cross-origin-resource-policy"]) {
      const value = response.headers.get(name);
      if (value) safe.set(name, value);
    }
    return new Response(response.body, { status: response.status, headers: safe });
  } catch {
    return reply(502, "Receipt staging is temporarily unavailable.");
  }
}
