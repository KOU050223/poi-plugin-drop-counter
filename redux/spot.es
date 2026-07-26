/*
   辺ID(api_no) → マス文字(P, Q, V…) の変換。

   research.md §3 の要点:
   - API には数値の api_no しか来ない。マス文字は poi の store.fcd.map から引く
   - fcd.map[mapKey].route[api_no] = [出発マス, 到着マス]
   - api_no は「マス番号」ではなく「辺(ルート)ID」。辺 → マスは多対一
     (49-3 は 42辺 → 28マス。Q マスへは辺17と辺23の2経路)
   - よって生の api_no で到達判定してはいけない。記録時に文字へ正規化する
 */

/*
   api_maparea_id + api_mapinfo_no から fcd.map のキー("49-3" 形式)を作る。
   例: maparea 49, mapinfo 3 -> "49-3"
 */
const toMapKey = (mapareaId, mapinfoNo) => `${mapareaId}-${mapinfoNo}`

/*
   fcd.map から該当海域の route テーブルを取り出す。
   fcd は poi が後から取得するデータなので、無いことがある。
 */
const getRouteTable = (fcdMap, mapKey) => fcdMap?.[mapKey]?.route ?? null

/*
   マス文字を解決できなかった時に付ける接頭辞。

   単に String(apiNo) を返すと、実在のマス文字と見分けが付かなくなる。
   接頭辞を付けておけば
   - 集計で実在マスのカウントに混ざらない
   - 「未解決だった」ことが後から判別できる (isUnresolved)
   - 辺ID が値に残るので、fcd が届いてから再解決できる
   新イベント直後は fcd が未整備になりやすく、そこはまさに堀りが盛んな時期なので
   この期間のレコードを後から救えるようにしておく。
 */
const UNRESOLVED_PREFIX = '?'

/*
   辺ID(api_no) を マス文字へ変換する。

   - route のキーは文字列だが api_no は数値で来るので String() で引く
   - 到着マスは [1]。[0] は出発マスなので使わない
     (49-3 の route[23] = [null, "Q"] のように [0] が null の辺がある)
   - 解決できなければ "?23" の形で返す
 */
const resolveSpot = (routeTable, apiNo) => {
  const letter = routeTable?.[String(apiNo)]?.[1]
  return letter ?? `${UNRESOLVED_PREFIX}${apiNo}`
}

/*
   resolveSpot が解決できなかった値かどうか。

   集計側で「未解決マスが混ざっているセッション」を警告したり、
   fcd 取得後に rawSpots から再解決する対象を絞るのに使う。
 */
const isUnresolved = spot =>
  typeof spot === 'string' && spot.startsWith(UNRESOLVED_PREFIX)

/*
   fcd が取得される前に保存されたレコードを、現在の route で表示用に救済する。
   解決済みの値はそのまま保ち、未解決値だけ対応する rawSpots から引き直す。
 */
const resolveSpotHistory = (spots, rawSpots, routeTable) => {
  if (!Array.isArray(spots)) {
    return []
  }
  return spots.map((spot, index) => {
    if (!isUnresolved(spot)) {
      return spot
    }
    const rawSpot = rawSpots?.[index]
    return rawSpot == null ? spot : resolveSpot(routeTable, rawSpot)
  })
}

const naturalSort = (a, b) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

const getMapOptions = fcdMap =>
  fcdMap && typeof fcdMap === 'object'
    ? Object.keys(fcdMap).sort(naturalSort)
    : []

const getSpotOptions = (fcdMap, mapId) => {
  const spots = mapId == null ? null : fcdMap?.[mapId]?.spots
  if (!spots || typeof spots !== 'object') {
    return []
  }
  return Object.entries(spots)
    .filter(([, spot]) => spot?.[2] !== 'start')
    .map(([name]) => name)
    .sort(naturalSort)
}

const getSeasonLabel = month => {
  if (month === 12 || month <= 2) {
    return '冬'
  }
  if (month <= 5) {
    return '春'
  }
  if (month <= 8) {
    return '夏'
  }
  return '秋'
}

const formatMapLabel = (mapId, mapareas, now = new Date()) => {
  const match = /^(\d+)-(\d+)$/.exec(String(mapId ?? ''))
  if (!match) {
    return String(mapId ?? '')
  }
  const [, areaId, mapNo] = match
  const maparea = mapareas?.[areaId]
  if (Number(maparea?.api_type) !== 1 || Number.isNaN(now?.getTime?.())) {
    return mapId
  }
  return `${mapId} (${now.getFullYear()}${getSeasonLabel(now.getMonth() + 1)} E${Number(mapNo)}-1)`
}

export {
  toMapKey,
  getRouteTable,
  resolveSpot,
  resolveSpotHistory,
  getMapOptions,
  getSpotOptions,
  formatMapLabel,
  isUnresolved,
  UNRESOLVED_PREFIX,
}
