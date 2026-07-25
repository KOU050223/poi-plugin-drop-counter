import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'

import { getDumpFilePath, slimBody } from '../debug/api-dump.es'

describe('getDumpFilePath', () => {
  const original = globalThis.window

  before(() => {
    globalThis.window = { APPDATA_PATH: '/tmp/poi-test' }
  })

  after(() => {
    globalThis.window = original
  })

  test('APPDATA_PATH 配下のパスを返す', () => {
    assert.equal(getDumpFilePath(), '/tmp/poi-test/drop-counter/api-dump.json')
  })

  test('副作用を持たない（ディレクトリを作らない）', () => {
    /*
       UI の表示にも使うため、描画中に呼ばれても安全でなければならない。
       mkdirSync が走ると失敗時に画面ごと落ちる。
     */
    globalThis.window = { APPDATA_PATH: '/nonexistent/deeply/nested/path' }
    assert.doesNotThrow(() => getDumpFilePath())
  })

  test('APPDATA_PATH が無くても落ちない', () => {
    globalThis.window = {}
    assert.doesNotThrow(() => getDumpFilePath())
  })
})

describe('slimBody', () => {
  const portAction = body => ({ type: '@@Response/kcsapi/api_port/port', body })

  test('api_port/port から api_ship を落とす', () => {
    /*
       実測で api_ship は 160 隻分あり 1 回で数百 KB になる。
       堀りは数十回出撃するので落とさないとダンプが数十 MB に膨らむ。
     */
    const body = {
      api_material: [{ api_id: 1, api_value: 100 }],
      api_ship: new Array(160).fill({ api_id: 1 }),
      api_deck_port: [{}],
    }
    const slim = slimBody(portAction(body))
    assert.equal(slim.api_ship, undefined)
    assert.deepEqual(slim.api_material, body.api_material)
  })

  test('落としたキーの一覧を残す', () => {
    // 後から「このキーは無かった」と「落とした」を取り違えないため
    const slim = slimBody(portAction({ api_material: [], api_ship: [], api_log: [] }))
    assert.ok(slim.$omittedKeys.includes('api_ship'))
    assert.ok(slim.$omittedKeys.includes('api_log'))
    assert.ok(!slim.$omittedKeys.includes('api_material'))
  })

  test('api_port/port 以外は素通しする', () => {
    const body = { api_win_rank: 'S', api_ship_id: [1513, 1518] }
    const action = { type: '@@Response/kcsapi/api_req_sortie/battleresult', body }
    assert.equal(slimBody(action), body)
  })

  test('body が無くても落ちない', () => {
    assert.doesNotThrow(() => slimBody({ type: '@@Response/kcsapi/api_port/port' }))
  })
})
