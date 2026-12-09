/**
 * RuleComposer.jsx
 *
 * Text box for a rule in plain English, then a confirmation card.
 * A pending rule lives only in this component's state, so it can never affect
 * prices until the user confirms it. The card is recomputed from the current
 * cart and rules on every render, so its rule ID, match count and duplicate
 * check stay correct if the cart changes while it is open.
 */

import { useState } from 'react'
import {
  FIELD_LABELS, TEXT_MAX, TEXT_MIN, buildRule, describeRule, findDuplicate, knownNamesFrom, matchCount,
  nextRuleId, requestRuleExtraction, reviewExtraction, summariseRule,
} from '../adapters/nlRule.js'

const NAVY = '#131A48'
const ORANGE = '#FF5800'

// The brief's examples, including the vague one, so a reviewer can try each in one click.
const EXAMPLES = [
  '20% off for Natura Casa brand, stackable with other offers',
  'Rs.100 flat discount on all Flipkart items',
  '10% off if cart value is more than Rs.5,000',
  'Give a discount for big orders',
]

const S = {
  textarea: { width: '100%', boxSizing: 'border-box', minHeight: 56, padding: '0.6rem', border: '1px solid #CECECE', borderRadius: 4, fontFamily: 'Arial, sans-serif', fontSize: 13, color: NAVY, resize: 'vertical' },
  row: { display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem' },
  hint: { fontSize: 11, color: '#888' },
  btn: { background: ORANGE, color: '#fff', border: 'none', borderRadius: 4, padding: '0.5rem 1.2rem', fontSize: 12, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.04em', textTransform: 'uppercase' },
  btnOff: { background: '#CECECE', color: '#fff', border: 'none', borderRadius: 4, padding: '0.5rem 1.2rem', fontSize: 12, fontWeight: 700, cursor: 'not-allowed', letterSpacing: '0.04em', textTransform: 'uppercase' },
  btnGhost: { background: '#fff', color: NAVY, border: '1px solid #CECECE', borderRadius: 4, padding: '0.5rem 1.2rem', fontSize: 12, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.04em', textTransform: 'uppercase' },
  problem: { background: '#fff4ec', border: '1px solid #f3c7a8', borderLeft: `3px solid ${ORANGE}`, borderRadius: 4, padding: '0.6rem 0.9rem', marginTop: '0.75rem', fontSize: 12, color: '#7a2e00' },
  card: { border: `1px solid ${NAVY}`, borderRadius: 6, padding: '0.9rem 1rem', marginTop: '0.75rem', background: '#fafbff' },
  cardTitle: { fontSize: 13, fontWeight: 700, color: NAVY },
  cardId: { fontSize: 11, fontWeight: 400, color: '#888', marginLeft: 6 },
  examples: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: '0.5rem' },
  summary: { fontSize: 15, fontWeight: 700, color: NAVY, marginTop: 4 },
  fields: { fontSize: 12, color: NAVY, marginTop: 6 },
  note: { fontSize: 12, color: NAVY, marginTop: 8 },
  field: { marginTop: 8, fontSize: 12, color: NAVY },
  input: { marginLeft: 8, padding: '0.3rem 0.4rem', border: `1px solid ${ORANGE}`, borderRadius: 4, fontSize: 12, color: NAVY },
  errors: { fontSize: 12, color: '#8a1a1a', marginTop: 8 },
}

/** Input for the one field the text didn't state. */
function MissingFieldInput({ field, value, onChange, knownNames }) {
  const label = `Your text doesn't say the ${FIELD_LABELS[field]}:`
  if (field === 'scope' || field === 'type') {
    const options = field === 'scope' ? ['brand', 'platform', 'cart'] : ['percentage', 'flat']
    return (
      <div style={S.field}>
        {label}
        <select style={S.input} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {options.map((o) => <option key={o} value={o}>{o.charAt(0).toUpperCase() + o.slice(1)}</option>)}
        </select>
      </div>
    )
  }
  const names = [...knownNames.brands, ...knownNames.platforms]
  return (
    <div style={S.field}>
      {label}
      <input
        style={S.input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        list={field === 'appliesTo' ? 'known-names' : undefined}
        placeholder={field === 'appliesTo' ? 'e.g. Natura Casa' : 'e.g. 5000'}
      />
      {field === 'appliesTo' && (
        <datalist id="known-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      )}
    </div>
  )
}

function ConfirmationCard({ review, rules, cart, knownNames, onConfirm, onDiscard }) {
  const [fieldValue, setFieldValue] = useState('')
  const [stackable, setStackable] = useState(review.draft.stackable)

  const missingField = review.missing[0]
  const awaitingInput = Boolean(missingField) && fieldValue.trim() === ''
  const ruleId = nextRuleId(rules)
  const built = buildRule(review.draft, ruleId, { ...(missingField ? { [missingField]: fieldValue } : {}), stackable })
  const rule = built.ok ? built.value : { ...review.draft, stackable }
  const duplicate = built.ok ? findDuplicate(built.value, rules) : undefined
  const matches = built.ok ? matchCount(built.value, cart) : null
  const canConfirm = built.ok && !duplicate

  return (
    <div style={S.card}>
      <div style={S.cardTitle}>Please check this rule before adding it<span style={S.cardId}>{ruleId}</span></div>
      {built.ok && <div style={S.summary}>{summariseRule(rule)}</div>}
      <div style={S.fields}>{describeRule(rule)}</div>

      {missingField && (
        <MissingFieldInput field={missingField} value={fieldValue} onChange={setFieldValue} knownNames={knownNames} />
      )}

      {!review.stackableStated && (
        <div style={S.note}>
          Stackable: not stated in your text, so it defaults to No.
          <select style={S.input} value={stackable ? 'yes' : 'no'} onChange={(e) => setStackable(e.target.value === 'yes')}>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </div>
      )}

      {matches !== null && (
        <div style={S.note}>Matches {matches} item{matches === 1 ? '' : 's'} in this cart</div>
      )}
      {!built.ok && !awaitingInput && <div style={S.errors}>{built.errors.join('; ')}</div>}
      {duplicate && <div style={S.errors}>Already active as {duplicate.ruleId}.</div>}

      <div style={S.row}>
        <button style={canConfirm ? S.btn : S.btnOff} disabled={!canConfirm} onClick={() => onConfirm(built.value)}>
          Add rule
        </button>
        <button style={S.btnGhost} onClick={onDiscard}>Discard</button>
      </div>
    </div>
  )
}

export default function RuleComposer({ rules, cart, onAdd }) {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState(null)
  const [review, setReview] = useState(null)

  const knownNames = knownNamesFrom(cart, rules)
  const trimmed = text.trim()
  const canParse = !loading && trimmed.length >= TEXT_MIN && trimmed.length <= TEXT_MAX

  async function handleParse() {
    setLoading(true)
    setProblem(null)
    setReview(null)
    const response = await requestRuleExtraction(trimmed, knownNames)
    setLoading(false)
    if (!response.ok) {
      setProblem(response.message)
      return
    }
    const result = reviewExtraction(response.extraction, trimmed, knownNames)
    if (result.kind === 'draft') setReview(result)
    else setProblem(result.message)
  }

  function handleConfirm(rule) {
    onAdd(rule)
    setReview(null)
    setText('')
  }

  function fillExample(example) {
    setText(example)
    setProblem(null)
    setReview(null)
  }

  return (
    <div>
      <div style={S.examples}>
        <span style={S.hint}>Try an example:</span>
        {EXAMPLES.map((example) => (
          <button key={example} className="example-chip" onClick={() => fillExample(example)}>{example}</button>
        ))}
      </div>
      <textarea
        style={S.textarea}
        value={text}
        maxLength={TEXT_MAX}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. 15% off all Amazon India items"
      />
      <div style={S.row}>
        <button style={canParse ? S.btn : S.btnOff} disabled={!canParse} onClick={handleParse}>
          {loading ? 'Reading…' : 'Preview rule'}
        </button>
        <span style={S.hint}>{trimmed.length}/{TEXT_MAX} characters</span>
      </div>
      {problem && <div style={S.problem}>{problem}</div>}
      {review && (
        <ConfirmationCard
          review={review}
          rules={rules}
          cart={cart}
          knownNames={knownNames}
          onConfirm={handleConfirm}
          onDiscard={() => setReview(null)}
        />
      )}
    </div>
  )
}
