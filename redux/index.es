import { dumpApiAction, DUMP_TARGETS } from '../debug/api-dump'

const ACTION_PREFIX = '@@Response/kcsapi/'

/*
   Step 1 の暫定 state。
   本番のデータモデル（sessions / records / inFlight）は Step 2 で入れる。
   今は「アクションが本当に届いているか」を UI で確認できれば十分。
 */
const initState = {
  // 直近に観測した対象 API を新しい順に保持する。UI の動作確認用
  observed: [],
}

const MAX_OBSERVED = 20

const isDumpTarget = actionType => {
  if (!actionType.startsWith(ACTION_PREFIX)) {
    return false
  }
  return DUMP_TARGETS.includes(actionType.slice(ACTION_PREFIX.length))
}

const reducer = (state = initState, action) => {
  if (!isDumpTarget(action.type)) {
    return state
  }

  // ファイルへの追記は副作用。state には件数と概要だけ残す
  dumpApiAction(action)

  const entry = {
    path: action.type.slice(ACTION_PREFIX.length),
    at: Date.now(),
  }

  return {
    ...state,
    observed: [entry, ...state.observed].slice(0, MAX_OBSERVED),
  }
}

export { reducer, initState }
