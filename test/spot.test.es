import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import * as spot from '../redux/spot.es'

const { toMapKey, getRouteTable, resolveSpot, isUnresolved } = spot

/*
   research.md §3 で実データ(fcd map.json, データ版数 2026/07/08/01)から
   確認した 49-3 の route の一部。
   架空の値ではなく実物を使うことで「関数は仕様通りだが仕様が間違っている」
   という失敗を防ぐ。
 */
const route49_3 = {
  0: [null, '1'],
  17: ['P', 'Q'],   // Q への 1 本目
  23: [null, 'Q'],  // Q への 2 本目。from が null
  24: ['O', 'R'],   // R への 1 本目
  31: ['2', 'R'],   // R への 2 本目。research.md で変換を検証済み
  38: [null, '2'],
}

const fcdMap = { '49-3': { route: route49_3, spots: {} } }

describe('toMapKey', () => {
  test('maparea と mapinfo から fcd のキーを作る', () => {
    assert.equal(toMapKey(49, 3), '49-3')
    assert.equal(toMapKey(1, 1), '1-1')
  })
})

describe('getRouteTable', () => {
  test('該当海域の route を取り出す', () => {
    assert.equal(getRouteTable(fcdMap, '49-3'), route49_3)
  })

  test('fcd 未取得なら null', () => {
    assert.equal(getRouteTable(undefined, '49-3'), null)
    assert.equal(getRouteTable(null, '49-3'), null)
  })

  test('海域データが無ければ null', () => {
    assert.equal(getRouteTable(fcdMap, '50-1'), null)
  })
})

describe('resolveSpot', () => {
  const routeTable = getRouteTable(fcdMap, '49-3')

  test('辺ID をマス文字へ変換する', () => {
    // research.md §3 で実データ検証した対応
    assert.equal(resolveSpot(routeTable, 31), 'R')
  })

  test('route が配列で来ても引ける', () => {
    /*
       poi 本体（views/components/info/map-reminder.tsx）は
       `allMaps?.[mapKey]?.route ?? []` と配列で既定値を置いており、
       route はオブジェクトとは限らない。
       JS は配列の添字も文字列に寄せるので String(apiNo) で両方引けるが、
       意図せず壊さないようここで固定しておく。
     */
    const routeAsArray = []
    routeAsArray[17] = ['P', 'Q']
    assert.equal(resolveSpot(routeAsArray, 17), 'Q')
    assert.equal(resolveSpot([], 17), '?17')
  })

  test('数値の apiNo で文字列キーの route を引ける', () => {
    // route のキーは文字列、apiNo は API から数値で来る
    assert.equal(resolveSpot(routeTable, 17), 'Q')
  })

  test('【最重要】異なる辺から同じマスへ入ったら同じ文字になる', () => {
    /*
       これがこのプラグインの正確さの根拠(research.md §3)。
       生の api_no で判定すると 17 と 23 が別物になり、
       別方向から目標マスに入った出撃を到達と判定できず、
       撤退マス集計も進入方向ごとに分裂する。
     */
    assert.equal(resolveSpot(routeTable, 17), resolveSpot(routeTable, 23))
    assert.equal(resolveSpot(routeTable, 24), resolveSpot(routeTable, 31))
  })

  test('出発マスが null でも到着マスを返す', () => {
    // route[23] = [null, 'Q']。[0] ではなく [1] を見ていることの確認
    assert.equal(resolveSpot(routeTable, 23), 'Q')
  })

  test('出発マスと到着マスを取り違えていない', () => {
    // route[31] = ['2', 'R'] なので、[0] を返していたら '2' になる
    assert.notEqual(resolveSpot(routeTable, 31), '2')
  })

  test('fcd 未取得でも例外を投げない', () => {
    assert.doesNotThrow(() => resolveSpot(null, 31))
  })

  test('route に無い辺でも例外を投げない', () => {
    assert.doesNotThrow(() => resolveSpot(routeTable, 999))
  })

  test('解決できた値と未解決の値が衝突しない', () => {
    /*
       fcd 未取得時のフォールバックが、実在するマス文字と
       同じ値になってはいけない。
       同じになると集計時に別マスのカウントが混ざり、
       しかも「不明だった」ことが後から分からなくなる。
     */
    const resolved = resolveSpot(routeTable, 31) // 'R'
    const unresolved = resolveSpot(null, 31)
    assert.notEqual(unresolved, resolved)
  })

  test('未解決マスも辺ではなくマス単位で衝突しない', () => {
    // 未解決値どうしも、辺が違えば別の値であること(情報を失わない)
    assert.notEqual(resolveSpot(null, 17), resolveSpot(null, 23))
  })
})

describe('実機データの再現（2026-07-26 2-2 出撃）', () => {
  /*
     実際に poi でダンプした 1 出撃分。
     api_no は 3 -> 2 -> 1 と流れ、画面上は C -> B -> A を通った。
     これが再現できることが「api_no は辺ID」という結論の裏付けそのもの。
   */
  const route2_2 = {
    0: [null, '1'],
    1: ['B', 'A'],
    2: ['C', 'B'],
    3: ['1', 'C'],
    11: ['E', 'K'],
  }

  test('start と next の api_no 列が実際の航路になる', () => {
    const apiNos = [3, 2, 1] // start, next, next
    const spots = apiNos.map(no => resolveSpot(route2_2, no))
    assert.deepEqual(spots, ['C', 'B', 'A'])
  })

  test('辺ID として引くと出発マスが前のマスに連鎖する', () => {
    // マス番号説ならこの連鎖は成立しない
    assert.equal(route2_2[3][0], '1') // スタート
    assert.equal(route2_2[2][0], 'C') // 直前が C
    assert.equal(route2_2[1][0], 'B') // 直前が B
  })

  test('api_bosscell_no も同じ辺ID体系で引ける', () => {
    // 実データの api_bosscell_no: 11
    assert.equal(resolveSpot(route2_2, 11), 'K')
  })
})

describe('isUnresolved', () => {
  const routeTable = getRouteTable(fcdMap, '49-3')

  test('fcd 未取得で作られた値を未解決と判定する', () => {
    assert.equal(isUnresolved(resolveSpot(null, 31)), true)
  })

  test('route に無い辺で作られた値を未解決と判定する', () => {
    assert.equal(isUnresolved(resolveSpot(routeTable, 999)), true)
  })

  test('正しく解決できたマス文字は未解決と判定しない', () => {
    assert.equal(isUnresolved(resolveSpot(routeTable, 31)), false)
    assert.equal(isUnresolved(resolveSpot(routeTable, 23)), false)
  })

  test('Z1 のような英数字混じりの実在マス名を誤判定しない', () => {
    // 後段海域には Z1, Z2 のようなマスがある。数字を含むが未解決ではない
    assert.equal(isUnresolved('Z1'), false)
    assert.equal(isUnresolved('R'), false)
  })

  test('文字列以外を渡しても例外を投げない', () => {
    assert.doesNotThrow(() => isUnresolved(undefined))
    assert.doesNotThrow(() => isUnresolved(null))
    assert.equal(isUnresolved(undefined), false)
  })
})

describe('保存済みの未解決マスの表示', () => {
  test('rawSpots と現在の route から "?辺ID" をマス文字へ直す', () => {
    const routeTable = getRouteTable(fcdMap, '49-3')
    assert.deepEqual(
      spot.resolveSpotHistory(['?17', '?31'], [17, 31], routeTable),
      ['Q', 'R'],
    )
  })

  test('route にまだ無い辺は "?辺ID" のまま残す', () => {
    assert.deepEqual(
      spot.resolveSpotHistory(['?999'], [999], route49_3),
      ['?999'],
    )
  })

  test('古いレコードに rawSpots が無くても元の表示を保つ', () => {
    assert.deepEqual(
      spot.resolveSpotHistory(['?17'], undefined, route49_3),
      ['?17'],
    )
  })
})

describe('セッション設定の候補', () => {
  test('海域IDを数値順で返す', () => {
    const maps = {
      '49-3': { spots: {} },
      '2-10': { spots: {} },
      '2-2': { spots: {} },
    }

    assert.deepEqual(spot.getMapOptions(maps), ['2-2', '2-10', '49-3'])
  })

  test('開始地点を除いたマス文字を候補にする', () => {
    const maps = {
      '2-2': {
        spots: {
          1: [0, 0, 'start'],
          C: [0, 0, ''],
          A: [0, 0, ''],
          K: [0, 0, 'boss'],
        },
      },
    }

    assert.deepEqual(spot.getSpotOptions(maps, '2-2'), ['A', 'C', 'K'])
  })

  test('fcd未取得や海域未選択なら空の候補を返す', () => {
    assert.deepEqual(spot.getMapOptions(null), [])
    assert.deepEqual(spot.getSpotOptions(null, null), [])
  })
})

describe('海域の表示名', () => {
  const mapareas = {
    2: { api_id: 2, api_name: '南西諸島海域', api_type: 0 },
    62: { api_id: 62, api_name: '期間限定海域', api_type: 1 },
  }

  test('開催中イベントを年・季節・E番号で表示する', () => {
    assert.equal(
      spot.formatMapLabel('62-1', mapareas, new Date('2026-07-26T00:00:00+09:00')),
      '62-1 (2026夏 E1-1)',
    )
    assert.equal(
      spot.formatMapLabel('62-5', mapareas, new Date('2026-07-26T00:00:00+09:00')),
      '62-5 (2026夏 E5-1)',
    )
  })

  test('通常海域とメタデータにない過去海域は内部IDのまま表示する', () => {
    const now = new Date('2026-07-26T00:00:00+09:00')

    assert.equal(spot.formatMapLabel('2-2', mapareas, now), '2-2')
    assert.equal(spot.formatMapLabel('49-3', mapareas, now), '49-3')
  })
})
