import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'fs'
import { dirname, join } from 'path'

import { sanitizePState } from './schema'

const DATA_VERSION = '1.0.0'

const emptyPState = () => ({
  sessions: [],
  activeSessionId: null,
  records: [],
})

/*
   永続化対象は必ずここで列挙する。

   inFlight を「除外する」方式では、将来 runtime 専用フィールドを足した時に
   誤って保存される。sessions / activeSessionId / records だけを選ぶことで、
   壊れた inFlight や observed が再起動後に混ざる余地をなくす。
 */
const toPState = state => ({
  $dataVersion: DATA_VERSION,
  ...sanitizePState(state),
})

const stripVersion = pState => {
  const { $dataVersion: _ignored, ...state } = toPState(pState)
  return state
}

/*
   1.0.0 が最初の永続フォーマット。
   次の形式変更時は、ここで 1.0.0 -> 次版の変換を順に追加する。
 */
const migratePState = oldPState => {
  if (oldPState?.$dataVersion !== DATA_VERSION) {
    return null
  }
  return stripVersion(oldPState)
}

const resolveAppDataPath = appDataPath => {
  if (typeof appDataPath === 'string' && appDataPath.length > 0) {
    return appDataPath
  }
  if (typeof window !== 'undefined' && typeof window.APPDATA_PATH === 'string') {
    return window.APPDATA_PATH
  }
  throw new Error('APPDATA_PATH が取得できません')
}

const getPStateFilePath = appDataPath => {
  const path = join(resolveAppDataPath(appDataPath), 'drop-counter', 'records.json')
  mkdirSync(dirname(path), { recursive: true })
  return path
}

/*
   同じディレクトリの一時ファイルへ書いてから rename する。
   JSON の途中まで書かれた records.json を残しにくくするため。
 */
const savePState = (state, appDataPath) => {
  try {
    const path = getPStateFilePath(appDataPath)
    const temporaryPath = `${path}.tmp`
    writeFileSync(temporaryPath, `${JSON.stringify(toPState(state), null, 2)}\n`, 'utf8')
    renameSync(temporaryPath, path)
    return true
  } catch (err) {
    console.error('[drop-counter] 永続状態の保存に失敗しました', err)
    return false
  }
}

const backupUnreadablePState = path => {
  let backupPath = `${path}.bak`
  let suffix = 1
  while (existsSync(backupPath)) {
    backupPath = `${path}.bak.${suffix}`
    suffix += 1
  }
  renameSync(path, backupPath)
  console.error(`[drop-counter] 読み込めない永続データを退避しました: ${backupPath}`)
}

const loadPState = appDataPath => {
  let path = null
  try {
    path = getPStateFilePath(appDataPath)
    if (!existsSync(path)) {
      return emptyPState()
    }

    const loaded = migratePState(JSON.parse(readFileSync(path, 'utf8')))
    if (loaded === null) {
      console.error('[drop-counter] 未対応の永続データ形式です')
      backupUnreadablePState(path)
      return emptyPState()
    }
    return loaded
  } catch (err) {
    console.error('[drop-counter] 永続状態の読み込みに失敗しました', err)
    if (path !== null && existsSync(path)) {
      try {
        backupUnreadablePState(path)
      } catch (backupErr) {
        console.error('[drop-counter] 永続データの退避にも失敗しました', backupErr)
      }
    }
    return emptyPState()
  }
}

/*
   reducer は observed / inFlight の変化でも新しい state を返す。
   保存対象 3 フィールドの参照と値だけを比較し、不要な書き込みを避ける。
 */
const persistentStateChanged = (current, previous) =>
  current?.sessions !== previous?.sessions ||
  current?.activeSessionId !== previous?.activeSessionId ||
  current?.records !== previous?.records

const shouldSavePState = (current, previous) =>
  current?.ready === true &&
  previous?.ready === true &&
  persistentStateChanged(current, previous)

export {
  DATA_VERSION,
  emptyPState,
  getPStateFilePath,
  loadPState,
  migratePState,
  persistentStateChanged,
  savePState,
  shouldSavePState,
  toPState,
}
