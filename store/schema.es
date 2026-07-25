const isObject = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isSession = value =>
  isObject(value) && typeof value.id === 'string'

/*
   暫定 UI は spots.join() / drops.length を直接使う。
   ここを通さず壊れたレコードを復元すると、描画時にタブごと落ちる。
 */
const isRecord = value =>
  isObject(value) &&
  typeof value.id === 'string' &&
  Array.isArray(value.spots) &&
  value.spots.every(spot => typeof spot === 'string') &&
  Array.isArray(value.drops) &&
  value.drops.every(shipId => typeof shipId === 'number')

const sanitizePState = state => {
  const sessions = Array.isArray(state?.sessions)
    ? state.sessions.filter(isSession)
    : []
  const records = Array.isArray(state?.records)
    ? state.records.filter(isRecord)
    : []
  const activeSessionId =
    typeof state?.activeSessionId === 'string' &&
    sessions.some(session => session.id === state.activeSessionId)
      ? state.activeSessionId
      : null

  return { sessions, activeSessionId, records }
}

export {
  isRecord,
  isSession,
  sanitizePState,
}
