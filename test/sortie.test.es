import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { reducer, setRouteTableProvider } from '../redux/index.es'
import { createSession, selectSession, archiveSession } from '../redux/actions.es'
import {
  parseMaterials,
  diffMaterials,
  judgeMaterialsConfidence,
  extractDrops,
} from '../redux/sortie.es'

/*
   出撃 1 回を、実データ（api-dump.json、2-2 の 1 出撃）と同じ形の
   アクション列で再現する。reducer は純粋関数なので poi は要らない。
 */

// 2-2 の route テーブル（抜粋）。辺ID → [出発マス, 到着マス]
const ROUTE_2_2 = {
  1: [null, 'A'],
  2: ['A', 'B'],
  3: [null, 'C'],
  11: ['E', 'K'],
  23: [null, 'Q'],
}

const withRoute = (table = ROUTE_2_2) => {
  setRouteTableProvider(() => table)
}

const api = (path, body, time = 1000) => ({
  type: `@@Response/kcsapi/${path}`,
  body,
  postBody: {},
  time,
})

const materialBody = fuel => ({
  api_material: [
    { api_id: 1, api_value: fuel },
    { api_id: 2, api_value: 25660 },
    { api_id: 3, api_value: 26431 },
    { api_id: 4, api_value: 10212 },
    { api_id: 5, api_value: 288 },
    { api_id: 6, api_value: 472 },
    { api_id: 7, api_value: 263 },
    { api_id: 8, api_value: 40 },
  ],
})

const mapStart = (apiNo, time = 1000) =>
  api('api_req_map/start', {
    api_maparea_id: 2,
    api_mapinfo_no: 2,
    api_no: apiNo,
  }, time)

const mapNext = (apiNo, time = 2000) =>
  api('api_req_map/next', {
    api_maparea_id: 2,
    api_mapinfo_no: 2,
    api_no: apiNo,
  }, time)

const battleResult = (rank, getShip = undefined) =>
  api('api_req_sortie/battleresult', {
    // 実データで確認済み: これは敵艦の艦種ID。ドロップではない
    api_ship_id: [1513, 1513, 1518],
    api_win_rank: rank,
    api_get_flag: [0, 0, 0],
    ...(getShip ? { api_get_ship: getShip } : {}),
  })

const port = (fuel = 17132, time = 9000) => api('api_port/port', materialBody(fuel), time)

/*
   セッションを作り、記録が有効な状態を用意する。
 */
const withSession = ({ targetSpot = 'K' } = {}) => {
  let state = reducer(undefined, { type: '@@INIT' })
  return reducer(
    state,
    createSession({ id: 's-1', name: '2-2 堀り', mapId: '2-2', targetSpot, createdAt: 1 }),
  )
}

describe('parseMaterials', () => {
  test('api_id で 8 資材すべてを引ける', () => {
    const m = parseMaterials(materialBody(17129).api_material)
    assert.equal(m.fuel, 17129)
    assert.equal(m.ammo, 25660)
    assert.equal(m.instantRepair, 472)
    assert.equal(m.improvementMaterial, 40)
  })

  test('並び順に依存しない', () => {
    const m = parseMaterials([
      { api_id: 4, api_value: 100 },
      { api_id: 1, api_value: 200 },
    ])
    assert.equal(m.fuel, 200)
    assert.equal(m.bauxite, 100)
  })

  test('api_material が無くても 8 キーが 0 で揃う', () => {
    const m = parseMaterials(undefined)
    assert.equal(m.fuel, 0)
    assert.equal(m.improvementMaterial, 0)
  })
})

describe('diffMaterials', () => {
  test('増えた分も素直に正の値になる', () => {
    // 実データで出撃前後に燃料が増えていた例（自然回復・遠征帰投が混ざる）
    const d = diffMaterials({ fuel: 17129 }, { fuel: 17132 })
    assert.equal(d.fuel, 3)
  })

  test('基準点が null なら現在値がそのまま入る（unknown で扱う値）', () => {
    /*
       これは差分ではないので、そのまま合計に入れてはいけない。
       judgeMaterialsConfidence が 'unknown' を返して集計側に伝える。
     */
    const d = diffMaterials(null, { fuel: 17132 })
    assert.equal(d.fuel, 17132)
    assert.equal(judgeMaterialsConfidence(d, false), 'unknown')
  })
})

describe('judgeMaterialsConfidence', () => {
  test('基準点が無ければ unknown（差分ではなく現在値が入っている）', () => {
    assert.equal(judgeMaterialsConfidence({ fuel: 17132, ammo: 25660 }, false), 'unknown')
  })

  test('燃料が増えていたら contaminated', () => {
    // 実データで観測した 17129 → 17132 のケース
    assert.equal(judgeMaterialsConfidence({ fuel: 3, ammo: -420 }, true), 'contaminated')
  })

  test('弾薬が増えていたら contaminated', () => {
    assert.equal(judgeMaterialsConfidence({ fuel: -350, ammo: 65 }, true), 'contaminated')
  })

  test('燃料・弾薬がどちらも減っていれば reliable', () => {
    assert.equal(judgeMaterialsConfidence({ fuel: -350, ammo: -420 }, true), 'reliable')
  })

  test('鋼材やボーキが増えていても reliable のまま', () => {
    /*
       鋼材・ボーキは出撃で動かないことがあり、遠征帰投と区別が付かない。
       ここまで見ると遠征を回しながらの通常プレイで全レコードが
       contaminated になり、ラベルの情報量がゼロになる。
     */
    const diff = { fuel: -350, ammo: -420, steel: 500, bauxite: 120 }
    assert.equal(judgeMaterialsConfidence(diff, true), 'reliable')
  })

  test('燃料・弾薬が横ばい（0）でも reliable', () => {
    // 増えた証拠が無いので contaminated とは言えない
    assert.equal(judgeMaterialsConfidence({ fuel: 0, ammo: 0 }, true), 'reliable')
  })
})

describe('extractDrops', () => {
  test('api_get_ship が無ければドロップ無し', () => {
    assert.deepEqual(extractDrops({ api_ship_id: [1513, 1518] }), [])
  })

  test('api_get_ship からドロップ艦IDを取る', () => {
    assert.deepEqual(extractDrops({ api_get_ship: { api_ship_id: 530 } }), [530])
  })

  test('想定外の形でも throw せずドロップ無しに倒す', () => {
    // reducer が throw すると poi のタブごと落ちるため
    assert.deepEqual(extractDrops({ api_get_ship: { api_ship_name: '桐' } }), [])
    assert.deepEqual(extractDrops({ api_get_ship: 'unexpected' }), [])
  })
})

describe('セッション', () => {
  test('作成すると自動でアクティブになる', () => {
    const state = withSession()
    assert.equal(state.activeSessionId, 's-1')
    assert.equal(state.sessions.length, 1)
  })

  test('null を選ぶと記録が止まる', () => {
    const state = reducer(withSession(), selectSession(null))
    assert.equal(state.activeSessionId, null)
  })

  test('アーカイブするとアクティブから外れる', () => {
    // 畳んだセッションに以後の出撃が黙って積まれないように
    const state = reducer(withSession(), archiveSession('s-1'))
    assert.equal(state.activeSessionId, null)
    assert.equal(state.sessions[0].archived, true)
  })

  test('更新しても id は書き換わらない', () => {
    const state = reducer(
      withSession(),
      { type: '@@drop-counter/session/update', sessionId: 's-1', patch: { id: 'x', targetSpot: 'Q' } },
    )
    assert.equal(state.sessions[0].id, 's-1')
    assert.equal(state.sessions[0].targetSpot, 'Q')
  })
})

describe('出撃レコードの構築', () => {
  test('start から port まででレコードが 1 件積まれる', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })

    state = reducer(state, port(17129, 500))    // 出撃前の母港（基準点）
    state = reducer(state, mapStart(3, 1000))   // 辺3 -> C
    state = reducer(state, mapNext(11, 2000))   // 辺11 -> K（目標マス）
    state = reducer(state, battleResult('S'))
    state = reducer(state, port(17132, 9000))

    assert.equal(state.records.length, 1)
    const r = state.records[0]
    assert.deepEqual(r.spots, ['C', 'K'])
    assert.deepEqual(r.rawSpots, [3, 11])
    assert.equal(r.reached, true)
    assert.equal(r.rank, 'S')
    assert.equal(r.retreatedAt, null)
    assert.equal(r.sessionId, 's-1')
    assert.equal(r.startedAt, 1000)
    assert.equal(r.endedAt, 9000)
    assert.equal(r.materials.fuel, 3)
    assert.equal(state.inFlight, null)
  })

  test('資材の信頼度がレコードに載る', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })

    // 出撃前 17129 → 出撃後 17132。燃料が増えているので混入の証拠あり
    state = reducer(state, port(17129, 500))
    state = reducer(state, mapStart(11, 1000))
    state = reducer(state, port(17132, 9000))

    assert.equal(state.records[0].materialsConfidence, 'contaminated')
  })

  test('燃料が減った出撃なら reliable', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, port(17500, 500))
    state = reducer(state, mapStart(11, 1000))
    state = reducer(state, port(17150, 9000))

    const r = state.records[0]
    assert.equal(r.materials.fuel, -350)
    assert.equal(r.materialsConfidence, 'reliable')
  })

  test('基準点となる port を観測していなければ unknown', () => {
    // poi 起動直後にいきなり出撃した場合など
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, mapStart(11, 1000))
    state = reducer(state, port(17132, 9000))

    assert.equal(state.records[0].materialsConfidence, 'unknown')
  })

  test('start の api_no も spots に積まれる（初手のマスが欠落しない）', () => {
    withRoute()
    let state = withSession()
    state = reducer(state, mapStart(3))
    assert.deepEqual(state.inFlight.spots, ['C'])
  })

  test('目標マスに届かなければ未到達・最終マスが撤退マスになる', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, mapStart(1))   // A
    state = reducer(state, mapNext(2))    // B
    state = reducer(state, port())

    const r = state.records[0]
    assert.equal(r.reached, false)
    assert.equal(r.retreatedAt, 'B')
    assert.equal(r.rank, null)
  })

  test('目標マスがボスでなくても、目標マスの戦闘のランクを採る', () => {
    /*
       堀りの目標マスはボスとは限らない。通過してさらに進むことがあるので
       「最後の battleresult のランク」を採ると別のマスの結果が混ざる。
     */
    withRoute()
    let state = withSession({ targetSpot: 'B' })
    state = reducer(state, mapStart(1))       // A
    state = reducer(state, mapNext(2))        // B（目標マス）
    state = reducer(state, battleResult('S'))
    state = reducer(state, mapNext(11))       // K（さらに先へ）
    state = reducer(state, battleResult('C'))
    state = reducer(state, port())

    const r = state.records[0]
    assert.equal(r.reached, true)
    assert.equal(r.rank, 'S', '目標マス B のランクを採るべき')
  })

  test('ドロップは全戦闘から重複なく集める', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, mapStart(1))
    state = reducer(state, battleResult('S', { api_ship_id: 530 }))
    state = reducer(state, mapNext(11))
    state = reducer(state, battleResult('A', { api_ship_id: 530 }))
    state = reducer(state, port())

    assert.deepEqual(state.records[0].drops, [530])
  })

  test('連合艦隊の battleresult も同じ経路で拾う', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, mapStart(11))
    state = reducer(
      state,
      api('api_req_combined_battle/battleresult', {
        api_win_rank: 'S',
        api_get_ship: { api_ship_id: 531 },
      }),
    )
    state = reducer(state, port())

    assert.equal(state.records[0].rank, 'S')
    assert.deepEqual(state.records[0].drops, [531])
  })
})

describe('記録の ON/OFF', () => {
  test('activeSessionId が null なら出撃を記録しない', () => {
    withRoute()
    let state = reducer(undefined, { type: '@@INIT' })
    state = reducer(state, mapStart(3))
    state = reducer(state, mapNext(11))
    state = reducer(state, battleResult('S'))
    state = reducer(state, port())

    assert.equal(state.inFlight, null)
    assert.equal(state.records.length, 0)
  })

  test('記録 OFF でも lastMaterials は更新される', () => {
    // OFF 中に動いた資材を、次の出撃の消費として計上しないため
    let state = reducer(undefined, { type: '@@INIT' })
    state = reducer(state, port(17000))
    assert.equal(state.lastMaterials.fuel, 17000)
  })
})

describe('api_port/port の防御', () => {
  test('出撃していない時の port ではレコードが増えない', () => {
    // 起動時や母港操作でも port は飛んでくる
    let state = withSession()
    state = reducer(state, port(17129))
    state = reducer(state, port(17130))
    assert.equal(state.records.length, 0)
  })

  test('port のあと inFlight は必ずクリアされる', () => {
    withRoute()
    let state = withSession()
    state = reducer(state, mapStart(3))
    assert.ok(state.inFlight)
    state = reducer(state, port())
    assert.equal(state.inFlight, null)
  })

  test('出撃を 2 回すると 2 件積まれる', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    for (const t of [1000, 2000]) {
      state = reducer(state, mapStart(11, t))
      state = reducer(state, battleResult('S'))
      state = reducer(state, port(17000, t + 500))
    }
    assert.equal(state.records.length, 2)
    assert.notEqual(state.records[0].id, state.records[1].id)
  })
})

describe('マス文字が解決できない場合', () => {
  test('route テーブルが無ければ "?23" 形式で残る', () => {
    // 新イベント直後は fcd が未整備。あとから再解決できるよう辺IDを残す
    setRouteTableProvider(() => null)
    let state = withSession({ targetSpot: 'Q' })
    state = reducer(state, mapStart(23))
    state = reducer(state, port())

    const r = state.records[0]
    assert.deepEqual(r.spots, ['?23'])
    assert.deepEqual(r.rawSpots, [23])
    assert.equal(r.reached, false)
  })

  test('provider が例外を投げても reducer は落ちない', () => {
    setRouteTableProvider(() => {
      throw new Error('fcd 未取得')
    })
    let state = withSession()
    assert.doesNotThrow(() => {
      state = reducer(state, mapStart(3))
    })
    assert.deepEqual(state.inFlight.spots, ['?3'])
    withRoute()
  })
})

describe('壊れた state からの復帰', () => {
  test('poi が {} を渡してきても新フィールドが生える', () => {
    const next = reducer({}, { type: '@@INIT' })
    assert.deepEqual(next.sessions, [])
    assert.deepEqual(next.records, [])
    assert.equal(next.activeSessionId, null)
    assert.equal(next.inFlight, null)
    assert.equal(next.lastMaterials, null)
  })

  test('sessions / records が配列でなくても直せる', () => {
    const next = reducer({ sessions: null, records: 'broken' }, { type: '@@INIT' })
    assert.deepEqual(next.sessions, [])
    assert.deepEqual(next.records, [])
  })

  test('{} 相当の state に出撃アクションを流しても落ちない', () => {
    withRoute()
    let state = {}
    assert.doesNotThrow(() => {
      state = reducer(state, mapStart(3))
      state = reducer(state, mapNext(11))
      state = reducer(state, battleResult('S'))
      state = reducer(state, port())
    })
    // セッションが無いので記録はされない
    assert.equal(state.records.length, 0)
  })
})
