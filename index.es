import { getStore, store } from 'views/create-store'

import { reducer, setDumpSink, setRouteTableProvider } from './redux'
import { pStateReady } from './redux/actions'
import { getRouteTable } from './redux/spot'
import { DropCounterMain as reactClass } from './views'
import { dumpApiAction, getDumpFilePath } from './debug/api-dump'
import { getPStateFilePath, loadPState } from './store/p-state'
import { subscribePState, unsubscribePState } from './store/observer'

/*
   副作用（ファイル書き込み）をここで注入する。
   reducer 側は sink を知らないので、純粋関数のままテストできる。
 */
setDumpSink(dumpApiAction)

/*
   マス文字の解決に必要な fcd.map も、同じ要領でここから注入する。

   poi はプラグイン reducer の第3引数に root state を渡す。
   reducer 実行中の getStore() はネストした combineReducers の state を
   指すことがあるため、第3引数を優先して読む。
   getStore() は reducer 外から呼ばれた場合のフォールバック。
 */
setRouteTableProvider((mapId, rootState) =>
  getRouteTable(rootState?.fcd?.map ?? getStore('fcd.map'), mapId),
)

const pluginDidLoad = () => {
  /*
     poi は reducer 登録後に pluginDidLoad を呼ぶ。
     復元を同期 dispatch してから observer を登録し、復元前の変更が
     P_STATE_READY で上書きされる競合と、復元自体の誤保存を避ける。
   */
  store.dispatch(pStateReady(loadPState()))
  subscribePState()
  console.log(
    `[drop-counter] loaded. records -> ${getPStateFilePath()}, API dump -> ${getDumpFilePath()}`,
  )
}

const pluginWillUnload = () => {
  unsubscribePState()
}

export {
  reactClass,
  reducer,
  pluginDidLoad,
  pluginWillUnload,
}
