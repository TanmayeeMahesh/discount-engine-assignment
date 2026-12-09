# Opptra Discount Engine

**Live:** https://discount-engine-assignment-neon.vercel.app/

A checkout pricing engine for a marketplace where brands and platforms run their own offers.
For every item it picks the combination that saves the customer the most, applies a cart-level offer when the cart qualifies, and explains each price in one plain sentence.
Rules come from a CSV or from a sentence typed in English; carts come from a CSV, PDF or JSON file.

**Video demo:** https://drive.google.com/drive/folders/1Cp7_lXHAZ2C_GtiHRYUIj0KbQBLwZGBA?usp=sharing 

## Run locally

1. `npm install`
2. Create a file named `.env` in the project folder containing `LLM_API_KEY=your-key` (a free key from [console.groq.com](https://console.groq.com/keys); only the typed-rule feature needs it).
3. `npm run dev`, then open http://localhost:5173

Node 22.13 or newer (the PDF tests use pdf.js's Node build). `npm test` runs the test suite; `npm run build` makes the production build.

## Trying it

| File in `sample-data/` | Upload as | What you should see |
|---|---|---|
| `rules.csv` | Rules | The brief's 4 rules (RULE-01 to RULE-04) |
| `cart.csv` | Cart | The brief's 6 items; final total Rs.5,339 |
| `cart.pdf` | Cart | The same cart from a PDF; same prices |
| `cart.json` | Cart | The same cart from JSON; same prices |
| `cart-malformed-rows.pdf` | Cart | "Loaded 4 of 6 rows · 2 skipped", each skipped row listed with its reason |
| `cart-just-below-threshold.csv` / `.pdf` | Cart | Rs.3,999: no cart offer row, and "You're Rs.1 away from 10% off your cart" |

To add a rule by typing, click one of the brief's example sentences above the text box, then **Preview rule**. Nothing changes until you press **Add rule** on the confirmation card. Every active rule and cart item has a ✕ to remove it, and prices update immediately.

## Expected results for the sample data

`npm test` checks every line of this table.

| Item | Base price | Final price | Explanation shown to the customer |
|---|---|---|---|
| ITEM-01 Cushion Cover | Rs.1,299 | Rs.1,104 | Amazon India offer: 15% off (better than the Rs.150 Natura Casa offer) |
| ITEM-02 Bed Sheet Set | Rs.849 | Rs.629 | Natura Casa offer: Rs.150 off + Flipkart offer: 10% off |
| ITEM-03 Wall Shelf | Rs.599 | Rs.509 | Amazon India offer: 15% off |
| ITEM-04 Ceramic Vase | Rs.2,499 | Rs.2,499 | No offers available |
| ITEM-05 Cutting Board | Rs.449 | Rs.382 | Amazon India offer: 15% off |
| ITEM-06 Desk Organiser | Rs.899 | Rs.809 | Flipkart offer: 10% off |
| Cart total before offer | | Rs.5,932 | |
| Cart offer: 10% off | | −Rs.593 | Cart total is at least Rs.4,000 |
| **Final cart total** | | **Rs.5,339** | |

## How it is built

```
  rules.csv ─┐                      cart.csv ─┐
  typed text ─┤                      cart.pdf ─┤  src/adapters/index.js
     │        │                      cart.json ┘  (one entry per format)
     ▼        │                         │
  /api/parse-rule  (server: LLM reads   │
     the sentence; holds the key)       │
     ▼        │                         ▼
  src/adapters/nlRule.js            csvParser / pdf / json adapters
  (checks + confirmation card)          │
     └────────┴──────────┬──────────────┘
                         ▼
          src/engine/validation.js   validateRule / validateCartRow
                         ▼
          src/state/appState.js      what is active now (pure reducer)
                         ▼
          src/engine/discountEngine.js   priceCart(cart, rules)
                         ▼
          src/components/OrderSummary.jsx  shows the engine's own labels
```

- `src/engine/`: pure pricing logic. No React, no network, no knowledge of where an input came from.
- `src/adapters/`: turn each input format into the shapes the engine expects.
- `src/state/`: the app state as a pure reducer, tested without React.
- `src/components/`: display only. Prices are recomputed from the active rules and cart on every change, so there is no Calculate button and no stale result.
- `api/parse-rule.js`: the only server code. It exists to keep the LLM key out of the browser.

## Formats

**Rules CSV:** `rule_id, scope, applies_to, type, value, stackable, min_cart_value`
- `scope`: `brand`, `platform` or `cart`. `applies_to` is empty for cart rules; `min_cart_value` is required for cart rules only.
- `type`: `percentage` or `flat`. `stackable`: `true` or `false`.

**Cart CSV:** `item_id, product, brand, platform, base_price`

**Cart PDF:** a table with the columns Product, Brand, Platform, Base Price (like `sample-data/cart.pdf`). Lines above the header, separator lines and total lines are ignored.

**Cart JSON:** a list of items, or `{ "items": [...] }`. Keys in camelCase or snake_case; prices as numbers or text ("Rs.1,299"); `itemId` is optional.

In every format, invalid rows are skipped and listed with their row number and the reason, and the valid rows still load. A file with no valid rows never replaces what is already loaded.

## Adding an input mode

JSON was added this way, without touching `src/engine/`:

1. Write an adapter in `src/adapters/` that turns the file into raw rows and passes each one through `validateCartRow()`, returning `{ data, errors }`.
2. Add one entry (file extension and reader) to `CART_READERS` in `src/adapters/index.js`. The uploader's accepted types and its label come from this list.
3. Add tests for the adapter.

## Where this differs from the brief

- **A small server function.** The brief makes a backend optional. A key in browser code ships to every visitor, so the LLM call runs in `/api/parse-rule`. All parsing and pricing still run in the browser.
- **Groq instead of OpenAI.** The project must run at no cost, including for reviewers. Groq's free tier accepts the same request format; `LLM_BASE_URL` and `LLM_MODEL` switch providers with no code change.
- **Stacking order.** The brief doesn't say in which order several stackable offers apply. Percentages go before flat amounts, because that gives the customer the bigger saving.
- **Unstated "stackable" defaults to No**, matching the brief's "Rs.100 flat …" example, and the confirmation card says it wasn't stated and lets the user change it.

## Known limitations

- No OCR: a scanned PDF is rejected with a clear message rather than guessed at.
- Names in files must match apart from case, spaces and punctuation ("NATURA-CASA" matches "Natura Casa"). Loose names are only interpreted in the typed-rule path.
- A typed rule that says just "amazon" maps to Amazon India when that is the only Amazon in the cart or rules; asking the user to choose between Amazon India and Amazon UAE isn't built yet.
- State lasts for the browser session only, as the brief allows.

## Decisions

Every policy, with the reason for it, is in [DECISIONS.md](DECISIONS.md).
