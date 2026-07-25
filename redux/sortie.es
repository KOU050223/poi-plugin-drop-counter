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
   api_material の api_id → レコード上のキー。

   実データで 8 要素すべて来ることを確認済み（research.md）。
   ただし配列の並び順に依存せず、api_id で引く。
 */
const MATERIAL_KEY_BY_ID = {
  1: 'fuel',
  2: 'ammo',
  3: 'steel',
  4: 'bauxite',
  5: 'instantConstruction',
  6: 'instantRepair',
  7: 'developmentMaterial',
  8: 'improvementMaterial',
}

const MATERIAL_KEYS = Object.values(MATERIAL_KEY_BY_ID)

/*
   api_material（[{api_id, api_value}, ...]）を
   {fuel: 17129, ammo: 25660, ...} の形へ変換する。

   欠けている資材は 0 ではなく「キーごと無し」にはせず、
   後の差分計算で NaN を出さないよう 0 で埋める。
 */
const parseMaterials = apiMaterial => {
  const result = {}
  for (const key of MATERIAL_KEYS) {
    result[key] = 0
  }
  if (!Array.isArray(apiMaterial)) {
    return result
  }
  for (const entry of apiMaterial) {
    const key = MATERIAL_KEY_BY_ID[entry?.api_id]
    if (key && typeof entry.api_value === 'number') {
      result[key] = entry.api_value
    }
  }
  return result
}

/*
   出撃前後の資材スナップショットから差分を取る。

   ⚠️ この差分は「出撃による消費」ではない。
   実データで出撃前後に燃料が 17129 → 17132 と *増えていた* 例があるとおり、
   自然回復・遠征帰投・任務報酬が同じ差分に混ざる（research.md の未決事項）。
   API の payload だけでは切り分けられないので、混ざったまま記録し、
   表示側で「出撃中の資材増減」として扱う。
 */
const diffMaterials = (before, after) => {
  const result = {}
  for (const key of MATERIAL_KEYS) {
    result[key] = (after?.[key] ?? 0) - (before?.[key] ?? 0)
  }
  return result
}

/*
   資材差分の信頼度。records に materialsConfidence として載せ、
   集計側が「この数字をどう見せるか」を決める材料にする。

   reliable    ... 出撃消費としてほぼ信用できる。混入の証拠が見当たらない
   contaminated... 基準点はあるが、他要因が混ざった証拠がある（燃料が増えた等）
   unknown     ... 差分として意味を成さない。基準点が無く、現在値そのものが入っている
 */
const MATERIALS_RELIABLE = 'reliable'
const MATERIALS_CONTAMINATED = 'contaminated'
const MATERIALS_UNKNOWN = 'unknown'

/*
   資材差分の信頼度を判定する。

   出撃中の資材増減には、出撃消費のほかに自然回復・遠征帰投・任務報酬が混ざる。
   API の payload だけでは切り分けられない（research.md の未決事項）ので、
   「混入したか否か」を完全には言えない。ここで判定できるのは
   **混入の証拠が観測できたか** までで、reliable も「証拠が無かった」の意。

   判定材料は燃料と弾薬に絞る:
   - この 2 つは出撃すれば必ず減る。増えていれば他要因の混入が確定する
   - 鋼材・ボーキは出撃で動かないことがあり、遠征帰投との区別が付かないので見ない
   - 全資材を対象にすると、遠征を回しながら堀る通常のプレイで
     ほぼ全レコードが contaminated になり、ラベルの情報量がゼロになる
 */
const judgeMaterialsConfidence = (diff, hasBaseline) => {
  if (!hasBaseline) {
    return MATERIALS_UNKNOWN
  }

  // 燃料・弾薬は出撃で必ず減る。
  // 増えていれば自然回復・遠征帰投が混ざった証拠
  if (diff.fuel > 0 || diff.ammo > 0) {
    return MATERIALS_CONTAMINATED
  }

  return MATERIALS_RELIABLE
}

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
   - drops は全戦闘の和。目標マス以外で出たドロップも堀りの成果なので拾う
   - rank は「目標マスでの戦闘」のランク。目標マスで戦闘が無ければ null
 */
const finishSortie = (inFlight, { session, materialsBefore, materialsAfter, now }) => {
  const targetSpot = session?.targetSpot ?? null
  const reached = targetSpot != null && inFlight.spots.includes(targetSpot)

  const targetBattle = targetSpot == null
    ? null
    : inFlight.battles.find(b => b.spot === targetSpot) ?? null

  // 全戦闘のドロップを重複なくまとめる
  const drops = [...new Set(inFlight.battles.flatMap(b => b.drops))]

  const materials = diffMaterials(materialsBefore, materialsAfter)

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
    materials,
    // 上の materials をどこまで信用してよいか。集計側の表示判断に使う
    materialsConfidence: judgeMaterialsConfidence(materials, materialsBefore != null),
  }
}

export {
  MATERIAL_KEY_BY_ID,
  MATERIAL_KEYS,
  MATERIALS_RELIABLE,
  MATERIALS_CONTAMINATED,
  MATERIALS_UNKNOWN,
  parseMaterials,
  diffMaterials,
  judgeMaterialsConfidence,
  extractDrops,
  startSortie,
  advanceSortie,
  recordBattle,
  finishSortie,
}
