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
const masterMapareasSelector = state => state.const?.$mapareas ?? EMPTY_OBJECT

const resolveShipName = (masterShips, shipId) =>
  masterShips?.[shipId]?.api_name ?? `艦娘 #${shipId}`

const getShipOptions = masterShips => {
  if (!masterShips || typeof masterShips !== 'object') {
    return []
  }
  const remodeledIds = new Set(
    Object.values(masterShips)
      .map(ship => Number(ship?.api_aftershipid))
      .filter(id => Number.isFinite(id) && id > 0),
  )
  return Object.entries(masterShips)
    .filter(([key, ship]) => {
      const id = ship?.api_id ?? Number(key)
      return (
        ship?.api_sortno > 0 &&
        typeof ship.api_name === 'string' &&
        ship.api_name.length > 0 &&
        !remodeledIds.has(id)
      )
    })
    .map(([key, ship]) => ({
      id: ship.api_id ?? Number(key),
      name: ship.api_name,
      yomi: typeof ship.api_yomi === 'string' ? ship.api_yomi : '',
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ja'))
}

const normalizeSearchText = value =>
  String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('ja')

const shipMatchesQuery = (query, ship) => {
  const normalizedQuery = normalizeSearchText(query)
  return (
    normalizedQuery.length === 0 ||
    normalizeSearchText(ship?.name).includes(normalizedQuery) ||
    normalizeSearchText(ship?.yomi).includes(normalizedQuery)
  )
}

const increment = (counts, key) => {
  if (key != null) {
    counts[key] = (counts[key] ?? 0) + 1
  }
}

const summarizeRecords = (records, sessionId, targetShipIds = []) => {
  const summary = {
    sorties: 0,
    reached: 0,
    reachRate: 0,
    ranks: {},
    retreats: {},
    drops: {},
    targetDrops: 0,
    targetDropRate: 0,
  }
  if (sessionId == null || !Array.isArray(records)) {
    return summary
  }

  for (const record of records) {
    if (record?.sessionId !== sessionId) {
      continue
    }
    summary.sorties += 1
    if (record.reached) {
      summary.reached += 1
      increment(summary.ranks, record.rank)
    } else {
      increment(summary.retreats, record.retreatedAt)
    }
    for (const shipId of record.drops ?? []) {
      increment(summary.drops, shipId)
      if (targetShipIds.includes(shipId)) {
        summary.targetDrops += 1
      }
    }
  }
  summary.reachRate = summary.sorties === 0 ? 0 : summary.reached / summary.sorties
  summary.targetDropRate = summary.reached === 0 ? 0 : summary.targetDrops / summary.reached
  return summary
}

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
  masterMapareasSelector,
  resolveShipName,
  getShipOptions,
  shipMatchesQuery,
  summarizeRecords,
}
