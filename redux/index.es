const ACTION_PREFIX = '@@Response/kcsapi/'

// research.md §4 で挙げた、出撃 1 回を再構成するのに必要な API
const DUMP_TARGETS = [
  'api_req_map/start',
  'api_req_map/next',
  'api_req_sortie/battleresult',
  'api_req_combined_battle/battleresult',
  'api_port/port',
]

/*
   ファイルへのダンプは副作用なので、reducer から直接 import しない。

   静的 import にすると reducer をテストするだけで fs-extra と
   window.APPDATA_PATH が必要になってしまう。
   副作用の実行主体を差し替え可能にしておくことで、
   reducer は純粋関数のままテストできる。
 */
let dumpSink = null

const setDumpSink = sink => {
  dumpSink = sink
}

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

/*
   poi は store.ext にプラグインの state を組み込む際、{} を先に置くことがある。
   そのため (state = initState) の既定引数は undefined の時しか発火せず、
   {} が渡ると initState のフィールドが生えないまま素通りしてしまう。
   毎回ここで形を整えておく。
 */
const normalize = state => ({
  ...initState,
  ...state,
  observed: Array.isArray(state?.observed) ? state.observed : [],
})

const reducer = (state = initState, action) => {
  const current = normalize(state)

  if (!isDumpTarget(action.type)) {
    return current
  }

  /*
     ファイルへの追記は副作用。state には件数と概要だけ残す。
     sink 未設定（テスト時など）なら何もしない。

     ダンプの失敗で dispatch 全体を落とさないよう、ここで境界を張る。
     reducer が throw すると poi のタブごと壊れる。
   */
  try {
    dumpSink?.(action)
  } catch (err) {
    console.error('[drop-counter] ダンプに失敗しました', err)
  }

  const entry = {
    path: action.type.slice(ACTION_PREFIX.length),
    at: Date.now(),
  }

  return {
    ...current,
    observed: [entry, ...current.observed].slice(0, MAX_OBSERVED),
  }
}

export { reducer, initState, setDumpSink, DUMP_TARGETS }
