import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'

/*
   Step 1 用の開発補助。
   出撃に関わる API レスポンスを生のままファイルへ追記していく。

   目的は plan.md の未決事項を実データで潰すこと:
   - api_material が 8 要素来るのか、燃弾鋼ボの 4 つだけなのか
   - 連合艦隊の battleresult が通常版とどうフィールドが違うのか
   - 資材差分の基準点として api_port/port の値がそのまま使えるか

   出撃を 1 回すれば上記が確定するので、Step 2 以降は不要になる。

   fs-extra / path-extra は使わない。
   plugins/node_modules から解決できずプラグインの読み込み自体が失敗する。
   ここで使う機能は Node 標準で足りる。
 */

// ダンプが際限なく膨らまないように上限を設ける。古いものから捨てる
const MAX_ENTRIES = 500

/*
   パスを返すだけの純粋な関数。UI の表示にも使うので副作用を持たせない。
   描画中に mkdirSync が走ると、失敗した時に画面ごと落ちる。
 */
const getDumpFilePath = () => {
  const { APPDATA_PATH } = window ?? {}
  return join(APPDATA_PATH ?? '.', 'drop-counter', 'api-dump.json')
}

/*
   api_port/port は所持艦全隻（実測 160 隻）を含み 1 回で数百 KB になる。
   堀りでは数十回出撃するので、そのまま溜めると数十 MB に膨らむ。
   ここで見たいのは資材だけなので api_ship などは落とす。
 */
const PORT_KEEP_KEYS = ['api_material', 'api_basic', 'api_combined_flag']

const slimBody = action => {
  const body = action.body
  if (!body || !action.type.endsWith('api_port/port')) {
    return body
  }

  const slim = {}
  for (const key of PORT_KEEP_KEYS) {
    if (key in body) {
      slim[key] = body[key]
    }
  }
  // 落とした結果を後から誤解しないよう、元のキー一覧は残す
  slim.$omittedKeys = Object.keys(body).filter(k => !PORT_KEEP_KEYS.includes(k))
  return slim
}

/*
   出撃 1 回で start / next×N / battleresult / port と複数回発火するため、
   上書きではなく追記でなければ最後の 1 件しか残らない。
 */
const appendDump = action => {
  const filePath = getDumpFilePath()
  mkdirSync(dirname(filePath), { recursive: true })

  let entries = []
  if (existsSync(filePath)) {
    try {
      const loaded = JSON.parse(readFileSync(filePath, 'utf8'))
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
    body: slimBody(action),
  })

  writeFileSync(filePath, `${JSON.stringify(entries.slice(-MAX_ENTRIES), null, 2)}\n`)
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

export { dumpApiAction, getDumpFilePath, slimBody }
