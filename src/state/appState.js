/**
 * appState.js
 *
 * App state as a pure reducer, so every state change can be tested without React.
 * Prices are not stored here: the UI derives them from rules + cart on every render,
 * which makes stale results impossible.
 *
 * State {
 *   rules:       DiscountRule[]   — the active rules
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

export function appReducer(state, action) {
  switch (action.type) {
    case 'rulesLoaded':
      return applyUpload(state, action, 'rules', 'Rules')
    case 'cartLoaded':
      return applyUpload(state, action, 'cart', 'Cart')
    case 'ruleRemoved': {
      if (!state.rules.some((r) => r.ruleId === action.ruleId)) return state
      return {
        ...state,
        rules: state.rules.filter((r) => r.ruleId !== action.ruleId),
        lastChange: { at: action.at, reason: `Rule ${action.ruleId} removed` },
      }
    }
    default:
      return state
  }
}
