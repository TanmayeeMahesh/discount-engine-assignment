# Decisions

Each entry gives the decision, why, and what it means in practice. The assignment brief is the source of truth; where the brief is silent, the entry says so.

## Architecture

**Static React app plus one serverless function, both on Vercel.** The engine, all file parsing (CSV, PDF, JSON) and all validation run in the browser. The only server code is `/api/parse-rule`, which calls the LLM.

- *Why a server at all:* the brief says to add one "only if PDF parsing requires it". PDF parsing doesn't need one; pdf.js runs in the browser. The API key does: a key in frontend code ships inside the public JavaScript bundle. So the real reason for a server is the secret, not the PDF.
- *Alternatives rejected:*
  - A "paste your own key" field, because reviewers would need their own key.
  - A separate Express/FastAPI backend: nothing to put in it, plus a second deploy and CORS, and free tiers that sleep and make the first request slow.
  - Server-side PDF parsing: unnecessary, and keeping files in the browser means uploaded documents never leave the user's device.

## Money and rounding

- **Integer paise inside the engine.** Plain JavaScript decimals mis-round real prices: Rs.45 at 30% off is Rs.31.50, which rounds to 32, but floating point gives 31.4999… and rounds to 31. Payment systems (e.g. Stripe) also keep amounts as integers of the smallest unit.
- **Base prices keep their paise.** The original parser rounded them on input; an input adapter shouldn't change the data it reads.
- **Round once, at the item's final price**, to the nearest rupee (50 paise and above rounds up, as in CGST s.170). This follows the brief's own worked example: Rs.1,299 × 0.85 = Rs.1,104.15, shown as Rs.1,104.
- **Round each item before summing**, so the cart threshold is checked against the prices the customer sees. If only the subtotal were rounded, items shown as 1,334 + 1,334 + 1,332 = Rs.4,000 could have a raw total of Rs.3,999.40 and miss a Rs.4,000 offer.
- **Never round a price no offer touched, and never round above the base price.** Otherwise a Rs.2,499.60 item with no offer would become Rs.2,500.

## Discount selection

- **Competing non-stackable rules:** the largest rupee saving wins, regardless of scope (brief). Ties go to the earlier rule. The brief is silent on ties; the customer pays the same either way, and only the label differs.
- **Stackable rules** apply on top of the winner (brief). The brief is silent on the order among several stackable rules. We apply percentages before flat amounts, because a percentage taken from the larger price saves more: Rs.1,000 with 10% and Rs.100 stacked gives Rs.800 instead of Rs.810. This follows the brief's principle of always giving the customer the biggest saving.
- **Cap:** a discount never exceeds the remaining price (`applied = min(calculated, remaining)`), so a Rs.150 flat offer on a Rs.100 item gives Rs.0, never −Rs.50. The winner is chosen on capped savings.

## Cart-level offers

- The threshold is checked against the sum of final item prices (≥, per the brief), and the discount applies to that sum (brief).
- If several cart rules qualify, they follow the same policy as items (best non-stackable plus stackables). The brief is silent on this case.
- Below the threshold, the cart offer row is hidden (brief). A separate line tells the customer how far away the nearest offer is, but only for an offer they would actually receive at that threshold.

## Name matching

The engine ignores case, punctuation and spacing ("NATURA-CASA" matches "Natura Casa") and nothing fuzzier, so pricing stays predictable. "Amazon India" and "Amazon UAE" never match each other. Interpreting loose names typed in English is the job of the natural-language rule path, before a rule reaches the engine.

## Input validation

- One validator per shape (`validateRule`, `validateCartRow`), shared by every input path.
- Values are parsed strictly: `parseFloat("12abc")` would return 12, so the parser rejects anything that isn't cleanly a number.
- Invalid rows are skipped and reported with their row number; valid rows still load (the original CSV behaviour, kept for all inputs).
- Duplicate IDs and missing columns are reported.

## App state and recalculation

- **No Calculate button.** Prices are derived from the active rules and cart on every render, never stored. Any change, whether a new file or a removed rule, re-prices the cart at once, so the screen can't show stale results. The brief requires automatic re-runs after a new rule and after a PDF upload; doing it for every input keeps behaviour the same everywhere.
- **State lives in a pure reducer** (`src/state/appState.js`), so each state change is unit-tested without React.
- **A file with zero valid rows never replaces what's loaded.** The previous rules or cart stay active, and the errors are shown. A partial file loads its valid rows and says how many were skipped.
- **"Updated 7:42:05 pm · Cart loaded from cart.csv"** sits above the order summary, so a reviewer can see that a change re-priced the cart and why. A failed upload doesn't change it, because prices didn't change.
- **Removing a rule (✕).** Every active rule has a ✕ that removes it for the session and re-prices the cart. It is the undo for a text rule confirmed by mistake. Decided by Tanmayee (build plan Q1).
- **Removing a cart item (✕)** (Tanmayee). Real checkouts let customers remove items, and it shows the cart threshold live: remove the Ceramic Vase and the total drops below Rs.4,000, the cart offer row disappears, and the "Rs.X away" hint appears.
- **Rules come from CSV or typed text only** (Tanmayee). The brief asks for new cart formats, not rule formats; a rules PDF isn't a document anyone produces, and JSON carts already prove a third input mode.
- **Plain labels over clever ones** (Tanmayee). Sections are numbered in the order you use them: 1. Discount rules, 2. Cart, 3. Add a rule by typing it, 4. Checkout preview. Each has one sentence saying what it's for. Tables were narrowed so nothing scrolls sideways, and the two input cards stack on narrow screens.
- **"You save Rs.X on this order"** under the final total: the sum of base prices minus what the customer pays, so it covers item and cart offers together. Display only; the amounts come from the engine.
- **The brief's four examples are one-click chips** above the text box, including the vague one, so a reviewer can try the natural-language path without typing.
- **"Better than …" line.** When one offer beats another on an item, the order summary says so in grey, e.g. "Better than Natura Casa offer: Rs.150 off, which saves less". The engine already recorded the losing offer; this only displays it, so the customer isn't surprised that a brand offer they've seen wasn't used. Decided by Tanmayee (Q6).

## Text rules (natural language)

- **The LLM reads; code decides.** `/api/parse-rule` only extracts fields from the sentence, using a strict JSON schema (structured outputs). Whether those fields make a rule is decided in the browser by `src/adapters/nlRule.js`, then by the same `validateRule()` the CSV path uses, then by the user on the confirmation card. The engine can't tell a rule came from text.
- **Gates, in order:**
  1. Every number the model returned must appear in the user's text, so it can't invent a value or threshold.
  2. A brand or platform must be a known name from the cart or rules, or appear in the text. A brand the user typed that isn't in this cart is allowed and shows "Matches 0 items".
  3. Missing fields (Tanmayee, Q2): stackable not stated defaults to No with a visible note and a Yes/No choice, matching the brief's "Rs.100 flat … → stackable: No". Exactly one other missing field is asked for on the card. Two or more make the text unresolvable, with a message naming what's missing and an example. The text stays in the box for editing.
  4. `validateRule()`, also for values typed on the card.
  5. A rule identical to an active one is blocked ("Already active as RULE-02").
- **Nothing changes until Confirm.** A pending rule lives only in the card. Confirm gives it the next free ID (RULE-05) and the cart re-prices.
- **Failures never crash or add a rule.** A refusal, a cut-off answer (`finish_reason: "length"`, never parsed), unreadable JSON, a timeout, a provider error or a network failure each show a plain message. The provider's error message is never sent to the browser; it goes to the server log, which only the owner sees. "No credit" and "too many requests" get separate messages because they need different fixes.
- **"more than Rs.5,000" means a threshold of 5,000**, checked as ≥, following the brief's own example.
- **A brand or platform offer with a cart threshold is rejected**, because the engine has no such rule type. Silently dropping the threshold would change what the user asked for.
- **"amazon" maps to Amazon India** when that is the only Amazon. Choosing between Amazon India and Amazon UAE is deferred (Tanmayee, Q3).
- **A rules CSV replaces all active rules, including text rules**, and the "Updated" line says how many text rules it replaced.
- **Provider: Groq's free tier** (Tanmayee's decision). OpenAI was the original plan, but a new OpenAI account has no free API credit, and the project must run at no cost, including for reviewers testing the live site. Groq needs no card and accepts the same OpenAI-format request, so the change was confined to the server function's configuration.
- **Provider-neutral by configuration.** The server reads `LLM_API_KEY`, `LLM_BASE_URL` (default Groq) and `LLM_MODEL`. Any OpenAI-compatible provider (OpenAI, Groq, Gemini's compatibility endpoint) can be swapped in through environment variables, with no code change.
- **Model: `openai/gpt-oss-20b`**, which Groq lists as supporting strict JSON schema. The strict schema is a convenience, not the safety net: every answer still passes the grounding, name, missing-field and `validateRule()` checks and the user's confirmation, so a model with weaker schema support still can't put a bad rule into the engine.
- **Output cap of 2,000 tokens.** The answer is about 100, but this is a reasoning model, its hidden thinking counts against the cap, and too tight a cap returns no answer at all. The planned token-measurement script was dropped: the cap is generous and the free tier has no cost.
- **Abuse guards on the public endpoint:** a fixed prompt, the user text sent as JSON data rather than instructions, 3–300 characters, at most 50 known names, a 15-second timeout, the output cap and the free tier's own daily limits. No login.
- **Local development** runs the same function inside Vite's dev server (`vite.config.js`), reading the key from `.env`, so `npm run dev` needs no extra tool.

## PDF cart upload

- **Parsed in the browser with pdf.js** (Mozilla's PDF reader, `pdfjs-dist`), the only new runtime dependency (approved by Tanmayee). No server is needed, so uploaded files never leave the user's device. It is loaded only when a PDF is uploaded, so the first page load stays fast. `isEvalSupported: false` stops pdf.js compiling code from font data, a hardening step for files from unknown sources.
- **Columns come from the header's position on the page, not from spaces.** "Natura Casa" contains a space, so splitting a line on spaces can't separate cells. The reader finds the header row (Product, Brand, Platform, Base Price), takes each header word's x position as a column edge, and assigns every character below to a column. It handles PDFs that write each cell separately and PDFs that write each line as one padded string.
- **Assumption, from the brief's sample:** values are left-aligned under their headers. Lines above the header (order number, date), separator lines and "Total" lines are ignored; a repeated header on a later page is skipped.
- **Malformed rows (Tanmayee's decision, same as CSV):** valid rows load; each skipped row is listed with its row number, the reason and its text, e.g. `Row 3: base_price is missing — "Wall Shelf LivSpace Pro Amazon India"`. Totals exclude skipped rows. If no row is valid, the current cart stays.
- **File-level problems each have their own message and keep the current cart:** not a PDF (checked by the file's `%PDF-` signature, not just its name), larger than 5 MB, more than 10 pages, password-protected, damaged, no selectable text (a scan), no header row.
- **No OCR and no LLM fallback.** A model reading prices off a scan could invent one. A scanned PDF gets a clear message instead.
- **Cart input registry (`src/adapters/index.js`).** Each cart format is one entry: a file extension and a reader that returns `{ data, errors }` through the shared `validateCartRow()`. The uploader's accepted file types and its label come from the registry. Adding a format means one adapter file plus one entry; `src/engine/` doesn't change.
- **Test PDFs are generated from text** (`tests/pdf/makePdf.js`) instead of stored as binary files, so each test shows exactly what the PDF contains. `scripts/make-sample-pdfs.mjs` uses the same helper to create demo files.
- **Build target ES2022** (Chrome 94+, Safari 15+, Firefox 93+), because pdf.js uses modern syntax that older targets can't express.

## JSON cart upload: the third input mode

- **Why JSON:** it's what an API or another internal system would send, and it answers the brief's question "Can someone add a third input mode without touching the discount calculator?" with working code rather than a claim.
- **What it took:** one adapter file (`src/adapters/json.js`) and one registry entry. No file in `src/engine/` changed; `git diff --stat` on the Step 5 commit shows it.
- **Accepted shapes:** a list of items or `{ "items": [...] }`; camelCase or snake_case keys; prices as numbers or text ("Rs.1,299"); `itemId` optional (ITEM-01, ITEM-02… by position). Limit 1 MB.
- **Same policies as CSV and PDF:** each item goes through `validateCartRow()`; invalid items are skipped and reported by position ("Item 2: missing brand"), duplicate IDs are reported, and a file with no valid items keeps the current cart. Invalid JSON says why ("Not valid JSON: …").
- **Not built: DOCX and XLSX.** Each needs a parsing library and table extraction for no extra evaluation value; the npm `xlsx` package is also stuck on a version with known vulnerabilities. Adding either later is the same two steps.

## Deployment and documentation

- **Vercel, with no `vercel.json`.** Vercel detects the Vite app and turns `api/parse-rule.js` into a serverless function by itself, so there is no config file to explain or keep in sync. Tests live in `tests/`, not `api/`, because Vercel would deploy every file in `api/` as a function.
- **The key lives only in Vercel's environment variables** (`LLM_API_KEY`; `LLM_MODEL` and `LLM_BASE_URL` optional). It is never in the repo or the browser bundle.
- **The README stays practical** (Tanmayee, Q8): what it does, how to run and try it, formats, architecture, differences from the brief and limitations. The answers to the evaluation questions are not in it.
