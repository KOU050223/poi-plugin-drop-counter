import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { reducer, setRouteTableProvider } from '../redux/index.es'
import { createSession, selectSession, archiveSession } from '../redux/actions.es'
import { extractDrops } from '../redux/sortie.es'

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

const mapStart = (apiNo, time = 1000, mapareaId = 2, mapinfoNo = 2) =>
  api('api_req_map/start', {
    api_maparea_id: mapareaId,
    api_mapinfo_no: mapinfoNo,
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

/*
   資材は読まなくなったので body は空でよい。
   引数は呼び出し側の可読性のために残さず、時刻だけ受ける。
 */
const port = (time = 9000) => api('api_port/port', {}, time)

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

  test('【実データ】2-2 でのドロップをそのまま食わせる', () => {
    /*
       2026-07-26 の実測（api-dump.json）。架空の値ではなく実物で固定する。
       api_get_ship は単体オブジェクト（配列ではない）で、
       api_ship_id が艦娘ID。敵艦の 1500 番台とは明確に別の体系。
     */
    const tone = {
      api_ship_id: [1513, 1513, 1518, 1575, 1501, 1501], // 敵艦。使わない
      api_win_rank: 'S',
      api_get_flag: [0, 1, 0],
      api_get_ship: {
        api_ship_id: 71,
        api_ship_type: '重巡洋艦',
        api_ship_name: '利根',
        api_ship_getmes: '吾輩が利根である！',
      },
    }
    assert.deepEqual(extractDrops(tone), [71])
  })

  test('【実データ】ドロップ無しの回では api_get_ship ごと存在しない', () => {
    // 同じ出撃セットで S 勝利でもドロップが無い回。get_flag は [0,0,0]
    const noDrop = {
      api_ship_id: [1513, 1513, 1518],
      api_win_rank: 'S',
      api_get_flag: [0, 0, 0],
    }
    assert.deepEqual(extractDrops(noDrop), [])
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

    state = reducer(state, port(500))           // 出撃前の母港
    state = reducer(state, mapStart(3, 1000))   // 辺3 -> C
    state = reducer(state, mapNext(11, 2000))   // 辺11 -> K（目標マス）
    state = reducer(state, battleResult('S'))
    state = reducer(state, port(9000))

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
    assert.equal(state.inFlight, null)
  })

  test('資材はレコードに載せない', () => {
    /*
       出撃消費は api_req_map/start の時点で既に引かれており、
       直前の api_port/port に反映済み（research.md）。
       port 間の差分には自然回復しか残らず、消費として意味を成さないので
       記録しないと決めた。
     */
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, port(500))
    state = reducer(state, mapStart(11, 1000))
    state = reducer(state, port(9000))

    const r = state.records[0]
    assert.equal('materials' in r, false)
    assert.equal('materialsConfidence' in r, false)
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

  test('ドロップは目標マスの戦闘だけから集める', () => {
    withRoute()
    let state = withSession({ targetSpot: 'K' })
    state = reducer(state, mapStart(1))
    state = reducer(state, battleResult('S', { api_ship_id: 530 }))
    state = reducer(state, mapNext(11))
    state = reducer(state, battleResult('A', { api_ship_id: 531 }))
    state = reducer(state, port())

    assert.deepEqual(state.records[0].drops, [531])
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

  test('目標マップ以外への出撃は記録しない', () => {
    withRoute()
    let state = withSession()
    state = reducer(state, mapStart(3, 1000, 1, 1))
    state = reducer(state, mapNext(11))
    state = reducer(state, battleResult('S'))
    state = reducer(state, port())

    assert.equal(state.inFlight, null)
    assert.equal(state.records.length, 0)
  })

})

describe('api_port/port の防御', () => {
  test('出撃していない時の port ではレコードが増えない', () => {
    // 起動時や母港操作でも port は飛んでくる
    let state = withSession()
    state = reducer(state, port(1000))
    state = reducer(state, port(2000))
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
      state = reducer(state, port(t + 500))
    }
    assert.equal(state.records.length, 2)
    assert.notEqual(state.records[0].id, state.records[1].id)
  })
})

describe('マス文字が解決できない場合', () => {
  test('poi から渡される root state の fcd.map で解決する', () => {
    setRouteTableProvider((mapId, rootState) => rootState?.fcd?.map?.[mapId]?.route)
    const rootState = {
      fcd: {
        map: {
          '2-2': { route: ROUTE_2_2 },
        },
      },
    }
    let state = withSession({ targetSpot: 'C' })
    state = reducer(state, mapStart(3), rootState)

    assert.deepEqual(state.inFlight.spots, ['C'])
  })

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
