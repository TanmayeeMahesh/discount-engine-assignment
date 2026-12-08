/**
 * nlRule.js
 *
 * Natural-language rule adapter. The LLM (via /api/parse-rule) only reads the
 * user's sentence; everything here decides whether what it read can become a rule.
 * Gates, in order:
 *   1. Grounding: every number the model returned must appear in the user's text.
 *   2. Name guard: a brand/platform must be a known name or appear in the text.
 *   3. Missing fields: stackable defaults to No; one other missing field is asked
 *      for on the card; two or more make the text unresolvable.
 *   4. validateRule(): the same validator the CSV path uses.
 *   5. Duplicate check against the active rules.
 * The engine never knows a rule came from text.
 */

import { nameKey, ruleMatchesItem } from '../engine/discountEngine.js'
import { validateRule } from '../engine/validation.js'
import { formatRupees, toPaise } from '../engine/money.js'

export const FIELD_LABELS = {
  scope: 'who the offer is for (a brand, a platform or the whole cart)',
  appliesTo: 'brand or platform',
  type: 'discount type (percentage or flat)',
  value: 'discount amount',
  minCartValue: 'minimum cart value',
}

// Same limits as api/parse-rule.js (a test keeps them equal); checked here so a
// bad length never costs a network call.
export const TEXT_MIN = 3
export const TEXT_MAX = 300
const MAX_NAMES = 50

/** Brand and platform names the parser may map loose wording onto. */
export function knownNamesFrom(cart, rules) {
  const brands = new Set(cart.map((i) => i.brand))
  const platforms = new Set(cart.map((i) => i.platform))
  for (const r of rules) {
    if (r.scope === 'brand') brands.add(r.appliesTo)
    if (r.scope === 'platform') platforms.add(r.appliesTo)
  }
  return { brands: [...brands].slice(0, MAX_NAMES), platforms: [...platforms].slice(0, MAX_NAMES) }
}

/** Every number written in the text: "Rs.5,000" -> 5000, "20%" -> 20, "5k" -> 5000. */
export function numbersInText(text) {
  const numbers = []
  for (const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/gi)) {
    const n = Number(m[1].replace(/,/g, ''))
    if (Number.isFinite(n)) numbers.push(m[2] ? n * 1000 : n)
  }
  return numbers
}

const appearsIn = (numbers, n) => numbers.some((x) => Math.abs(x - n) < 1e-9)

/**
 * Returns { name } (possibly null) or { invented }.
 * A corrected name is accepted only if it is a known name; a name not in the
 * known lists is accepted only if the user actually typed it.
 */
function resolveAppliesTo(extraction, text, { brands, platforms }) {
  const known = [...brands, ...platforms]
  const findKnown = (name) => known.find((k) => nameKey(k) === nameKey(name))
  const { applies_to_resolved: resolved, applies_to_as_written: asWritten } = extraction

  if (resolved && findKnown(resolved)) return { name: findKnown(resolved) }
  if (asWritten && nameKey(asWritten) && nameKey(text).includes(nameKey(asWritten))) {
    return { name: findKnown(asWritten) ?? asWritten.trim() }
  }
  if (asWritten || resolved) return { invented: asWritten || resolved }
  return { name: null }
}

function missingFields(draft) {
  const missing = []
  if (!draft.scope) {
    missing.push('scope')
    if (!draft.appliesTo && draft.minCartValue === null) missing.push('appliesTo')
  } else if (draft.scope === 'cart') {
    if (draft.minCartValue === null) missing.push('minCartValue')
  } else if (!draft.appliesTo) {
    missing.push('appliesTo')
  }
  if (!draft.type) missing.push('type')
  if (draft.value === null) missing.push('value')
  return missing
}

function unresolvableMessage(missing) {
  const list = missing.map((f) => FIELD_LABELS[f]).join(', ')
  return `Your text doesn't say the ${list}. Please be more specific, for example "10% off if cart value is more than Rs.5,000" or "Rs.100 off all Flipkart items".`
}

/**
 * Applies gates 1-3 to the parser's extraction.
 * Returns one of:
 *   { kind: 'rejected', message }
 *   { kind: 'unresolvable', missing, message }
 *   { kind: 'draft', draft, missing: [] | [field], stackableStated }
 */
export function reviewExtraction(extraction, text, knownNames) {
  const numbers = numbersInText(text)
  for (const [field, label] of [['value', 'the discount'], ['min_cart_value', 'the minimum cart value']]) {
    const n = extraction[field]
    if (n !== null && !appearsIn(numbers, n)) {
      return { kind: 'rejected', message: `The parser read ${label} as ${n}, but your text doesn't mention ${n}. Please rephrase.` }
    }
  }

  const scope = extraction.scope
  if ((scope === 'brand' || scope === 'platform') && extraction.min_cart_value !== null) {
    return {
      kind: 'rejected',
      message: 'A brand or platform offer with a minimum cart value isn\'t supported. Write it either as an offer on a brand or platform, or as a cart offer.',
    }
  }

  let appliesTo = null
  if (scope !== 'cart') {
    const resolved = resolveAppliesTo(extraction, text, knownNames)
    if (resolved.invented) {
      return { kind: 'rejected', message: `The parser named "${resolved.invented}", which isn't in your text or in the cart. Please rephrase.` }
    }
    appliesTo = resolved.name
  }

  const draft = {
    scope,
    appliesTo,
    type: extraction.type,
    value: extraction.value,
    minCartValue: scope === 'brand' || scope === 'platform' ? null : extraction.min_cart_value,
    stackable: extraction.stackable ?? false,
  }
  const missing = missingFields(draft)
  if (missing.length >= 2) return { kind: 'unresolvable', missing, message: unresolvableMessage(missing) }
  return { kind: 'draft', draft, missing, stackableStated: extraction.stackable !== null }
}

/** Gate 4: turns a draft (plus the one field the user filled in, if any) into a validated rule. */
export function buildRule(draft, ruleId, filled = {}) {
  const raw = { ...draft, ...filled, ruleId }
  if (raw.scope === 'cart') raw.appliesTo = ''
  else raw.minCartValue = null
  return validateRule(raw)
}

/** Gate 5: an identical active rule, or undefined. */
export function findDuplicate(rule, rules) {
  return rules.find(
    (r) =>
      r.scope === rule.scope &&
      nameKey(r.appliesTo) === nameKey(rule.appliesTo) &&
      r.type === rule.type &&
      r.value === rule.value &&
      r.stackable === rule.stackable &&
      (r.minCartValue ?? null) === (rule.minCartValue ?? null),
  )
}

/** Next free ID: highest RULE-NN number + 1, two digits. */
export function nextRuleId(rules) {
  const highest = rules.reduce((max, r) => {
    const m = /^RULE-(\d+)$/i.exec(r.ruleId)
    return m ? Math.max(max, Number(m[1])) : max
  }, 0)
  return `RULE-${String(highest + 1).padStart(2, '0')}`
}

/** Items in the cart a brand/platform rule would match; null for cart rules. */
export function matchCount(rule, cart) {
  if (rule.scope === 'cart') return null
  return cart.filter((item) => ruleMatchesItem(item, rule)).length
}

// ── Card text ────────────────────────────────────────────────────

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '—')
const money = (v) => (v === null || v === undefined ? '—' : formatRupees(toPaise(v)))
const amount = (rule) => {
  if (rule.value === null || rule.value === undefined) return '—'
  return rule.type === 'percentage' ? `${rule.value}%` : money(rule.value)
}

/** The brief's confirmation format: "scope: Brand · applies to: Natura Casa · type: Percentage · value: 20% · stackable: Yes". */
export function describeRule(rule) {
  const parts = [`scope: ${cap(rule.scope)}`]
  if (rule.scope !== 'cart') parts.push(`applies to: ${rule.appliesTo || '—'}`)
  parts.push(`type: ${cap(rule.type)}`, `value: ${amount(rule)}`)
  if (rule.scope === 'cart') parts.push(`min cart value: ${money(rule.minCartValue)}`)
  parts.push(`stackable: ${rule.stackable ? 'Yes' : 'No'}`)
  return parts.join(' · ')
}

/** One plain sentence: "Natura Casa products: 20% off, stacks with other offers". */
export function summariseRule(rule) {
  const off = rule.type === 'percentage' ? `${rule.value}% off` : `${money(rule.value)} off`
  const who =
    rule.scope === 'brand' ? `${rule.appliesTo} products`
      : rule.scope === 'platform' ? `Everything on ${rule.appliesTo}`
        : `Carts of ${money(rule.minCartValue)} or more`
  return `${who}: ${off}, ${rule.stackable ? 'stacks with other offers' : "doesn't stack with other offers"}`
}

// ── Network ──────────────────────────────────────────────────────

const CLIENT_TIMEOUT_MS = 20000

/** Calls /api/parse-rule. Returns { ok: true, extraction } or { ok: false, message }; never throws. */
export async function requestRuleExtraction(text, knownNames, fetchImpl = fetch) {
  let response
  try {
    response = await fetchImpl('/api/parse-rule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, knownNames }),
      signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
    })
  } catch (err) {
    if (err?.name === 'TimeoutError') return { ok: false, message: 'The rule parser took too long. Please try again.' }
    return { ok: false, message: "Couldn't reach the rule parser. Check your connection and try again." }
  }
  let json
  try {
    json = await response.json()
  } catch {
    return { ok: false, message: `The rule parser isn't responding properly (status ${response.status}). Please try again.` }
  }
  if (!json?.ok) return { ok: false, message: json?.message || 'The rule parser failed. Please try again.' }
  return { ok: true, extraction: json.extraction }
}
