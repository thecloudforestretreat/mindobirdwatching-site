import { configuredRole, verifyIdentity } from "../../../_middleware.js";

const adminOrigin = "https://admin.mindobirdwatching.com";
const route = "/api/admin/receipt-intake";
const receiptIntake = "https://departure-qa.mindobirdwatching.com/admin/accounting/";
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (url.origin !== adminOrigin) {
    return Response.json({ error: "Open Receipt Intake through MBW Admin." }, { status: 403, headers });
  }
  if (request.method !== "GET" || ![route, route + "/"].includes(url.pathname)) {
    return Response.json({ error: "Receipt Intake route not found." }, { status: 404, headers });
  }

  let email;
  try {
    email = await verifyIdentity(request.headers.get("Cf-Access-Jwt-Assertion"));
  } catch {
    return Response.json({ error: "Sign in through MBW Admin." }, { status: 401, headers });
  }
  if (!["owner", "agent"].includes(configuredRole(env, email))) {
    return Response.json({ error: "Staff access required." }, { status: 403, headers });
  }

  // Cloudflare Access applies the same staff policy at the receipt destination.
  return new Response(null, { status: 302, headers: { ...headers, Location: receiptIntake } });
}
