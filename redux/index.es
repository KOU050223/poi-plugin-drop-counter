import {
  SESSION_CREATE,
  SESSION_SELECT,
  SESSION_UPDATE,
  SESSION_ARCHIVE,
  RECORDS_CLEAR,
  P_STATE_READY,
} from './actions'
import { toMapKey } from './spot'
import {
  startSortie,
  advanceSortie,
  recordBattle,
  finishSortie,
} from './sortie'
import { sanitizePState } from '../store/schema'

const ACTION_PREFIX = '@@Response/kcsapi/'

const API_MAP_START = 'api_req_map/start'
const API_MAP_NEXT = 'api_req_map/next'
const API_BATTLERESULT = 'api_req_sortie/battleresult'
const API_COMBINED_BATTLERESULT = 'api_req_combined_battle/battleresult'
const API_PORT = 'api_port/port'

// research.md §4 で挙げた、出撃 1 回を再構成するのに必要な API
const DUMP_TARGETS = [
  API_MAP_START,
  API_MAP_NEXT,
  API_BATTLERESULT,
  API_COMBINED_BATTLERESULT,
  API_PORT,
]

/*
   ファイルへのダンプは副作用なので、reducer から直接 import しない。

   静的 import にすると reducer をテストするだけで fs と
   window.APPDATA_PATH が必要になってしまう。
   副作用の実行主体を差し替え可能にしておくことで、
   reducer は純粋関数のままテストできる。
 */
let dumpSink = null

const setDumpSink = sink => {
  dumpSink = sink
}

/*
   辺ID → マス文字の変換には poi の store.fcd.map が要る。
   poi はプラグイン reducer の第3引数に root state を渡しているため、
   provider にその root state を渡して route を取り出す。
   reducer 実行中に getStore() を直接呼ぶと、ネストした combineReducers が
   キャッシュをプラグイン state に差し替えており fcd を読めない。

   poi 依存のデータ取得を純粋ロジックから分けるため、参照関数自体は
   dumpSink と同じ要領で index.es から注入する。
   （これを「純粋にする」ために変換を表示時へ動かすと、辺→マスが多対一である以上
     到達判定を誤る。plan.md の「マス文字の変換タイミング = 記録時」を参照）

   未設定なら null を返し、resolveSpot が "?23" にフォールバックする。
 */
let routeTableProvider = () => null

const setRouteTableProvider = provider => {
  routeTableProvider = provider ?? (() => null)
}

const getRouteTableFor = (mapId, rootState) => {
  try {
    return routeTableProvider(mapId, rootState) ?? null
  } catch (err) {
    console.error('[drop-counter] route テーブルの取得に失敗しました', err)
    return null
  }
}

const initState = {
  sessions: [],
  // 記録先セッション。null の間は出撃を記録しない
  activeSessionId: null,
  records: [],
  // 出撃中の作りかけレコード。永続化対象外
  inFlight: null,
  // 直近に観測した対象 API を新しい順に保持する。UI の動作確認用
  observed: [],
  // 永続状態の読み込み完了。observer は true になるまで保存しない
  ready: false,
}

const MAX_OBSERVED = 20

const isApiTarget = actionType => {
  if (!actionType.startsWith(ACTION_PREFIX)) {
    return false
  }
  return DUMP_TARGETS.includes(actionType.slice(ACTION_PREFIX.length))
}

/*
   poi は store.ext にプラグインの state を組み込む際、{} を先に置くことがある。
   そのため (state = initState) の既定引数は undefined の時しか発火せず、
   {} が渡ると initState のフィールドが生えないまま素通りしてしまう。
   毎回ここで形を整えておく。

   ⚠️ 新しいフィールドを足したら、必ずここにもフォールバックを足すこと。
   スプレッドの既定値だけでは、null や壊れた型が入ってきた時に守れない。
 */
const normalize = state => ({
  ...initState,
  ...state,
  sessions: Array.isArray(state?.sessions) ? state.sessions : [],
  records: Array.isArray(state?.records) ? state.records : [],
  observed: Array.isArray(state?.observed) ? state.observed : [],
  activeSessionId: state?.activeSessionId ?? null,
  inFlight: state?.inFlight ?? null,
  ready: state?.ready === true,
})

const findSession = (state, sessionId) =>
  state.sessions.find(s => s.id === sessionId) ?? null

const getActiveSession = state =>
  state.activeSessionId == null ? null : findSession(state, state.activeSessionId)

/*
   ダンプの失敗で dispatch 全体を落とさないよう境界を張る。
   reducer が throw すると poi のタブごと壊れる。
 */
const runDumpSink = action => {
  try {
    dumpSink?.(action)
  } catch (err) {
    console.error('[drop-counter] ダンプに失敗しました', err)
  }
}

const pushObserved = (state, path) => ({
  ...state,
  observed: [{ path, at: Date.now() }, ...state.observed].slice(0, MAX_OBSERVED),
})

/*
   出撃開始。activeSessionId が null、または目標マップ以外なら記録しない。
 */
const handleMapStart = (state, body, now, rootState) => {
  const session = getActiveSession(state)
  if (!session) {
    return state
  }
  const mapId = toMapKey(body?.api_maparea_id, body?.api_mapinfo_no)
  if (mapId !== session.mapId) {
    return { ...state, inFlight: null }
  }
  return {
    ...state,
    inFlight: startSortie({
      body,
      session,
      routeTable: getRouteTableFor(mapId, rootState),
      now,
    }),
  }
}

const handleMapNext = (state, body, rootState) => {
  if (!state.inFlight) {
    return state
  }
  return {
    ...state,
    inFlight: advanceSortie(state.inFlight, {
      body,
      routeTable: getRouteTableFor(state.inFlight.mapId, rootState),
    }),
  }
}

const handleBattleResult = (state, body) => {
  if (!state.inFlight) {
    return state
  }
  return { ...state, inFlight: recordBattle(state.inFlight, { body }) }
}

/*
   母港。出撃の確定はここ。

   api_port/port は起動時や出撃以外の操作でも飛んでくるので、
   inFlight が非 null の時だけ確定処理を行う。
   そして **処理後は無条件に inFlight をクリアする**。
   （エラーや想定外の遷移で作りかけが残り続けると、次の出撃に混ざる）

   api_material は読まない。実データで出撃消費は api_req_map/start の時点で
   既に引かれていると判明し、port 間の差分は自然回復しか含まないため
   （research.md「資材消費は出撃前に反映済み」）。
 */
const handlePort = (state, now) => {
  const next = { ...state, inFlight: null }

  if (!state.inFlight) {
    return next
  }

  // 出撃開始時のセッションで確定する。出撃中に切り替わっても記録先はぶれない
  const session = findSession(state, state.inFlight.sessionId)
  const record = finishSortie(state.inFlight, { session, now })

  return { ...next, records: [...state.records, record] }
}

const handleApiAction = (state, action, path, rootState) => {
  const body = action.body
  const now = action.time ?? Date.now()

  switch (path) {
    case API_MAP_START:
      return handleMapStart(state, body, now, rootState)
    case API_MAP_NEXT:
      return handleMapNext(state, body, rootState)
    case API_BATTLERESULT:
    case API_COMBINED_BATTLERESULT:
      return handleBattleResult(state, body)
    case API_PORT:
      return handlePort(state, now)
    default:
      return state
  }
}

const reducer = (state = initState, action, rootState) => {
  const current = normalize(state)

  switch (action.type) {
    case P_STATE_READY:
      return {
        ...initState,
        ...sanitizePState(action.pState),
        ready: true,
      }

    case SESSION_CREATE:
      return {
        ...current,
        sessions: [...current.sessions, action.session],
        activeSessionId: action.session.id,
      }

    case SESSION_SELECT:
      return { ...current, activeSessionId: action.sessionId ?? null }

    case SESSION_UPDATE:
      return {
        ...current,
        sessions: current.sessions.map(s =>
          s.id === action.sessionId ? { ...s, ...action.patch, id: s.id } : s,
        ),
      }

    case SESSION_ARCHIVE:
      return {
        ...current,
        sessions: current.sessions.map(s =>
          s.id === action.sessionId ? { ...s, archived: action.archived } : s,
        ),
        // 畳んだセッションが記録先のままだと、以後の出撃が黙って積まれる
        activeSessionId:
          action.archived && current.activeSessionId === action.sessionId
            ? null
            : current.activeSessionId,
      }

    case RECORDS_CLEAR:
      return { ...current, records: [] }

    default:
      break
  }

  if (!isApiTarget(action.type)) {
    return current
  }

  runDumpSink(action)

  const path = action.type.slice(ACTION_PREFIX.length)
  return pushObserved(handleApiAction(current, action, path, rootState), path)
}

export {
  reducer,
  initState,
  setDumpSink,
  setRouteTableProvider,
  DUMP_TARGETS,
}
