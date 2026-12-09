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
const capitalise = (v) => v.charAt(0).toUpperCase() + v.slice(1)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ── Column definitions ───────────────────────────────────────────

function rulesColumns(onRemove) {
  return [
    { key: 'ruleId',    label: 'Rule ID' },
    { key: 'scope',     label: 'Scope',      render: capitalise },
    { key: 'appliesTo', label: 'Applies To', render: (v, row) => (row.scope === 'cart' ? 'Entire cart' : v) },
    { key: 'type',      label: 'Type',       render: capitalise },
    { key: 'value',     label: 'Value',      render: (v, row) => (row.type === 'percentage' ? `${v}% off` : `${rs(v)} off`) },
    { key: 'minCartValue', label: 'Condition', render: (v, row) => (row.scope === 'cart' ? `Cart total ≥ ${rs(v)}` : '—') },
    { key: 'stackable', label: 'Stackable',  render: (v) => (v ? 'Yes' : 'No') },
    {
      key: 'remove',
      label: '',
      render: (_, row) => (
        <button
          style={S.removeBtn}
          onClick={() => onRemove(row.ruleId)}
          title={`Remove ${row.ruleId}`}
          aria-label={`Remove ${row.ruleId}`}
        >
          ✕
        </button>
      ),
    },
  ]
}

const CART_COLUMNS = [
  { key: 'itemId',    label: 'Item' },
  { key: 'product',   label: 'Product' },
  { key: 'brand',     label: 'Brand' },
  { key: 'platform',  label: 'Platform' },
  { key: 'basePrice', label: 'Base Price', render: (v) => rs(v) },
]

// ── Styles ───────────────────────────────────────────────────────

const S = {
  page:    { minHeight: '100vh', background: '#f7f7f9', fontFamily: 'Arial, sans-serif' },
  header:  { background: '#131A48', padding: '0.85rem 2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  logoTxt: { fontFamily: 'Georgia, serif', fontSize: 17, fontWeight: 700, color: '#fff', letterSpacing: '-0.02em' },
  logoSpan:{ color: '#FF5800' },
  headerSub: { fontSize: 11, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.07em' },
  main:    { maxWidth: 960, margin: '0 auto', padding: '1.8rem 1.5rem' },
  section: { background: '#fff', border: '1px solid #CECECE', borderRadius: 6, padding: '1.2rem 1.4rem', marginBottom: '1.2rem' },
  sectionTitle: { fontFamily: 'Georgia, serif', fontWeight: 700, fontSize: 14, color: '#131A48', marginBottom: '0.7rem', paddingBottom: 6, borderBottom: '2px solid #FF5800', display: 'inline-block' },
  // minmax(0, 1fr) lets a wide table scroll inside its card instead of stretching the card.
  grid2:   { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '1rem' },
  count:   { fontSize: 11, color: '#888', marginBottom: 4 },
  status:  { fontSize: 12, color: '#131A48', marginTop: '0.5rem' },
  updated: { fontSize: 11, color: '#888', marginBottom: '0.5rem' },
  empty:   { fontSize: 13, color: '#888', fontStyle: 'italic' },
  removeBtn: { background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: 13, padding: '0 4px' },
}

// ── Small pieces ─────────────────────────────────────────────────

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

  function handleRemoveRule(ruleId) {
    dispatch({ type: 'ruleRemoved', ruleId, at: new Date() })
  }

  function handleAddRule(rule) {
    dispatch({ type: 'ruleAdded', rule, at: new Date() })
  }

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div style={S.logoTxt}>O<span style={S.logoSpan}>pp</span>tra</div>
        <div style={S.headerSub}>Discount Engine</div>
      </div>

      <div style={S.main}>
        <div style={S.grid2}>
          <div style={S.section}>
            <div style={S.sectionTitle}>Discount Rules</div>
            <FileUploader
              label="Upload rules (CSV)"
              description="Your discount rules file"
              accept=".csv"
              onFile={handleRulesFile}
              hasData={rules.length > 0}
              fileName={state.rulesSource}
            />
            <UploadStatus upload={state.rulesUpload} what="rules" hasPrevious={rules.length > 0} />
            {rules.length > 0 && (
              <div style={{ marginTop: '0.75rem' }}>
                <div style={S.count}>{plural(rules.length, 'rule')} active</div>
                <DataTable columns={rulesColumns(handleRemoveRule)} rows={rules} />
              </div>
            )}
          </div>

          <div style={S.section}>
            <div style={S.sectionTitle}>Cart Items</div>
            <FileUploader
              label={`Upload cart (${CART_FORMATS})`}
              description="Your cart file"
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
                <DataTable columns={CART_COLUMNS} rows={cart} />
              </div>
            )}
          </div>
        </div>

        <div style={S.section}>
          <div style={S.sectionTitle}>Add a Rule in Plain English</div>
          <RuleComposer rules={rules} cart={cart} onAdd={handleAddRule} />
        </div>

        <div style={S.section}>
          <div style={S.sectionTitle}>Order Summary</div>
          {pricing ? (
            <>
              {lastChange && (
                <div style={S.updated}>Updated {formatTime(lastChange.at)} · {lastChange.reason}</div>
              )}
              <OrderSummary pricing={pricing} />
            </>
          ) : (
            <div style={S.empty}>Upload a cart to see prices. They update automatically whenever the rules or cart change.</div>
          )}
        </div>
      </div>
    </div>
  )
}
