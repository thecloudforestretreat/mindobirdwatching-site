import { createLead, REF, schema } from '../functions/lib/ee-referrals.mjs';

// Deploy with workers.dev and preview URLs disabled. Only the Amazon Pages service calls this Worker.
export default {
  async fetch(request, env) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/inquiries') {
      return new Response(null, { status: 404 });
    }
    try {
      const { reference, name, email, phone, request: message, travel_dates, guest_count, language, country, attribution } = await request.json();
      if (!REF.test(reference || '') || !reference.startsWith('ETA-') ||
          !name || !email || !['en', 'es'].includes(language)) {
        return Response.json({ ok: false }, { status: 400 });
      }
      await schema(env.EE_REFERRALS_DB);
      const result = await createLead(env.EE_REFERRALS_DB, {
        reference, name, email, phone, request: message, travel_dates, guest_count, language,
        notes: 'Country preference: ' + country + '. Consent: inquiry response only.',
        channel: 'website_form', brand: 'experience_the_amazon'
      }, 'amazon_form', 'amazon-form:' + reference, attribution);
      return Response.json({ ok: true, reference: result.record.reference, created: result.created, attribution: result.record.attribution });
    } catch {
      return Response.json({ ok: false }, { status: 503 });
    }
  }
};
