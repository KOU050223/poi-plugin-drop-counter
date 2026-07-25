/*
   store から プラグインの state を取り出す selector 群。

   React を import しないので、依存ゼロでテストできる。
   views/ はここから import して useSelector に渡すだけにする。
 */

const PACKAGE_NAME = 'poi-plugin-drop-counter'

// 毎回新しい配列を返すと useSelector が再描画し続けるので固定の空配列を使う
const EMPTY = []
const EMPTY_OBJECT = {}

/*
   reducer の state は store.ext[パッケージ名]._ に入る。**`_` が要る。**

   poi はプラグインの reducer をそのまま組み込まず、
   combineReducers({ _: func }) で包んでから ext にぶら下げる
   （poi 本体 views/redux/reducer-factory.ts の secureExtensionConfig）。
   そのため state が 1 段深くなる。
   poi 本体の extensionSelectorFactory も get(state.ext, [key, '_']) と読んでいる。

   ⚠️ `_` を忘れると常に undefined を引き、下のフォールバックが効いて
   「まだ何も届いていない」状態と完全に同じ見た目になる。
   Step 1 でこれに気付けなかったのは、観測ゼロと区別が付かなかったため。

   package.json で poiPlugin.id を省略しているのでキーはパッケージ名そのもの。
   キーは存在するが中身が {} というタイミングがあるので、
   「キーの有無」ではなくフィールド単位でフォールバックする。
 */
const extSelector = state => state.ext?.[PACKAGE_NAME]?._

const recordsSelector = state => {
  const records = extSelector(state)?.records
  return Array.isArray(records) ? records : EMPTY
}

const sessionsSelector = state => {
  const sessions = extSelector(state)?.sessions
  return Array.isArray(sessions) ? sessions : EMPTY
}

const activeSessionIdSelector = state => extSelector(state)?.activeSessionId ?? null

const inFlightSelector = state => extSelector(state)?.inFlight ?? null

const fcdMapSelector = state => state.fcd?.map ?? null

const masterShipsSelector = state => state.const?.$ships ?? EMPTY_OBJECT

const resolveShipName = (masterShips, shipId) =>
  masterShips?.[shipId]?.api_name ?? `艦娘 #${shipId}`

const activeSessionSelector = state => {
  const id = activeSessionIdSelector(state)
  if (id == null) {
    return null
  }
  return sessionsSelector(state).find(s => s.id === id) ?? null
}

export {
  PACKAGE_NAME,
  extSelector,
  recordsSelector,
  sessionsSelector,
  activeSessionIdSelector,
  inFlightSelector,
  activeSessionSelector,
  fcdMapSelector,
  masterShipsSelector,
  resolveShipName,
}
