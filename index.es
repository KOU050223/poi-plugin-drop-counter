import { getStore } from 'views/create-store'

import { reducer, setDumpSink, setRouteTableProvider } from './redux'
import { getRouteTable } from './redux/spot'
import { DropCounterMain as reactClass } from './views'
import { dumpApiAction, getDumpFilePath } from './debug/api-dump'

/*
   副作用（ファイル書き込み）をここで注入する。
   reducer 側は sink を知らないので、純粋関数のままテストできる。
 */
setDumpSink(dumpApiAction)

/*
   マス文字の解決に必要な fcd.map も、同じ要領でここから注入する。

   reducer は (state, action) しか受け取らず root state に届かないため、
   poi の getStore() をこの層で閉じ込める。
   fcd は dispatch で変わらない静的な参照データなので、
   reducer から読んでも実行順に依存しない。
 */
setRouteTableProvider(mapId => getRouteTable(getStore('fcd.map'), mapId))

const pluginDidLoad = () => {
  console.log(`[drop-counter] loaded. API dump -> ${getDumpFilePath()}`)
}

export {
  reactClass,
  reducer,
  pluginDidLoad,
}
