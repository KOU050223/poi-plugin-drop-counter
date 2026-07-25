import { ensureDirSync, writeJsonSync, readJsonSync, existsSync } from 'fs-extra'
import { join } from 'path-extra'

/*
   Step 1 用の開発補助。
   出撃に関わる API レスポンスを生のままファイルへ追記していく。

   目的は plan.md の未決事項を実データで潰すこと:
   - api_material が 8 要素来るのか、燃弾鋼ボの 4 つだけなのか
   - 連合艦隊の battleresult が通常版とどうフィールドが違うのか
   - 資材差分の基準点として api_port/port の値がそのまま使えるか

   出撃を 1 回すれば上記が確定するので、Step 2 以降は不要になる。
 */

// research.md §4 で挙げた、出撃 1 回を再構成するのに必要な API
const DUMP_TARGETS = [
  'api_req_map/start',
  'api_req_map/next',
  'api_req_sortie/battleresult',
  'api_req_combined_battle/battleresult',
  'api_port/port',
]

const ACTION_PREFIX = '@@Response/kcsapi/'

// ダンプが際限なく膨らまないように上限を設ける。古いものから捨てる
const MAX_ENTRIES = 500

const getDumpFilePath = () => {
  const { APPDATA_PATH } = window
  const dir = join(APPDATA_PATH, 'drop-counter')
  ensureDirSync(dir)
  return join(dir, 'api-dump.json')
}

const isDumpTarget = actionType => {
  if (!actionType.startsWith(ACTION_PREFIX)) {
    return false
  }
  const path = actionType.slice(ACTION_PREFIX.length)
  return DUMP_TARGETS.includes(path)
}

/*
   出撃 1 回で start / next×N / battleresult / port と複数回発火するため、
   上書きではなく追記でなければ最後の 1 件しか残らない。
 */
const appendDump = action => {
  const filePath = getDumpFilePath()

  let entries = []
  if (existsSync(filePath)) {
    try {
      const loaded = readJsonSync(filePath)
      if (Array.isArray(loaded)) {
        entries = loaded
      }
    } catch (err) {
      // 壊れていたら握りつぶして作り直す。デバッグ用ファイルなので失っても困らない
      console.error('[drop-counter] api-dump の読み込みに失敗。作り直します', err)
    }
  }

  entries.push({
    dumpedAt: Date.now(),
    type: action.type,
    time: action.time,
    postBody: action.postBody,
    body: action.body,
  })

  writeJsonSync(filePath, entries.slice(-MAX_ENTRIES), { spaces: 2 })
}

/*
   reducer から呼ぶ副作用。state は一切触らない。
   Step 2 で本物の reducer を書いたら、この呼び出しごと消す。
 */
const dumpApiAction = action => {
  if (!isDumpTarget(action.type)) {
    return
  }
  try {
    appendDump(action)
  } catch (err) {
    console.error('[drop-counter] api-dump の書き込みに失敗', err)
  }
}

export { dumpApiAction, getDumpFilePath, DUMP_TARGETS }
