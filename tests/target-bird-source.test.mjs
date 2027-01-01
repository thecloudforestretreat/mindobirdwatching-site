import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequestPost } from '../functions/api/target-bird-tour-builder/index.js'

for (const [language, path] of [
  ['en', '/tours/target-bird-tour-builder/'],
  ['es', '/es/tours/constructor-tour-aves-objetivo/']
]) {
  const page = 'https://mindobirdwatching.com' + path
  const tagged = page + '?utm_source=newsletter&utm_campaign=january'
  for (const [consent, provided, expected] of [
    ['accepted', tagged + '&other=private#request', tagged],
    ['accepted', 'https://example.org/?utm_source=external', page],
    ['accepted', 'https://[invalid', page],
    ['accepted', page + '?utm_source=someone%40example.org', page],
    ['rejected', tagged, page],
    ['unknown', tagged, page],
    ['', tagged, page]
  ]) {
    test(language + ' builder forwards a safe source with ' + (consent || 'missing') + ' consent and ' + provided.slice(-15), async t => {
      const form = new FormData()
      for (const [key, value] of Object.entries({
        preferred_language: language, selected_species_codes: 'lowumb1',
        first_name: 'QA', last_name: 'Local', visitor_email: 'qa@example.invalid',
        source_page: provided, 'cf-turnstile-response': 'unit-test'
      })) form.set(key, value)
      if (consent) form.set('consent_status', consent)
      const sent = []
      t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return Response.json({success:true})
        assert.equal(url, 'https://example.invalid/qa')
        sent.push(JSON.parse(options.body))
        return Response.json({ok:true})
      })
      const request = new Request(page + 'api', {method:'POST', body:form})
      const reply = await onRequestPost({ request, env: {
        TURNSTILE_SECRET_KEY:'test', N8N_TARGET_BIRD_WEBHOOK_URL:'https://example.invalid/qa'
      }})
      assert.equal(reply.status,200)
      assert.equal(sent.length,1)
      assert.equal(sent[0].source_page,expected)
      assert.equal(sent[0].preferred_language,language)
      assert.deepEqual(sent[0].speciesCodes,['lowumb1'])
    })
  }
}
