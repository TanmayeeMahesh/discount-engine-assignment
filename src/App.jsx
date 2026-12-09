/**
 * App.jsx
 *
 * Top-level component. Input adapters turn files into rules and cart items,
 * the reducer (state/appState.js) decides what becomes active, and prices are
 * derived from the active rules and cart on every render. There is no Calculate
 * step: any change to rules or cart re-prices the cart immediately.
 */

import { useMemo, useReducer, useState } from 'react'
import FileUploader from './components/FileUploader.jsx'
import DataTable from './components/DataTable.jsx'
import ErrorBanner from './components/ErrorBanner.jsx'
import OrderSummary from './components/OrderSummary.jsx'
import RuleComposer from './components/RuleComposer.jsx'
import { CART_ACCEPT, CART_FORMATS, readCartFile } from './adapters/index.js'
import { parseRulesCSV } from './engine/csvParser.js'
import { priceCart } from './engine/discountEngine.js'
import { formatRupees, toPaise } from './engine/money.js'
import { appReducer, initialState } from './state/appState.js'

const rs = (rupees) => formatRupees(toPaise(rupees))
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ── Styles ───────────────────────────────────────────────────────

const NAVY = '#131A48'
const MUTED = '#888'

const S = {
  page:    { minHeight: '100vh', background: '#f7f7f9', fontFamily: 'Arial, sans-serif' },
  header:  { background: NAVY, padding: '0.85rem 2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' },
  logoTxt: { fontFamily: 'Georgia, serif', fontSize: 17, fontWeight: 700, color: '#fff', letterSpacing: '-0.02em' },
  logoSpan:{ color: '#FF5800' },
  headerSub: { fontSize: 11, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.07em' },
  main:    { maxWidth: 960, margin: '0 auto', padding: '1.8rem 1.5rem' },
  section: { background: '#fff', border: '1px solid #CECECE', borderRadius: 6, padding: '1.2rem 1.4rem', marginBottom: '1.2rem' },
  sectionTitle: { fontFamily: 'Georgia, serif', fontWeight: 700, fontSize: 15, color: NAVY, paddingBottom: 6, borderBottom: '2px solid #FF5800', display: 'inline-block' },
  sectionHint: { fontSize: 12, color: MUTED, margin: '0.5rem 0 0.8rem' },
  count:   { fontSize: 11, color: MUTED, marginBottom: 4 },
  status:  { fontSize: 12, color: NAVY, marginTop: '0.5rem' },
  updated: { fontSize: 11, color: MUTED, marginBottom: '0.5rem' },
  empty:   { fontSize: 13, color: MUTED, fontStyle: 'italic' },
  sub:     { fontSize: 11, color: MUTED, marginTop: 2 },
  tag:     { display: 'inline-block', marginTop: 3, fontSize: 10, fontWeight: 700, color: '#a33d00', background: '#fff4ec', borderRadius: 10, padding: '1px 6px' },
}

// ── Column definitions ───────────────────────────────────────────

function RemoveButton({ label, onClick }) {
  return (
    <button className="remove-btn" onClick={onClick} title={label} aria-label={label}>✕</button>
  )
}

function rulesColumns(textRuleIds, onRemove) {
  return [
    {
      key: 'ruleId',
      label: 'Rule',
      render: (v) => (
        <>
          <div>{v}</div>
          {textRuleIds.includes(v) && <div style={S.tag}>added by typing</div>}
        </>
      ),
    },
    {
      key: 'offer',
      label: 'Offer',
      render: (_, r) => {
        const off = r.type === 'percentage' ? `${r.value}% off` : `${rs(r.value)} off`
        return `${r.scope === 'cart' ? 'Whole cart' : r.appliesTo} · ${off}`
      },
    },
    { key: 'condition', label: 'Condition', render: (_, r) => (r.scope === 'cart' ? `Cart total ≥ ${rs(r.minCartValue)}` : '—') },
    { key: 'stackable', label: 'Stackable', render: (v) => (v ? 'Yes' : 'No') },
    { key: 'remove', label: '', render: (_, r) => <RemoveButton label={`Remove rule ${r.ruleId}`} onClick={() => onRemove(r.ruleId)} /> },
  ]
}

function cartColumns(onRemove) {
  return [
    {
      key: 'product',
      label: 'Product',
      render: (v, item) => (
        <>
          <div>{v}</div>
          <div style={S.sub}>{item.brand} · {item.platform}</div>
        </>
      ),
    },
    { key: 'basePrice', label: 'Price', render: (v) => rs(v) },
    { key: 'remove', label: '', render: (_, item) => <RemoveButton label={`Remove ${item.product}`} onClick={() => onRemove(item.itemId)} /> },
  ]
}

// ── Small pieces ─────────────────────────────────────────────────

function Section({ title, hint, children }) {
  return (
    <div style={S.section}>
      <div style={S.sectionTitle}>{title}</div>
      <div style={S.sectionHint}>{hint}</div>
      {children}
    </div>
  )
}

/** Says what happened to the latest upload when it wasn't a clean load. */
function UploadStatus({ upload, what, hasPrevious }) {
  if (!upload || upload.errors.length === 0) return null
  const kept = hasPrevious ? ` Your previous ${what} ${what === 'rules' ? 'are' : 'is'} unchanged.` : ''
  const message = upload.keptPrevious
    ? `Nothing loaded from ${upload.fileName}.${kept}`
    : `Loaded ${upload.loaded} of ${upload.loaded + upload.errors.length} rows from ${upload.fileName} · ${upload.errors.length} skipped`
  return (
    <>
      <div style={S.status}>{message}</div>
      <ErrorBanner errors={upload.errors} />
    </>
  )
}

function formatTime(date) {
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })
}

// ── Component ────────────────────────────────────────────────────

export default function App() {
  const [state, dispatch] = useReducer(appReducer, initialState)
  const [cartBusy, setCartBusy] = useState(null)
  const { rules, cart, lastChange } = state

  const pricing = useMemo(() => (cart.length > 0 ? priceCart(cart, rules) : null), [cart, rules])

  async function handleRulesFile(file) {
    dispatch({ type: 'rulesLoaded', ...parseRulesCSV(await file.text()), fileName: file.name, at: new Date() })
  }

  async function handleCartFile(file) {
    setCartBusy(`Reading ${file.name}…`)
    const result = await readCartFile(file)
    setCartBusy(null)
    dispatch({ type: 'cartLoaded', ...result, fileName: file.name, at: new Date() })
  }

  const removeRule = (ruleId) => dispatch({ type: 'ruleRemoved', ruleId, at: new Date() })
  const removeItem = (itemId) => dispatch({ type: 'itemRemoved', itemId, at: new Date() })
  const addRule = (rule) => dispatch({ type: 'ruleAdded', rule, at: new Date() })

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div style={S.logoTxt}>O<span style={S.logoSpan}>pp</span>tra</div>
        <div style={S.headerSub}>Discount Engine</div>
      </div>

      <div style={S.main}>
        <div className="input-grid">
          <Section title="1. Discount rules" hint="The offers that are active now. Upload a CSV, or type a new rule in step 3.">
            <FileUploader
              label="Upload rules (CSV)"
              description="e.g. sample-data/rules.csv"
              accept=".csv"
              onFile={handleRulesFile}
              hasData={rules.length > 0}
              fileName={state.rulesSource}
            />
            <UploadStatus upload={state.rulesUpload} what="rules" hasPrevious={rules.length > 0} />
            {rules.length > 0 && (
              <div style={{ marginTop: '0.75rem' }}>
                <div style={S.count}>{plural(rules.length, 'rule')} active</div>
                <DataTable columns={rulesColumns(state.textRuleIds, removeRule)} rows={rules} />
              </div>
            )}
          </Section>

          <Section title="2. Cart" hint="The items the customer is buying.">
            <FileUploader
              label={`Upload cart (${CART_FORMATS})`}
              description="e.g. sample-data/cart.csv"
              accept={CART_ACCEPT}
              onFile={handleCartFile}
              hasData={cart.length > 0}
              fileName={state.cartSource}
              busyMessage={cartBusy}
            />
            <UploadStatus upload={state.cartUpload} what="cart" hasPrevious={cart.length > 0} />
            {cart.length > 0 && (
              <div style={{ marginTop: '0.75rem' }}>
                <div style={S.count}>{plural(cart.length, 'item')} in cart</div>
                <DataTable columns={cartColumns(removeItem)} rows={cart} />
              </div>
            )}
          </Section>
        </div>

        <Section
          title="3. Add a rule by typing it"
          hint="Describe a discount in plain English. You'll see what was understood, and nothing changes until you confirm."
        >
          <RuleComposer rules={rules} cart={cart} onAdd={addRule} />
        </Section>

        <Section title="4. Checkout preview" hint="What the customer sees and pays. It updates automatically when the rules or cart change.">
          {pricing ? (
            <>
              {lastChange && (
                <div style={S.updated}>Updated {formatTime(lastChange.at)} · {lastChange.reason}</div>
              )}
              <OrderSummary pricing={pricing} />
            </>
          ) : (
            <div style={S.empty}>Upload a cart in step 2 to see prices.</div>
          )}
        </Section>
      </div>
    </div>
  )
}
