# CLAUDE.md: working rules for this repo

Opptra FDE Intern assignment: a customer-facing checkout pricing engine (React + Vite, deployed on Vercel).
I'm Tanmayee. I own the decisions; you implement them, and I will have to explain and defend every line in review.

Sources of truth, in order:
1. The assignment brief. Its requirements and evaluation criteria are copied into the build plan below.
2. `DECISIONS.md`: every policy already decided and why.
3. The build plan, which is imported here:

@docs/BUILD_PLAN.md

## Architecture: keep these boundaries

```
src/engine/        pure logic, no React, no fetch, no DOM
  money.js         integer-paise arithmetic, parseAmount, formatRupees
  validation.js    validateRule / validateCartRow, shared by EVERY input path
  discountEngine.js  applyDiscounts, processCart, applyCartRules, priceCart
  csvParser.js     CSV adapter: CSV text -> raw objects -> validators
src/adapters/      pdf, json, nl-rule adapters + the cart adapter registry
src/state/         pure reducer for app state (testable without React)
src/components/    UI only
api/               Vercel serverless functions; only the LLM call lives here (it holds the key)
```

- Inputs adapt to the engine, never the other way round. A new input mode = one adapter + one registry entry. If supporting an input format seems to need a change in `discountEngine.js`, stop and ask me.
- The engine never knows where an input came from (CSV, PDF, JSON or LLM).
- Customer-facing labels come from the engine result. The UI never builds its own pricing explanation.
- The LLM key exists only server-side (`process.env.LLM_API_KEY`; provider set by `LLM_BASE_URL`, default Groq). Never `VITE_`-prefix a secret, and never print or log it.

## Pricing policies in force (details and reasons in DECISIONS.md)

- Money: integer paise internally; base prices keep their paise. A price an offer changed is rounded once to the nearest rupee (50 paise up), never above its base. Untouched prices are never rounded.
- Non-stackable rules compete on capped rupee saving; ties go to the earlier rule.
- Stackable rules apply after the winner: percentages first, then flat amounts.
- Every discount is capped: applied = min(calculated, remaining price).
- Cart rules: the threshold is checked (≥) against the sum of displayed item prices, with the same competing/stacking policy as items.
- Engine name matching ignores case, punctuation and spacing (`nameKey`). Nothing fuzzier in the engine.

## Engineering standards

- Never silently accept invalid data. Report every problem with a row number or field name, keep the valid rows, and never replace the cart or rules with zero items.
- Never silently introduce a business policy. If the brief and the build plan are silent, stop and ask me; don't decide.
- The LLM interprets language only. It never calculates or decides eligibility, and its output goes through every gate in the build plan before use.
- No new dependency without asking me first and giving a one-line reason. No database, no persistence, no auth.
- Keep the existing look: navy `#131A48`, orange `#FF5800`, grey `#CECECE`, background `#f7f7f9`, Georgia headings, Arial body. Simple and real-looking, not a dev sandbox.
- Small, pure, named functions. No dead code, no leftover `console.log`, no commented-out code. Comments explain *why*, not what.

## How we work

- One build-plan step at a time. Start each step with a plan (files, functions, tests, open questions), wait for my approval, then implement.
- Don't touch files outside the step. Don't reformat unrelated code.
- Run `npm test` and `npm run build` before reporting. Every behaviour change comes with a test, and the brief's expected-results tests must stay green.
- When I answer a question or we change a decision, record it in DECISIONS.md (and in the build plan's status) in the same step, so the next session knows.
- Never push. Ask before committing; I usually commit myself after reviewing the diff.
- End every step with this report:
  1. Files changed, one line each on why.
  2. Test and build output.
  3. How to check it by hand in the browser.
  4. A plain-language explanation of the key design (5–10 lines) I can use in review.
  5. Anything you weren't sure about, listed, not decided.
