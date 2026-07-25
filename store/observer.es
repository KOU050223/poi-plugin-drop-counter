import { observe, observer } from 'redux-observers'
import { store } from 'views/create-store'

import { extSelector } from '../selectors'
import { savePState, shouldSavePState } from './p-state'

const SAVE_DELAY_MS = 500

let unsubscribe = null
let saveTimer = null
let pendingState = null

const flushPendingSave = () => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (pendingState !== null) {
    savePState(pendingState)
    pendingState = null
  }
}

const scheduleSave = state => {
  pendingState = state
  if (saveTimer !== null) {
    clearTimeout(saveTimer)
  }
  saveTimer = setTimeout(() => {
    saveTimer = null
    const stateToSave = pendingState
    pendingState = null
    savePState(stateToSave)
  }, SAVE_DELAY_MS)
}

const pStateObserver = observer(
  extSelector,
  (_dispatch, current, previous) => {
    if (shouldSavePState(current, previous)) {
      scheduleSave(current)
    }
  },
)

const subscribePState = () => {
  if (typeof unsubscribe === 'function') {
    unsubscribe()
  }
  unsubscribe = observe(store, [pStateObserver])
}

const unsubscribePState = () => {
  if (typeof unsubscribe === 'function') {
    unsubscribe()
  }
  unsubscribe = null
  flushPendingSave()
}

export {
  flushPendingSave,
  subscribePState,
  unsubscribePState,
}
