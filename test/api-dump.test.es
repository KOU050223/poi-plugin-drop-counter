import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'

import { getDumpFilePath } from '../debug/api-dump.es'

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
