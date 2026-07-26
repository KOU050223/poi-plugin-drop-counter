import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { reducer, initState, setDumpSink } from '../redux/index.es'
import { clearRecords, pStateReady } from '../redux/actions.es'

/*
   ファイル書き込みは index.es で注入される副作用なので、
   reducer 単体のテストでは何も注入しなくてよい（fs も window も要らない）。
 */

const dumpAction = path => ({
  type: `@@Response/kcsapi/${path}`,
  body: {},
  postBody: {},
})

describe('reducer', () => {
  test('初期状態は observed を持つ', () => {
    assert.ok(Array.isArray(initState.observed))
  })

  test('undefined から初期化できる', () => {
    const next = reducer(undefined, { type: '@@INIT' })
    assert.ok(Array.isArray(next.observed))
  })

  test('poi が {} を渡してきても observed が生える', () => {
    /*
       poi は store.ext にプラグインの state を組み込む際 {} を置くことがある。
       既定引数 (state = initState) は undefined の時しか発火しないため、
       ここを守らないと UI 側で observed.length が落ちる。
     */
    const next = reducer({}, { type: '@@INIT' })
    assert.ok(Array.isArray(next.observed))
  })

  test('observed が配列でない壊れた state も直せる', () => {
    const next = reducer({ observed: null }, { type: '@@INIT' })
    assert.deepEqual(next.observed, [])
  })

  test('対象 API を観測すると observed に積まれる', () => {
    const next = reducer({ observed: [] }, dumpAction('api_req_map/start'))
    assert.equal(next.observed.length, 1)
    assert.equal(next.observed[0].path, 'api_req_map/start')
  })

  test('新しいものが先頭に来る', () => {
    const s1 = reducer({ observed: [] }, dumpAction('api_req_map/start'))
    const s2 = reducer(s1, dumpAction('api_req_map/next'))
    assert.equal(s2.observed[0].path, 'api_req_map/next')
    assert.equal(s2.observed[1].path, 'api_req_map/start')
  })

  test('対象外のアクションでは観測しない', () => {
    const before = { observed: [] }
    const next = reducer(before, { type: '@@Response/kcsapi/api_get_member/deck' })
    assert.equal(next.observed.length, 0)
  })

  test('kcsapi 以外のアクションでも壊れない', () => {
    const next = reducer({ observed: [] }, { type: '@@poi/SOMETHING' })
    assert.equal(next.observed.length, 0)
  })

  test('連合艦隊版の battleresult も対象', () => {
    const next = reducer({ observed: [] }, dumpAction('api_req_combined_battle/battleresult'))
    assert.equal(next.observed.length, 1)
  })

  test('observed は上限を超えて増え続けない', () => {
    let state = { observed: [] }
    for (let i = 0; i < 50; i += 1) {
      state = reducer(state, dumpAction('api_req_map/next'))
    }
    assert.ok(state.observed.length <= 20, `observed が ${state.observed.length} 件まで増えた`)
  })
})

describe('永続状態の復元', () => {
  test('永続対象だけを復元して ready にする', () => {
    const loaded = {
      sessions: [{ id: 's-1', name: '復元済み' }],
      activeSessionId: 's-1',
      records: [{ id: 'r-1', spots: ['A'], drops: [] }],
      inFlight: { spots: ['壊れた作りかけ'] },
      observed: [{ path: '復元してはいけない' }],
      unexpected: true,
    }

    const state = reducer(undefined, pStateReady(loaded))

    assert.deepEqual(state.sessions, loaded.sessions)
    assert.equal(state.activeSessionId, 's-1')
    assert.deepEqual(state.records, loaded.records)
    assert.equal(state.inFlight, null)
    assert.deepEqual(state.observed, [])
    assert.equal(state.ready, true)
    assert.equal('unexpected' in state, false)
  })

  test('復元値が null でも安全な空状態で ready になる', () => {
    const state = reducer(undefined, pStateReady(null))

    assert.deepEqual(state.sessions, [])
    assert.equal(state.activeSessionId, null)
    assert.deepEqual(state.records, [])
    assert.equal(state.ready, true)
  })
})

describe('記録リセット', () => {
  test('出撃レコードだけを削除し、セッション設定は残す', () => {
    const before = {
      ...initState,
      sessions: [{ id: 's-1', name: '2-2 堀り' }],
      activeSessionId: 's-1',
      records: [{ id: 'r-1', spots: ['A'], drops: [] }],
      ready: true,
    }

    const next = reducer(before, clearRecords())

    assert.deepEqual(next.records, [])
    assert.deepEqual(next.sessions, before.sessions)
    assert.equal(next.activeSessionId, 's-1')
  })

  test('出撃中の作りかけは消さず、現在の出撃記録を継続する', () => {
    const inFlight = {
      sessionId: 's-1',
      startedAt: 1000,
      mapId: '2-2',
      spots: ['C'],
      rawSpots: [3],
      battles: [],
    }
    const before = {
      ...initState,
      sessions: [{ id: 's-1' }],
      activeSessionId: 's-1',
      records: [{ id: 'r-1', spots: ['A'], drops: [] }],
      inFlight,
    }

    const next = reducer(before, clearRecords())

    assert.equal(next.inFlight, inFlight)

    const afterReturn = reducer(next, {
      ...dumpAction('api_port/port'),
      time: 2000,
    })
    assert.equal(afterReturn.records.length, 1)
    assert.equal(afterReturn.records[0].id, '1000')
    assert.equal(afterReturn.inFlight, null)
  })
})

describe('dump sink', () => {
  test('対象 API の時だけ sink が呼ばれる', () => {
    const calls = []
    setDumpSink(action => calls.push(action.type))

    reducer({ observed: [] }, dumpAction('api_req_map/start'))
    reducer({ observed: [] }, { type: '@@Response/kcsapi/api_get_member/deck' })
    reducer({ observed: [] }, { type: '@@poi/SOMETHING' })

    assert.deepEqual(calls, ['@@Response/kcsapi/api_req_map/start'])
    setDumpSink(null)
  })

  test('sink 未設定でも例外を投げない', () => {
    setDumpSink(null)
    assert.doesNotThrow(() => reducer({ observed: [] }, dumpAction('api_port/port')))
  })

  test('sink が例外を投げても reducer は state を返す', () => {
    /*
       ダンプの失敗でプラグイン全体が落ちてはいけない。
       api-dump 側でも try/catch しているが、reducer 側にも境界を置く。
     */
    setDumpSink(() => {
      throw new Error('書き込み失敗')
    })

    let next
    assert.doesNotThrow(() => {
      next = reducer({ observed: [] }, dumpAction('api_port/port'))
    })
    assert.equal(next.observed.length, 1)
    setDumpSink(null)
  })
})
