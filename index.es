import { reducer, setDumpSink } from './redux'
import { DropCounterMain as reactClass } from './views'
import { dumpApiAction, getDumpFilePath } from './debug/api-dump'

/*
   副作用（ファイル書き込み）をここで注入する。
   reducer 側は sink を知らないので、純粋関数のままテストできる。
 */
setDumpSink(dumpApiAction)

const pluginDidLoad = () => {
  console.log(`[drop-counter] loaded. API dump -> ${getDumpFilePath()}`)
}

export {
  reactClass,
  reducer,
  pluginDidLoad,
}
