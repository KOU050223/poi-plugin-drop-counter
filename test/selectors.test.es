import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { reducer } from '../redux/index.es'
import { createSession } from '../redux/actions.es'
import {
  PACKAGE_NAME,
  recordsSelector,
  sessionsSelector,
  activeSessionIdSelector,
  activeSessionSelector,
} from '../selectors/index.es'
import * as selectors from '../selectors/index.es'

/*
   poi が プラグインの state を store に組み込む形を再現する。

   poi はプラグインの reducer をそのまま使わず、
   combineReducers({ _: func }) で包んでから ext[パッケージ名] に置く
   （poi 本体 views/redux/reducer-factory.ts の secureExtensionConfig）。
   結果、state は ext[パッケージ名]._ と 1 段深くなる。

   ここを間違えると selector が常に undefined を引き、
   フォールバックが効いて「まだ何も届いていない」状態と区別が付かなくなる。
   実際、ボタンを押しても画面が変わらない不具合の原因がこれだった。
 */
const asPoiStore = pluginState => ({
  ext: {
    [PACKAGE_NAME]: { _: pluginState },
  },
})

/*
   poi の secureExtensionConfig と同じ包み方をした reducer。
   selector と reducer の噛み合わせをここで検証する。
 */
const wrappedReducer = (state, action) => ({ _: reducer(state?._, action) })

describe('poi の store 形状（ext[key]._）', () => {
  test('reducer の出力が selector で読める', () => {
    // 包み方と読み方が食い違っていないことを、実物の reducer で確かめる
    let wrapped = wrappedReducer(undefined, { type: '@@INIT' })
    wrapped = wrappedReducer(wrapped, createSession({ id: 's-1', name: '堀り' }))

    const store = { ext: { [PACKAGE_NAME]: wrapped } }

    assert.equal(activeSessionIdSelector(store), 's-1')
    assert.equal(sessionsSelector(store).length, 1)
    assert.equal(activeSessionSelector(store).name, '堀り')
  })

  test('`_` を挟まない形では読めない（退行検知）', () => {
    /*
       この形で読めてしまうなら selector が `_` を見ていない。
       実機では常に空表示になり、しかも「観測ゼロ」と見分けが付かない。
     */
    const wrongShape = {
      ext: { [PACKAGE_NAME]: { sessions: [{ id: 's-1' }], activeSessionId: 's-1' } },
    }
    assert.equal(activeSessionIdSelector(wrongShape), null)
    assert.deepEqual(sessionsSelector(wrongShape), [])
  })
})

describe('selector のフォールバック', () => {
  test('プラグインの state がまだ無くても落ちない', () => {
    assert.deepEqual(recordsSelector({ ext: {} }), [])
    assert.deepEqual(sessionsSelector({}), [])
    assert.equal(activeSessionIdSelector({ ext: {} }), null)
    assert.equal(activeSessionSelector({ ext: {} }), null)
    assert.deepEqual(selectors.masterMapareasSelector({}), {})
  })

  test('中身が {} のタイミングでも落ちない', () => {
    // poi は ext[key] に {} を先に置くことがある
    const store = { ext: { [PACKAGE_NAME]: {} } }
    assert.deepEqual(recordsSelector(store), [])
    assert.equal(activeSessionIdSelector(store), null)
  })

  test('配列でない壊れた値でも配列を返す', () => {
    const store = asPoiStore({ records: null, sessions: 'broken' })
    assert.deepEqual(recordsSelector(store), [])
    assert.deepEqual(sessionsSelector(store), [])
  })

  test('同じ空配列を返す（useSelector が再描画し続けない）', () => {
    // 毎回新しい [] を返すと参照が変わり、無限に再描画される
    assert.equal(recordsSelector({ ext: {} }), recordsSelector({ ext: {} }))
  })

  test('アクティブでないセッションは activeSessionSelector で引けない', () => {
    const store = asPoiStore({
      sessions: [{ id: 's-1' }, { id: 's-2' }],
      activeSessionId: null,
    })
    assert.equal(activeSessionSelector(store), null)
  })

  test('poiの海域マスタを取得する', () => {
    const mapareas = { 62: { api_id: 62, api_type: 1 } }

    assert.equal(selectors.masterMapareasSelector({ const: { $mapareas: mapareas } }), mapareas)
  })
})

describe('艦娘名の表示', () => {
  test('艦娘IDをマスタデータの名前へ変換する', () => {
    const ships = {
      34: { api_id: 34, api_name: '暁' },
      71: { api_id: 71, api_name: '利根' },
    }
    assert.equal(selectors.resolveShipName(ships, 71), '利根')
    assert.equal(selectors.resolveShipName(ships, 34), '暁')
  })

  test('マスタに無い艦娘も空表示にせずIDを識別できる', () => {
    assert.equal(selectors.resolveShipName({}, 530), '艦娘 #530')
  })

  test('敵艦と改装後の艦を除き、改装前の味方艦だけを候補にする', () => {
    const ships = {
      34: {
        api_id: 34,
        api_sortno: 71,
        api_name: '暁',
        api_yomi: 'あかつき',
        api_aftershipid: '234',
      },
      71: {
        api_id: 71,
        api_sortno: 63,
        api_name: '利根',
        api_yomi: 'とね',
        api_aftershipid: '188',
      },
      188: {
        api_id: 188,
        api_sortno: 63,
        api_name: '利根改',
        api_yomi: 'とね',
        api_aftershipid: '0',
      },
      234: {
        api_id: 234,
        api_sortno: 71,
        api_name: '暁改',
        api_yomi: 'あかつき',
        api_aftershipid: '0',
      },
      501: {
        api_id: 501,
        api_name: '駆逐イ級',
        api_yomi: '-',
      },
    }

    assert.deepEqual(selectors.getShipOptions(ships), [
      { id: 34, name: '暁', yomi: 'あかつき' },
      { id: 71, name: '利根', yomi: 'とね' },
    ])
  })

  test('艦名または読み仮名で検索できる', () => {
    const ship = { id: 34, name: '暁', yomi: 'あかつき' }

    assert.equal(selectors.shipMatchesQuery('暁', ship), true)
    assert.equal(selectors.shipMatchesQuery('かつ', ship), true)
    assert.equal(selectors.shipMatchesQuery('利根', ship), false)
  })
})

describe('出撃集計', () => {
  const records = [
    { sessionId: 's-1', reached: true, rank: 'S', retreatedAt: null, drops: [71] },
    { sessionId: 's-1', reached: true, rank: 'A', retreatedAt: null, drops: [71, 34] },
    { sessionId: 's-1', reached: false, rank: null, retreatedAt: 'Q', drops: [] },
    { sessionId: 's-1', reached: false, rank: null, retreatedAt: 'Q', drops: [45] },
    { sessionId: 's-2', reached: true, rank: 'S', retreatedAt: null, drops: [999] },
  ]

  test('指定セッションの出撃数・到達数・到達率を算出する', () => {
    const summary = selectors.summarizeRecords(records, 's-1')

    assert.equal(summary.sorties, 4)
    assert.equal(summary.reached, 2)
    assert.equal(summary.reachRate, 0.5)
  })

  test('到達した出撃を勝利ランク別に数える', () => {
    const summary = selectors.summarizeRecords(records, 's-1')

    assert.deepEqual(summary.ranks, { S: 1, A: 1 })
  })

  test('未到達の出撃を撤退マス別に数える', () => {
    const summary = selectors.summarizeRecords(records, 's-1')

    assert.deepEqual(summary.retreats, { Q: 2 })
  })

  test('ドロップ艦を艦娘ID別に数える', () => {
    const summary = selectors.summarizeRecords(records, 's-1')

    assert.deepEqual(summary.drops, { 34: 1, 45: 1, 71: 2 })
  })

  test('目標艦のドロップ数と到達あたりのドロップ率を算出する', () => {
    const summary = selectors.summarizeRecords(records, 's-1', [71, 34])

    assert.equal(summary.targetDrops, 3)
    assert.equal(summary.targetDropRate, 1.5)
  })

  test('セッション未選択なら空の集計を返す', () => {
    assert.deepEqual(selectors.summarizeRecords(records, null), {
      sorties: 0,
      reached: 0,
      reachRate: 0,
      ranks: {},
      retreats: {},
      drops: {},
      targetDrops: 0,
      targetDropRate: 0,
    })
  })
})
