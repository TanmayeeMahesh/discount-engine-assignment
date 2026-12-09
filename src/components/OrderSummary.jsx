/**
 * OrderSummary.jsx
 *
 * Checkout-style view of a priced cart. Display only: every amount and label
 * comes from the engine's priceCart() result, so the explanation the customer
 * reads is always the one the engine actually applied.
 */

import { formatRupees, toPaise } from '../engine/money.js'

const rs = (rupees) => formatRupees(toPaise(rupees))

const GREEN = '#1e5c2c'
const NAVY = '#131A48'
const MUTED = '#888'

const S = {
  item: { display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.75rem 0', borderBottom: '1px solid #f0f0f0' },
  product: { fontWeight: 700, fontSize: 14, color: NAVY },
  meta: { fontSize: 11, color: MUTED, marginTop: 2 },
  offer: { fontSize: 12, color: NAVY, marginTop: 6 },
  noOffer: { fontSize: 12, color: MUTED, fontStyle: 'italic', marginTop: 6 },
  beaten: { fontSize: 11, color: MUTED, marginTop: 2 },
  prices: { textAlign: 'right', whiteSpace: 'nowrap' },
  base: { fontSize: 12, color: MUTED, textDecoration: 'line-through' },
  final: { fontSize: 15, fontWeight: 700, color: NAVY },
  save: { fontSize: 11, color: GREEN, fontWeight: 600, marginTop: 2 },
  line: { display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.4rem 0', fontSize: 13, color: NAVY },
  offerLine: { display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.4rem 0', fontSize: 13, color: GREEN, fontWeight: 600 },
  totalLine: { display: 'flex', justifyContent: 'space-between', gap: '1rem', marginTop: '0.4rem', paddingTop: '0.6rem', borderTop: `2px solid ${NAVY}`, fontSize: 16, fontWeight: 700, color: NAVY },
  savedTotal: { textAlign: 'right', fontSize: 13, color: GREEN, fontWeight: 700, marginTop: 4 },
  nudge: { marginTop: '0.75rem', padding: '0.5rem 0.75rem', borderRadius: 4, background: '#fff4ec', color: '#a33d00', fontSize: 12 },
}

/** Offers that matched but lost to a bigger saving, so the customer isn't left wondering why. */
function beatenOffers(item) {
  return item.skippedOffers.filter((o) => o.reason === 'a better offer was applied')
}

function ItemRow({ item }) {
  const discounted = item.totalDiscount > 0
  return (
    <div style={S.item}>
      <div>
        <div style={S.product}>{item.product}</div>
        <div style={S.meta}>{item.brand} · {item.platform}</div>
        <div style={discounted ? S.offer : S.noOffer}>{item.reasoning}</div>
        {beatenOffers(item).map((o) => (
          <div key={o.ruleId} style={S.beaten}>Better than {o.label}, which saves less</div>
        ))}
      </div>
      <div style={S.prices}>
        {discounted && <div style={S.base}>{rs(item.basePrice)}</div>}
        <div style={S.final}>{rs(item.finalPrice)}</div>
        {discounted && <div style={S.save}>You save {rs(item.totalDiscount)}</div>}
      </div>
    </div>
  )
}

/** Everything the customer saves: item offers plus the cart offer, i.e. base prices minus what they pay. */
function totalSaved(items, cart) {
  const basePaise = items.reduce((sum, item) => sum + toPaise(item.basePrice), 0)
  return (basePaise - toPaise(cart.finalTotal)) / 100
}

function Totals({ items, cart }) {
  const hasCartOffer = cart.cartOffers.length > 0
  const saved = totalSaved(items, cart)
  return (
    <div style={{ marginTop: '0.5rem' }}>
      {hasCartOffer && (
        <>
          <div style={S.line}>
            <span>Cart total before offer</span>
            <span>{rs(cart.subtotal)}</span>
          </div>
          <div style={S.offerLine}>
            <span>{cart.cartOffers.map((o) => o.label).join(' + ')} — {rs(cart.cartDiscount)} saved</span>
            <span>−{rs(cart.cartDiscount)}</span>
          </div>
        </>
      )}
      <div style={S.totalLine}>
        <span>{hasCartOffer ? 'Final cart total' : 'Cart total'}</span>
        <span>{rs(cart.finalTotal)}</span>
      </div>
      {saved > 0 && <div style={S.savedTotal}>You save {rs(saved)} on this order</div>}
      {cart.nextCartOffer && (
        <div style={S.nudge}>
          You're {rs(cart.nextCartOffer.shortBy)} away from {cart.nextCartOffer.label} your cart.
        </div>
      )}
    </div>
  )
}

export default function OrderSummary({ pricing }) {
  return (
    <div>
      {pricing.items.map((item) => <ItemRow key={item.itemId} item={item} />)}
      <Totals items={pricing.items} cart={pricing.cart} />
    </div>
  )
}
