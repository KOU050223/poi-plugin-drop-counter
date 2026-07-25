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

// ダンプが際限なく膨らまないように上限を設ける。古いものから捨てる
const MAX_ENTRIES = 500

const getDumpFilePath = () => {
  const { APPDATA_PATH } = window
  const dir = join(APPDATA_PATH, 'drop-counter')
  ensureDirSync(dir)
  return join(dir, 'api-dump.json')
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
   reducer に注入する副作用（setDumpSink 経由）。state は一切触らない。
   対象 API の判定は reducer 側で済んでいるので、ここでは書き込むだけ。
   Step 2 で本物の reducer を書いたら、この配線ごと消す。
 */
const dumpApiAction = action => {
  try {
    appendDump(action)
  } catch (err) {
    console.error('[drop-counter] api-dump の書き込みに失敗', err)
  }
}

export { dumpApiAction, getDumpFilePath }
