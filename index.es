import { reducer } from './redux'
import { DropCounterMain as reactClass } from './views'
import { getDumpFilePath } from './debug/api-dump'

const pluginDidLoad = () => {
  console.log(`[drop-counter] loaded. API dump -> ${getDumpFilePath()}`)
}

export {
  reactClass,
  reducer,
  pluginDidLoad,
}
