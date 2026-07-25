import { registerHooks } from 'node:module'

/*
   Node に .es を ESM として読ませるためのフック。

   poi 本体はプラグインを Babel で処理するので .es のまま動くが、
   Node 単体では未知の拡張子として ERR_UNKNOWN_FILE_EXTENSION になる。

   テスト対象は純粋ロジック（JSX なし・poi ランタイム非依存）に限っているため、
   トランスパイルは不要で「拡張子の形式を教える」だけで足りる。
   JSX を含む views/ をテストしたくなったら Babel が必要になる。
 */
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.es')) {
      return nextLoad(url, { ...context, format: 'module' })
    }
    return nextLoad(url, context)
  },
})
