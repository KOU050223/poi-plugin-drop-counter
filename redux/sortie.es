/*
   出撃レコードの構築ロジック。

   出撃1回を、以下の API 列から1つのレコードに組み立てる（plan.md の全体像）:

     api_req_map/start   → inFlight を生成し、初手のマスを積む
     api_req_map/next    → マスを追記
     battleresult        → その時点のマスに戦闘結果を紐付ける
     api_port/port       → 確定して records へ push

   ここは純粋関数だけを置く。副作用（fcd 参照・ファイル書き込み）は
   index.es から注入される（redux/index.es の provider 参照）。
 */

import { toMapKey, resolveSpot } from './spot'


/*
   battleresult からドロップ艦の艦娘IDを取り出す。

   ⚠️ トップレベルの api_ship_id は使わない。あれは敵艦の艦種ID配列
   （1500番台）であることを実データで確認済み（research.md）。
   ドロップは api_get_ship を見る。**ドロップ無しの時はキーごと存在しない。**

   api_get_ship の中身（api_ship_id / api_ship_type / api_ship_name）は
   ドロップありの実データが未取得なので、形が違っても throw せず
   「ドロップ無し」に倒す。reducer が throw すると poi のタブごと落ちる。
 */
const extractDrops = body => {
  const getShip = body?.api_get_ship
  if (!getShip) {
    return []
  }
  // 単体オブジェクトで来る想定だが、配列で来ても拾えるようにしておく
  const entries = Array.isArray(getShip) ? getShip : [getShip]
  const ids = []
  for (const entry of entries) {
    const id = entry?.api_ship_id
    if (typeof id === 'number') {
      ids.push(id)
    }
  }
  return ids
}

/*
   api_req_map/start から出撃中レコード（inFlight）を作る。

   start の api_no も辺ID。ここで spots に積み忘れると初手のマスが
   丸ごと欠落する（plan.md Step 2 の注意書き）。
 */
const startSortie = ({ body, session, routeTable, now }) => {
  const mapId = toMapKey(body?.api_maparea_id, body?.api_mapinfo_no)
  const apiNo = body?.api_no

  return {
    sessionId: session.id,
    startedAt: now,
    mapId,
    // 記録時にマス文字へ正規化する。辺→マスは多対一なので生の api_no では判定できない
    spots: [resolveSpot(routeTable, apiNo)],
    rawSpots: [apiNo],
    // 戦闘ごとの結果。永続化されるのは port で畳んだ後の rank / drops だけ
    battles: [],
  }
}

/*
   api_req_map/next で進んだマスを追記する。
 */
const advanceSortie = (inFlight, { body, routeTable }) => {
  const apiNo = body?.api_no
  return {
    ...inFlight,
    spots: [...inFlight.spots, resolveSpot(routeTable, apiNo)],
    rawSpots: [...inFlight.rawSpots, apiNo],
  }
}

/*
   battleresult を、その時点で居るマスに紐付けて積む。

   「最後の戦闘のランク＝目標マスのランク」とは限らない。
   堀りの目標マスはボスとは限らず（README）、目標マスを通過して
   さらに進むことがあるため、マスごとに持って port で選び直す。
 */
const recordBattle = (inFlight, { body }) => {
  const spot = inFlight.spots[inFlight.spots.length - 1] ?? null
  return {
    ...inFlight,
    battles: [
      ...inFlight.battles,
      {
        spot,
        rank: body?.api_win_rank ?? null,
        drops: extractDrops(body),
      },
    ],
  }
}

/*
   api_port/port で出撃を確定し、永続レコードへ畳む。

   - reached / rank はこの時点のセッションの targetSpot で確定させる。
     後から目標マスを変えても過去レコードは作り直さない（plan.md）
   - drops は「目標マスでの戦闘」の取得艦。ドロップ率の分母である
     目標マス到達回数と条件を揃える
   - rank は「目標マスでの戦闘」のランク。目標マスで戦闘が無ければ null

   資材は記録しない。実データで**出撃消費は api_req_map/start の時点で
   既に引かれており、直前の api_port/port に反映済み**と判明したため
   （research.md「資材消費は出撃前に反映済み」）。
   port 間の差分には自然回復しか残らず、消費として意味を成さない。
 */
const finishSortie = (inFlight, { session, now }) => {
  const targetSpot = session?.targetSpot ?? null
  const reached = targetSpot != null && inFlight.spots.includes(targetSpot)

  const targetBattle = targetSpot == null
    ? null
    : inFlight.battles.find(b => b.spot === targetSpot) ?? null

  // 目標マスのドロップだけを重複なくまとめる
  const drops = [...new Set(targetBattle?.drops ?? [])]

  return {
    id: String(inFlight.startedAt),
    sessionId: inFlight.sessionId,
    startedAt: inFlight.startedAt,
    endedAt: now,
    mapId: inFlight.mapId,
    spots: inFlight.spots,
    rawSpots: inFlight.rawSpots,
    reached,
    rank: targetBattle?.rank ?? null,
    drops,
    // 未到達なら最終マス。到達したなら null（撤退マス集計の対象外）
    retreatedAt: reached ? null : inFlight.spots[inFlight.spots.length - 1] ?? null,
  }
}

export {
  extractDrops,
  startSortie,
  advanceSortie,
  recordBattle,
  finishSortie,
}
