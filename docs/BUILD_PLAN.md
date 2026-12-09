# Build plan

## 1. The assignment (from the brief)

Opptra's marketplace shows customers the final price at checkout. Brands and platforms run their own discounts. When several apply to the same item, the customer must get the biggest saving, with a clear plain-language explanation. The output is what a real customer reads at checkout.

**Required features**
- **Base (provided):** CSV upload for rules and cart; item-level discounts; results display. Deploy to Vercel/Netlify, with the live URL in the README.
- **Cart-level offer:** a cart rule has a minimum cart value. If the sum of final item prices meets or exceeds it, the percentage discount applies to the whole cart. It is evaluated after item discounts and shown as its own line (e.g. "Cart offer: 10% off — Rs.593 saved"), with the final cart total. Below the threshold, the cart offer row must not appear.
- **Natural-language rule input:**
  - A text field; an LLM parses the text into a DiscountRule.
  - The parsed fields are shown in a confirmation step, and the user confirms or discards.
  - The engine re-runs on the current cart with the new rule.
  - Brief examples:
    - "20% off for Natura Casa brand, stackable with other offers" → brand · Natura Casa · percentage · 20 · stackable yes
    - "Rs.100 flat discount on all Flipkart items" → platform · Flipkart · flat · 100 · stackable no
    - "10% off if cart value is more than Rs.5,000" → cart · percentage · 10 · min cart value 5,000
    - "Give a discount for big orders" → no value, no threshold: surface as unresolvable and ask the user to be more specific.
- **PDF cart upload:** extract the items, convert them to CartItems, replace the current cart, and re-run automatically with the existing active rules. The PDF is a simple table: Product, Brand, Platform, Base Price (see `sample-data/cart.pdf`).

**Ground rules from the brief**
- No database or file persistence; in-memory state for the session is enough.
- A backend is optional. Inputs adapt to the engine, never the other way round.
- If we disagree with a design choice, we document it and propose an alternative.
- README: the live URL, and how to run locally in at most 3 steps.

**How they evaluate (copied from the brief)**
- **Correctness:** Does the base engine produce the right results? Is a new text rule parsed and applied correctly? Does a PDF replace the cart and re-run?
- **LLM integration quality:** Is the parsed rule validated before use? Is the confirmation step clear? Does ambiguous input surface a useful error rather than crashing?
- **Code clarity:** Are the two new input paths clearly separated from the engine logic? Can someone add a third input mode without touching the discount calculator?
- **Customer-facing output:** Are reasoning strings accurate after a new rule is added or a new cart is loaded? Does ITEM-04 produce a meaningful "no offer" message?
- **Tradeoff judgment:** How is a malformed PDF row handled? What happens when the LLM returns an invalid rule? What happens when the cart total is just below the threshold? Were the decisions deliberate, rather than hoping for the happy path?

## 2. Status

| Step | Status |
|---|---|
| 1. Engine: cart offers, integer paise, cap, stacking order, labels, strict CSV parsing (62 tests) | ✅ done |
| 2. UI and state: automatic recalculation, timestamp, checkout-style summary, ✕ to remove a rule (Q1: yes), "Better than" line (Q6: yes) | ✅ done |
| 3. Text rules: `/api/parse-rule` + confirmation card (Q2: one missing field asked on card; Q3: amazon = Amazon India, UAE later; Q4: Groq free tier, openai/gpt-oss-20b, no measurement script; env vars LLM_API_KEY / LLM_BASE_URL / LLM_MODEL replace OPENAI_API_KEY everywhere below) | ✅ done |
| 4. PDF cart upload + cart adapter registry (moved here from step 5); test PDFs generated from text, not binary fixtures | ✅ done |
| 5. JSON cart upload: one adapter file + one registry entry, zero engine changes (the "third input mode"); label "CSV, PDF or JSON" | ✅ done |
| 5b. UI pass: plain numbered sections, narrower tables, ✕ on cart items, example chips, total savings line, cards stack on narrow screens | ✅ done |
| 6. README (no evaluation table: Tanmayee, Q8), deploy, smoke test on the live URL; Loom demo script given in chat only (Q7) | ✅ done: live at https://discount-engine-assignment-neon.vercel.app/, all 7 smoke checks passed on the live URL |
| Stretch: XLSX, then DOCX (only if Tanmayee says so) | ⬜ |

Update this table at the end of each step.

## 3. Open questions: ask Tanmayee at the start of the step that needs them

Defaults are in brackets. Record each answer in DECISIONS.md.

- **Q1 (Step 2):** a ✕ next to each active rule, to remove it (the undo for a mistaken confirmation)? [yes]
- **Q2 (Step 3):** missing-field rule. [Only stackable missing → default No, with a "not stated in your text" note and a toggle. Exactly one other required field missing → the card asks for only that field. Two or more missing → unresolvable.]
- **Q3 (Step 3):** the text says just "amazon" while both Amazon India and Amazon UAE are known names. [Ask which one; it counts as one missing field.]
- **Q4 (Step 3):** which OpenAI model, and the token caps after running the measurement script.

---

## Step 2: UI and state (no new dependencies)

**State**
- Move app state into a pure reducer, `src/state/appState.js`, used with `useReducer`.
- State: `{ rules, ruleOrigins, cart, cartSource, lastChange: { at, reason }, notices }`.
- Results are derived, never stored: `useMemo(() => cart.length ? priceCart(cart, rules) : null, [cart, rules])`. Stale results become impossible.
- Remove the Calculate button. Results appear as soon as a cart exists; with no rules, every item shows "No offers available".

**Timestamp (Tanmayee's request)**
- Above the results: "Updated 6:32:05 PM · Cart loaded from cart.csv" (`en-IN` time).
- Every change that alters prices updates it, with a reason: "Rules loaded from rules.csv", "New rule RULE-05 added", "Rule RULE-03 removed", "Cart loaded from order.pdf".

**Upload outcomes**
- Partial file: load the valid rows and show "Loaded 5 of 6 rows · 1 skipped", with the row errors listed.
- Zero valid rows, or a fatal file error: keep the previous data, show the errors, and leave results and timestamp unchanged.
- A rules CSV replaces the whole active rule set, including rules added by text. If any text rules existed, say so: "Replaced 1 rule added by text".
- Q1 default: a ✕ per active rule. Removing one recalculates.

**Look ("real, not a sandbox"; same colours)**
- The inputs stay as two cards on top. Fix the overflow: tables scroll inside their card.
- The results become an order summary, like a checkout page:
  - **Per item:** product name, with brand · platform small and grey. The base price is struck through when discounted, the final price is bold, "You save Rs.X" in green, and the offer label underneath in small text. Items without offers show "No offers available" muted.
  - **Totals:** "Cart total before offer" (only when a cart offer applies), the cart offer row in green ("Cart offer: 10% off — Rs.593 saved"), the final total, then the nearby-offer hint ("You're Rs.68 away from 10% off your cart").
- Suggested component: `OrderSummary.jsx`. Keep App lean.

**Acceptance**
- After uploading both sample CSVs, the brief's numbers show without a click (…, 5,932, −593, 5,339).
- A new cart updates the results and the timestamp.
- A broken file leaves the previous results visible, with the errors shown.

**Tests**
- Reducer: replacing the cart keeps the rules; a rules CSV replaces text rules; a failed upload keeps the previous state; removing a rule.

---

## Step 3: Text rules (natural language)

**Files**
- `api/parse-rule.js`: Vercel Node function.
- `src/adapters/nlRule.js`: pure client-side gates.
- `src/components/RuleComposer.jsx`: text field + confirmation card.
- Dev middleware in `vite.config.js` that mounts the same handler at `/api/parse-rule` using `loadEnv`, so `npm run dev` works with no extra tool or dependency.
- `scripts/measure-tokens.mjs`.

**Server (`api/parse-rule.js`)**: transport and LLM failure modes only.
- **Request checks:**
  - POST only.
  - Body `{ text, knownNames: { brands: [], platforms: [] } }`.
  - `text` is a trimmed string of 3–300 characters.
  - At most 50 known names of each kind, each at most 60 characters.
  - Missing key → 500 "Server isn't configured".
- **The OpenAI call:**
  - Use plain `fetch` (no SDK dependency) to OpenAI with Structured Outputs: a strict JSON schema, temperature 0 where supported.
  - Timeout of about 10 s via AbortController.
  - Check the current OpenAI docs for the exact request shape.
- **Schema** (all fields required, nullable where shown):
  - `scope`: brand | platform | cart | null
  - `applies_to_as_written`: string | null, the phrase exactly as the user typed it
  - `applies_to_resolved`: string | null, one of the known names, or null
  - `applies_to_ambiguous_between`: string[], known names that fit equally (empty otherwise)
  - `type`: percentage | flat | null
  - `value`: number | null
  - `min_cart_value`: number | null
  - `stackable`: boolean | null
- **System prompt rules:**
  - Extract only what the text states; anything unstated is null. Never guess values, thresholds or stackability.
  - "stackable / can combine / on top of other offers" → true; "not stackable / can't combine" → false; silence → null.
  - "more than / above / over / at least X" → `min_cart_value` X.
  - Percentages as numbers (20 for 20%); flat amounts in rupees.
  - Map typos and partial names onto exactly one known name (e.g. "natural casa" → Natura Casa, "amazon" → Amazon India when it's the only Amazon).
  - A specific variant ("Amazon UAE") maps only to that one.
  - If the phrase fits two or more known names equally, set resolved to null and list them.
  - Use the known brand and platform lists to tell brand from platform.
  - Include the brief's 4 examples.
- **Responses:**
  - `{ ok: true, extraction }`.
  - Otherwise `{ ok: false, code, message }` for a refusal, truncation (`incomplete` / `finish_reason: "length"`; never parse partial output), invalid JSON, a timeout or an upstream error.
  - Never echo the key.

**Client gates (`src/adapters/nlRule.js`, pure and fully unit-tested)**, in order:
1. **Grounding.** Every number the model returned (`value`, `min_cart_value`) must appear in the user's text. Parse "5,000", "5000", "5k", "Rs.100", "₹100" and "20%". Otherwise reject: "The parser returned 15, but your text doesn't mention 15. Please rephrase."
2. **Name guard.**
   - A non-null `applies_to_resolved` must be one of the known names, matched with `nameKey`.
   - If it's null or unknown but `applies_to_as_written` appears in the text (by `nameKey`), use the as-written name. It may be a brand not in this cart; show "Matches 0 items in this cart".
   - If the name appears neither in the known list nor in the text, it was invented: reject.
   - **No "did you mean" prompts.** Corrected names just appear on the card (Tanmayee's decision).
3. **Missing fields** (Q2 default).
   - Required: scope, type, value, plus `appliesTo` (brand/platform) or `minCartValue` (cart). An ambiguous name counts as one missing field, shown as a picker (Q3 default).
   - Stackable doesn't count: if null, it defaults to No, with a "not stated in your text" note and a Yes/No toggle.
   - 0 missing → the card is ready.
   - 1 missing → the card shows only that field as an input; Confirm stays disabled until it's filled.
   - 2 or more missing → unresolvable. Say what's missing and give an example. Keep the text in the box for editing.
4. **`validateRule()`**, the same validator as CSV. Values a person fills in on the card go through it too.
5. **Duplicate check.** If an identical active rule exists (same scope, nameKey, type, value, stackable, min), block it: "Already active as RULE-02".

**Confirmation card**
- A plain-English summary, e.g. "Natura Casa products: 20% off, stacks with other offers".
- A field grid: Scope · Applies to · Type · Value · Stackable · Min cart value.
- "Matches N items in this cart".
- Confirm / Discard.
- On confirm: give the rule the next free ID (`RULE-NN`, the highest numeric suffix + 1, two digits), add it, and the results recalculate with the reason "New rule RULE-05 added".
- A pending card survives a cart replacement, and its match count updates.
- An unconfirmed rule never affects prices.

**Errors:** network failures, timeouts, 5xx responses, refusals and truncation all show a friendly message. Nothing crashes, and no rule is added.

**Token budget (Q4)**
- `scripts/measure-tokens.mjs` runs about 15 sentences (the brief's 4 plus edge cases) against the real API. Tanmayee runs it with `node --env-file=.env scripts/measure-tokens.mjs`.
- It prints input, output and reasoning tokens per sentence.
- Set the output cap to about 3× the largest visible output, plus headroom if it's a reasoning model (reasoning tokens count against the cap).
- Record the numbers and the chosen model in DECISIONS.md.

**Abuse guards:** a fixed prompt, the 300-character cap, a small output cap, and the OpenAI project budget limit (Tanmayee sets it). No login system.

**Tests (mocked, no network)**
- The brief's 4 examples, from mocked extractions.
- Stackable missing → default + note; one missing field; unresolvable.
- An invented number; an invented name; ambiguous Amazon; a duplicate.
- Refusal, truncation, network error.
- Server request validation: method, length, missing key.

---

## Step 4: PDF cart upload

**Dependency:** `pdfjs-dist` (ask first). Load it with dynamic import only when a PDF is uploaded, and set up the worker with Vite's `?url` import.

**Split for testability**
- `src/adapters/pdf/extractTextItems.js` (pdf.js): `[{ str, x, y, width, page }]`.
- `src/adapters/pdf/cartFromTextItems.js`: pure.
  - Find the header row (Product, Brand, Platform, Base Price; case-insensitive), and take the column boundaries from the header words' x positions.
  - Group items into lines by y (with a tolerance).
  - Split each item into characters with estimated x positions (x + width·i/len). This handles both PDF styles: one string per cell, and one string per line with spaces (`test-fixtures/pdf/cart-valid-lines.pdf`).
  - Assign characters to columns and trim the cells.
  - Skip lines above the header (order number, date), separator lines (dashes) and blank lines.
- Each row → `validateCartRow`. IDs are ITEM-01, ITEM-02, … in order.

**File checks, each with its own message**
- Not a PDF (by extension or the `%PDF` magic bytes).
- Larger than 5 MB.
- More than 10 pages.
- Encrypted.
- No text layer: "This PDF has no selectable text — it may be a scan".
- Header not found.

**Outcome**
- Partial: load the valid rows, with the banner "Loaded 5 of 6 items from order.pdf · 1 row skipped", and list each skipped row with its row number, raw text and reason. The totals exclude skipped rows.
- Zero valid rows: keep the current cart.
- No OCR and no LLM fallback (an LLM reading prices could invent one). This is documented.

**UI:** one cart uploader that accepts .csv and .pdf (and .json in step 5), labelled "Upload cart (CSV or PDF)".

**Tests:** run the fixtures in `test-fixtures/pdf/` in vitest (the pdf.js legacy build works in Node):
- `cart-valid-cells.pdf` and `cart-valid-lines.pdf` → the 6 brief items and the brief's prices.
- `cart-malformed-row.pdf` → 5 items and 1 row error.
- `cart-all-rows-bad.pdf` → 0 items; the cart is kept.
- `cart-wrong-columns.pdf` → header not found.
- `cart-scanned.pdf` → no text layer.
- `not-a-pdf.pdf` → rejected.

---

## Step 5: JSON cart upload + the cart adapter registry

- `src/adapters/index.js`: a registry keyed by file extension (and MIME type), `{ csv, pdf, json }`. The uploader takes its accepted types and its parser from the registry.
- `src/adapters/json.js`:
  - Accepts an array of items or `{ items: [...] }`.
  - Keys in camelCase or snake_case (`basePrice` / `base_price`).
  - `itemId` is optional (generated if missing).
  - Prices as numbers or strings ("Rs.1,299").
  - At most 1 MB.
  - Invalid JSON → "Not valid JSON: <reason>".
  - Each item → `validateCartRow`; the same partial policy as the other formats.
- Add `sample-data/cart.json` (the brief's cart).
- **This step is the evaluation's "third input mode".** The report must show `git diff --stat` with zero changes to `src/engine/discountEngine.js`.
- README section "Adding an input mode": the 3 steps.

---

## Step 6: README, DECISIONS.md, deploy

- **README:**
  - The live URL at the top.
  - What it does, in 3 lines.
  - Run locally in 3 steps: `npm install` → create `.env` with `LLM_API_KEY=` → `npm run dev`.
  - Using the sample files.
  - A text architecture diagram.
  - Testing (`npm test`).
  - Decisions in brief, with a link to DECISIONS.md.
  - Where we deliberately differ from the brief:
    - a server for the API key;
    - percentages before flats when stacking;
    - stackable defaults to No, with a visible note;
    - an ambiguous name asks.
  - Known limitations:
    - no OCR;
    - CSV names must match exactly apart from case and punctuation;
    - state lasts for the session only.
- **DECISIONS.md:** add the entries for steps 2–5.
- **Deploy:** `LLM_API_KEY` set in the Vercel project's environment variables.
- **Smoke test on the live URL:**
  - the brief's numbers;
  - the 4 brief text examples;
  - the valid and malformed PDFs;
  - a cart just below Rs.4,000;
  - the JSON cart.

## Stretch (only if Tanmayee asks)

- **XLSX:** install SheetJS from its CDN tarball, not npm. npm's `xlsx` is stuck at 0.18.5, which has known vulnerabilities.
- **DOCX:** mammoth in the browser. Read table text only, and never inject its HTML (it doesn't sanitise).
