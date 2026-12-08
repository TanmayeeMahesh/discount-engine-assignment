// Kept outside api/ on purpose: Vercel turns every file in api/ into a function.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { handleParseRule } from '../../api/parse-rule.js'

const ENV = { LLM_API_KEY: 'sk-test-secret' }
const BODY = { text: 'Rs.100 flat discount on all Flipkart items', knownNames: { brands: ['Natura Casa'], platforms: ['Flipkart'] } }
const EXTRACTION = {
  scope: 'platform', applies_to_as_written: 'Flipkart', applies_to_resolved: 'Flipkart',
  type: 'flat', value: 100, min_cart_value: null, stackable: null,
}

/** A fake chat completion from the provider (OpenAI-compatible format). */
const openai = (choice, { ok = true, status = 200 } = {}) =>
  vi.fn(async () => ({ ok, status, json: async () => ({ choices: [choice] }) }))
const completion = (content) => ({ finish_reason: 'stop', message: { content, refusal: null } })

const call = (overrides = {}) => handleParseRule({ method: 'POST', body: BODY, env: ENV, fetchImpl: openai(completion(JSON.stringify(EXTRACTION))), ...overrides })

describe('request checks', () => {
  it('rejects anything but POST', async () => {
    expect((await call({ method: 'GET' })).status).toBe(405)
  })

  it('rejects text that is too short or too long', async () => {
    expect((await call({ body: { text: 'hi' } })).status).toBe(400)
    expect((await call({ body: { text: 'x'.repeat(301) } })).status).toBe(400)
  })

  it('rejects a body that is not JSON', async () => {
    expect((await call({ body: 'not json' })).json.code).toBe('bad_request')
  })

  it('accepts a JSON string body (as the dev server sends it)', async () => {
    expect((await call({ body: JSON.stringify(BODY) })).status).toBe(200)
  })

  it('reports a missing key without calling the provider', async () => {
    const fetchImpl = openai(completion('{}'))
    const result = await call({ env: {}, fetchImpl })
    expect(result).toMatchObject({ status: 500, json: { ok: false, code: 'not_configured' } })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('the provider call', () => {
  it('returns the extraction and never echoes the key', async () => {
    const result = await call()
    expect(result).toEqual({ status: 200, json: { ok: true, extraction: EXTRACTION } })
    expect(JSON.stringify(result)).not.toContain('sk-test-secret')
  })

  it('sends a strict schema to Groq by default, with the key only in the header', async () => {
    const fetchImpl = openai(completion(JSON.stringify(EXTRACTION)))
    await call({ fetchImpl })
    const [url, init] = fetchImpl.mock.calls[0]
    const sent = JSON.parse(init.body)
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer sk-test-secret')
    expect(sent.model).toBe('openai/gpt-oss-20b')
    expect(sent.response_format.json_schema.strict).toBe(true)
    expect(init.body).not.toContain('sk-test-secret')
  })

  it('switches provider and model from env, with no code change', async () => {
    const fetchImpl = openai(completion(JSON.stringify(EXTRACTION)))
    await call({ env: { ...ENV, LLM_BASE_URL: 'https://api.openai.com/v1/', LLM_MODEL: 'other-model' }, fetchImpl })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/chat/completions')
    expect(JSON.parse(init.body).model).toBe('other-model')
  })
})

describe('LLM failure modes', () => {
  // Upstream errors are logged for the owner; keep test output clean.
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it('a refusal', async () => {
    const result = await call({ fetchImpl: openai({ finish_reason: 'stop', message: { content: null, refusal: 'No.' } }) })
    expect(result).toMatchObject({ status: 422, json: { code: 'refused' } })
  })

  it('a cut-off answer is never parsed', async () => {
    const result = await call({ fetchImpl: openai({ finish_reason: 'length', message: { content: '{"scope":"brand"' } }) })
    expect(result.json.code).toBe('truncated')
  })

  it('unreadable JSON', async () => {
    expect((await call({ fetchImpl: openai(completion('not json')) })).json.code).toBe('invalid_output')
  })

  it('JSON missing schema fields', async () => {
    expect((await call({ fetchImpl: openai(completion('{"scope":"brand"}')) })).json.code).toBe('invalid_output')
  })

  it('a provider error status, without passing its body on', async () => {
    const result = await call({ fetchImpl: openai(completion(''), { ok: false, status: 500 }) })
    expect(result).toMatchObject({ status: 502, json: { code: 'upstream' } })
  })

  it('a rejected key says so instead of "try again"', async () => {
    const result = await call({ fetchImpl: openai(completion(''), { ok: false, status: 401 }) })
    expect(result).toMatchObject({ status: 503, json: { code: 'bad_key' } })
  })

  it('an account with no credit', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false, status: 429, json: async () => ({ error: { code: 'insufficient_quota', message: 'billing details for org-123' } }),
    }))
    const result = await call({ fetchImpl })
    expect(result).toMatchObject({ status: 503, json: { code: 'quota' } })
    expect(JSON.stringify(result)).not.toContain('org-123')
  })

  it('recognises no credit when the provider puts it in the error type', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: { type: 'insufficient_quota', code: null } }) }))
    expect((await call({ fetchImpl })).json.code).toBe('quota')
  })

  it('too many requests', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'rate_limit_exceeded' } }) }))
    expect((await call({ fetchImpl })).json.code).toBe('rate_limited')
  })

  it('a timeout', async () => {
    const fetchImpl = vi.fn(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }) })
    expect((await call({ fetchImpl })).json.code).toBe('timeout')
  })

  it('a network failure', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed') })
    expect((await call({ fetchImpl })).json.code).toBe('upstream')
  })
})
