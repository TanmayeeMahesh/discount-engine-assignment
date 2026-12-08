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
