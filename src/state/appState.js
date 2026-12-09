/**
 * appState.js
 *
 * App state as a pure reducer, so every state change can be tested without React.
 * Prices are not stored here: the UI derives them from rules + cart on every render,
 * which makes stale results impossible.
 *
 * State {
 *   rules:       DiscountRule[]   — the active rules
 *   textRuleIds: string[]         — active rules that were added by typing them in English
 *   rulesSource: string           — file the active rules came from
 *   rulesUpload: Upload | null    — outcome of the latest rules upload
 *   cart:        CartItem[]
 *   cartSource:  string
 *   cartUpload:  Upload | null
 *   lastChange:  { at: Date, reason: string } | null — last change that affected prices
 * }
 *
 * Upload { fileName, loaded: number, errors: string[], keptPrevious: boolean }
 *
 * Actions carry their own timestamp (`at`) so the reducer stays pure.
 */

export const initialState = {
  rules: [],
  textRuleIds: [],
  rulesSource: '',
  rulesUpload: null,
  cart: [],
  cartSource: '',
  cartUpload: null,
  lastChange: null,
}

/**
 * A file with at least one valid row replaces the current data.
 * A file with none keeps the current data, so a bad upload never empties the rules or cart.
 */
function applyUpload(state, { data, errors, fileName, at }, key, describe) {
  const upload = { fileName, loaded: data.length, errors, keptPrevious: data.length === 0 }
  if (upload.keptPrevious) {
    return { ...state, [`${key}Upload`]: upload }
  }
  return {
    ...state,
    [key]: data,
    [`${key}Source`]: fileName,
    [`${key}Upload`]: upload,
    lastChange: { at, reason: `${describe} loaded from ${fileName}` },
  }
}

/** A rules file replaces every active rule, including ones typed in English; say so when it happens. */
function loadRules(state, action) {
  const next = applyUpload(state, action, 'rules', 'Rules')
  if (next.rules === state.rules) return next
  const replaced = state.textRuleIds.length
  const note = replaced > 0 ? ` · replaced ${replaced} rule${replaced === 1 ? '' : 's'} added by text` : ''
  return { ...next, textRuleIds: [], lastChange: { ...next.lastChange, reason: next.lastChange.reason + note } }
}

export function appReducer(state, action) {
  switch (action.type) {
    case 'rulesLoaded':
      return loadRules(state, action)
    case 'cartLoaded':
      return applyUpload(state, action, 'cart', 'Cart')
    case 'ruleAdded':
      return {
        ...state,
        rules: [...state.rules, action.rule],
        textRuleIds: [...state.textRuleIds, action.rule.ruleId],
        lastChange: { at: action.at, reason: `New rule ${action.rule.ruleId} added` },
      }
    case 'ruleRemoved': {
      if (!state.rules.some((r) => r.ruleId === action.ruleId)) return state
      return {
        ...state,
        rules: state.rules.filter((r) => r.ruleId !== action.ruleId),
        textRuleIds: state.textRuleIds.filter((id) => id !== action.ruleId),
        lastChange: { at: action.at, reason: `Rule ${action.ruleId} removed` },
      }
    }
    case 'itemRemoved': {
      const item = state.cart.find((i) => i.itemId === action.itemId)
      if (!item) return state
      return {
        ...state,
        cart: state.cart.filter((i) => i.itemId !== action.itemId),
        lastChange: { at: action.at, reason: `${item.product} removed from the cart` },
      }
    }
    default:
      return state
  }
}
