# 事前調査メモ

poi プラグイン `poi-plugin-drop-counter` の開発にあたって調べたことの記録。
要件そのものは [../README.md](../README.md) を参照。

調査日: 2026-07-26

---

## 1. poi プラグインの基本

- poi は Electron + React + Redux 製。プラグインは npm パッケージとして配布する
- **パッケージ名は `poi-plugin-*` である必要がある**（poi 側の探索条件）
- エントリは `package.json` の `main`。未指定なら `index.js` / `index.es` が試される
  - `.es` は poi 側が Babel で処理してくれるのでビルド不要
- `package.json` に `poiPlugin` フィールドでメタ情報を書く

```json
{
  "name": "poi-plugin-drop-counter",
  "main": "index.es",
  "poiPlugin": {
    "title": "Drop Counter",
    "description": "堀りの自動カウント",
    "icon": "fa/list-ol",
    "priority": 20,
    "apiVer": {}
  }
}
```

`poiPlugin` の主なフィールド:

| フィールド | 内容 |
|---|---|
| `title` | プラグイン一覧・メニューでの表示名。i18n 対応 |
| `id` | 識別キー。省略時はパッケージ名 |
| `priority` | メニュー内の並び順。小さいほど前 |
| `icon` | FontAwesome v4 のアイコン名 |
| `description` | 一覧での説明。npm の description とは別枠。i18n 対応 |
| `i18nDir` | 翻訳ファイルの場所。既定は `./i18n`, `./assets/i18n` |
| `apiVer` | poi バージョンとの互換定義。古い poi には古いプラグイン版を割り当てられる |

### エントリファイルからの export

| 名前 | 用途 |
|---|---|
| `reactClass` | メインウィンドウ／別ウィンドウに描画される UI |
| `reducer` | Redux reducer。`store.ext.<パッケージ名>` に配置される |
| `settingClass` | 設定パネル |
| `pluginDidLoad` | 有効化直後に呼ばれる |
| `pluginWillUnload` | 無効化直前に呼ばれる |
| `switchPluginPath` | 該当 API 受信時にプラグインへ自動で切り替える |
| `windowMode` | 別ウィンドウで開くかの初期値 |

---

## 2. ゲームデータの受け取り方

### アクション形式（重要）

API レスポンスは Redux アクションとして流れてくる。**型は `@@Response/kcsapi/<path>`**。

```js
if (action.type === '@@Response/kcsapi/api_req_sortie/battleresult') {
  const { body, postBody } = action
}
```

`poi-plugin-ezexped` の `store/index.es:81` で実際の使用を確認済み。

`window.addEventListener('game.response', ...)` というグローバルイベントもあるが、
公式ドキュメントは **reducer を使うことを推奨**しており、イベントは UI 再描画を伴わない
バックエンド処理に限定すべきとしている。

### poi の Redux ストア

| キー | 内容 |
|---|---|
| `store.const` | マスタデータ（`$ships`, `$maps` など）。`api_id` がキー |
| `store.info` | プレイヤーデータ（所持艦・装備・艦隊・資材・任務） |
| `store.sortie` | 出撃状態（後述） |
| `store.battle` | 戦闘結果 |
| `store.fcd` | poi が配布する補助データ（**マップのマス情報を含む**。後述） |
| `store.ext` | 各プラグインの状態 |

セレクタは reselect ベースで `shipDataSelectorFactory` などが提供されている。
プラグイン自身の状態は `extensionSelectorFactory(パッケージ名)` で取る。

### 【最重要】プラグインの state は `ext[パッケージ名]._` に入る

**`_` が要る。** これを忘れると selector が常に undefined を引く。

poi はプラグインの reducer をそのまま組み込まず、
`combineReducers({ _: func })` で包んでから `ext` にぶら下げる。
`views/redux/reducer-factory.ts` の `secureExtensionConfig`:

```js
const wrappedReducer = combineReducers({ _: func })
return (state = {}, action, store) => {
  try {
    return wrappedReducer(state, action, store)
  } catch (e) {
    console.error(`Error in extension ${key}`, ...)   // reducer の throw はここで握られる
    return state
  }
}
```

poi 本体の `extensionSelectorFactory` も同じ形で読んでいる
（`views/utils/selectors/base.ts`）:

```js
export const extensionSelectorFactory = key => state =>
  get(state.ext, [key, '_']) ?? {}
```

`_` を挟む理由は上のコードのとおり、`combineReducers` を1個の reducer に
かぶせるための器。プラグイン側が意識できる名前ではないので、
**自前で selector を書くなら必ず `_` を入れる**。

⚠️ **この間違いは症状が出にくい。** selector が undefined を引くと
フォールバック（`?? []`）が効き、「まだ何も届いていない」正常な初期状態と
見た目が完全に一致する。Step 1 で `observed` が常に空だったのを
「まだ出撃していないから」と読み違えていた。
`test/selectors.test.es` で `_` 込みの形を固定してある。

補足: 上の try/catch のとおり、**reducer が throw しても poi 全体は落ちない**
（console.error に出て state が据え置かれる）。
ただし描画側で throw すればタブは落ちる。

---

## 3. 【最重要】マス文字（P, Q, V…）の解決方法

README の例に出てくる「P撤退、Q撤退、V撤退」というマス**文字**は、
API レスポンスには含まれない（数値の `api_no` しか来ない）。

→ **poi 本体が `store.fcd.map` にマップデータを持っており、これで変換できる**。

### データの実体

取得元（poi 本体が使っている URL）:

```
https://raw.githubusercontent.com/poooi/poi/master/assets/data/fcd/map.json
```

構造は `{ meta, data }`。`data` は 134 海域分（通常海域＋イベント海域）。
実際にダウンロードして検証済み（データ版数 `2026/07/08/01`）。

```jsonc
// data["1-1"]
{
  "route": { "0": [null, "1"], "1": ["1", "A"], "2": ["A", "B"], "3": ["A", "C"] },
  "spots": { "1": [260, 246, "start"], "A": [597, 328, ""], "B": [840, 204, ""] }
}
```

- `route[辺ID] = [出発マス, 到着マス]`
- `spots[マス文字] = [x, y, 種別]`

### 【確認済み】store.fcd.map のキー形式と route の型

プラグインから `getStore('fcd.map')` で読む際の形を、poi 本体の実装で裏取りした。
ここが違うと全マスが `?23` になり `reached` が常に false になるので、
実機で出撃する前に確認しておく価値がある。

`views/components/info/map-reminder.tsx:310`:

```js
maps?.[`${Math.floor((mapId ?? 0) / 10)}-${(mapId ?? 0) % 10}`]?.route?.[...]
```

- キーは **`"2-2"` 形式**。`toMapKey(mapareaId, mapinfoNo)` の出力と一致する
- 同 174 行が `allMaps?.[mapKey]?.route ?? []` と**配列**を既定値に置いており、
  `route` はオブジェクトとは限らない。
  JS は配列の添字も文字列に寄せるので `route[String(apiNo)]` で両方引けるが、
  意図せず壊さないようテストで固定してある（`test/spot.test.es`）
- 同 177/188 行が `maproutes?.[i]?.[1]` / `([beg, end], i) => ...` と読んでおり、
  `[1]` が到着マスであることの裏付けになる

### 【確認済み】reducer から fcd には届かない

プラグインの reducer は `(state, action)` しか受け取らず root state に届かない。
アクション側にも fcd は載っていない（実データのダンプで
`dumpedAt / type / time / postBody / body` のみと確認）。

そのため `index.es` から `setRouteTableProvider` で注入している
（`setDumpSink` と同じ注入パターン）。fcd は dispatch で変化しない
静的な参照データなので、reducer から読んでも実行順に依存しない。

### 落とし穴: `api_no` はマス番号ではなく「辺（ルート）ID」

poi 本体 `views/components/info/map-reminder.tsx:179` が

```js
mapspots[ maproutes[ spotHistory[i] ][1] ]
```

と二段引きしていることから判明。`spotHistory` は `api_no` を積んだもの
（`views/redux/sortie/index.ts:263,279`）なので、`api_no` は `route` のキーである。

実データで検証:

| 入力 | 変換結果 |
|---|---|
| `api_no: 31` (49-3) | `route[31] = ["2","R"]` → **Rマス** |

したがって変換式は:

```js
const nodeLetter = fcd.map[mapKey]?.route[api_no]?.[1] ?? String(api_no)
```

`mapKey` は `` `${Math.floor(mapId/10)}-${mapId%10}` `` 形式（例 `49-3`）。

### 【重要】辺 → マスは多対一。生の `api_no` で判定してはいけない

49-3 で検証したところ **42辺に対してマスは28個**しかなく、
同じマスに複数の辺から到達するケースが多数ある:

```
D ← 辺4, 辺33
F ← 辺6, 辺19, 辺34
Q ← 辺17, 辺23
R ← 辺24, 辺31
```

つまり `api_no` を直接比較すると、
**別方向から目標マスに入った出撃を到達と判定できない**。
撤退マス別カウントも、同じマスが進入方向ごとに別カウンタへ分裂する。

→ **レコードに保存する時点でマス文字へ正規化する**（表示時変換ではダメ）。
生の `api_no` はデバッグ用に併記してもよいが、判定ロジックのキーには絶対に使わない。

### 【実データで確定】`api_no` が辺IDであることの裏付け

2026-07-26、2-2 を 1 回出撃してダンプを取り、上記の推論を検証した。

```
api_req_map/start  api_no: 3   (api_maparea_id: 2, api_mapinfo_no: 2)
api_req_map/next   api_no: 2
api_req_map/next   api_no: 1
```

fcd の `2-2` の route:

```jsonc
{"0":[null,"1"], "1":["B","A"], "2":["C","B"], "3":["1","C"], ...}
```

引くと **`3→C`, `2→B`, `1→A`** となり、しかも各辺の出発マスが
前のマスと一致する（`3`の出発は`1`=スタート、`2`の出発は`C`、`1`の出発は`B`）。
**辺IDとして解釈した時だけ経路が連鎖する**ので、マス番号説は否定された。

`api_bosscell_no: 11` も `route[11] = ["E","K"]` で K マスとなり、
**`api_bosscell_no` も route と同じ辺ID体系**であることが確定した
（下記「未確定」の項目はこれで解決）。

なお `api_req_map/start` の body には `api_from_no` というフィールドもあるが、
`api_no` の解釈には不要。

### 【実データで確定】battleresult のドロップ判定

**`api_ship_id` はドロップ艦ではない。敵艦の艦種IDの配列。**

```jsonc
// S 勝利・ドロップ無しの実データ
{
  "api_win_rank": "S",
  "api_ship_id": [1513,1513,1518,1575,1501,1501],  // 1500番台=深海棲艦
  "api_get_flag": [0,0,0],                          // 入手フラグ
  "api_quest_name": "バシー海峡",
  // api_get_ship はキー自体が存在しない
}
```

- **ドロップ無しの時 `api_get_ship` はキーごと無い**（`undefined`）。
  存在チェックが必要
- `api_get_flag` は 3 要素の配列。今回は全て 0 で「入手なし」と整合した。
  どの要素が艦娘に対応するかはドロップありのデータで要確認
- 名前に釣られて `api_ship_id` を `drops` に入れると全く別のものが入る

### 【実データで確定】api_material は 8 要素すべて来る

ただし**単純な数値配列ではなくオブジェクトの配列**:

```jsonc
"api_material": [
  {"api_member_id":..., "api_id":1, "api_value":17169},  // 燃料
  {"api_member_id":..., "api_id":2, "api_value":25725},  // 弾薬
  // ... api_id 8 まで
]
```

`api_id` 1〜8 が 燃・弾・鋼・ボ・高速建造・高速修復・開発・改修。
plan.md の `materials: {fuel, ammo, ...}` に変換するには `api_id` でのマッピングが要る。

### 資材差分の基準点 — 出撃中に資材は動く（対処済み）

同じダンプで、出撃前後の `api_port/port` を比べると
燃料が `17129 → 17132` と**増えていた**（自然回復ないし遠征帰投）。
出撃直前の値との単純差分では、出撃で消費した量と混ざる。

**API の payload だけでは切り分けられない。** `api_port/port` には
「この差分のうちいくらが出撃分か」を示す情報が無く、
遠征帰投・任務報酬・自然回復がすべて同じ差分に現れる。

そこで切り分けは諦め、**混入の証拠が観測できたか**だけを判定して
`materialsConfidence` としてレコードに載せる方針にした（plan.md の判断済み表）。

| 値 | 条件 |
|---|---|
| `unknown` | 直前の `api_port/port` を観測していない。差分ではなく現在値が入っている |
| `contaminated` | 燃料か弾薬が**増えている**。出撃すれば必ず減るはずなので混入が確定 |
| `reliable` | 上記どちらでもない（＝混入の証拠が見当たらない） |

判定材料を燃料・弾薬に絞ったのは、鋼材・ボーキは出撃で動かないことがあり
遠征帰投と区別が付かないため。全資材を対象にすると、遠征を回しながら堀る
通常のプレイでほぼ全レコードが `contaminated` になり、ラベルの情報量が消える。

### `api_port/port` は巨大

`api_ship`（所持艦全 160 隻）を含むため 1 回で数百 KB になる。
ダンプをそのまま溜めると数十 MB になるので、
Step 2 では `api_material` だけ抜き出す。

### `api_bosscell_no` の扱い（解決済み）

当初は「`route[23] = [null, "Q"]` のように from が `null` の辺があるため、
`api_bosscell_no` が route と同じ索引体系か不明」としていたが、
2-2 の実データで `api_bosscell_no: 11` → `route[11] = ["E","K"]` と
正しく引けたため、**route と同じ辺ID体系**で確定。

`spots` の第3要素（種別）はボス判定に使えないままだが、
`api_bosscell_no` を `resolveSpot` に通せばボスマスの文字が得られる。
本プラグインは目標マスをユーザーが選ぶ設計なので必須ではないが、
目標マス選択 UI の初期値をボスマスにするなどに使える。

> **注意**: 既存プラグイン Logbook は `api_no` をそのままマス番号として表示している。
> これは辺IDなのでプレイヤーが画面で見ているマスと一致しない。真似しないこと。

fcd は poi が後から取得するデータなので、新規イベント直後は未整備の可能性がある。
その場合は上記の `?? String(api_no)` で数値表示にフォールバックする。

---

## 4. 出撃状態の扱い

poi 本体の `store.sortie`（`views/redux/sortie/index.ts`）は出撃状態を持っている:

```ts
interface SortieState {
  sortieMapId: number | string
  spotHistory: number[]      // api_no の配列
  bossSpot?: number          // api_bosscell_no
  currentNode: number | null
  combinedFlag: number
  sortieStatus: [boolean, boolean, boolean, boolean]
  // ...
}
```

**ただしこれに依存してはいけない。**
`views/redux/sortie/index.ts:165-182` で、出撃終了時に `spotHistory` と `sortieMapId` が
クリアされる。プラグインの reducer も同じアクションで動くため、
本体の reducer とどちらが先に走るかに依存した実装になってしまう。

→ **出撃中のレコードは自前で保持する。**

### 拾う API

| パス | 取るもの |
|---|---|
| `api_req_map/start` | 出撃開始。`api_maparea_id`, `api_mapinfo_no`, `api_no`, `api_bosscell_no` |
| `api_req_map/next` | マス移動。`api_no` を追記 |
| `api_req_sortie/battleresult` | `api_win_rank`, `api_get_ship`, `api_quest_name` |
| `api_req_combined_battle/battleresult` | 連合艦隊版。同上 |
| `api_port/port` | 出撃終了の確定。`api_material`（燃弾鋼ボ＋高速建造/高速修復/開発/改修） |

---

## 5. データ設計方針

### 出撃1回 = 1レコード

カウンタの束ではなく、出撃ごとのレコードの配列を持ち、
表示する数値（到達率・撤退マス別カウント・ドロップ履歴）はすべてそこから導出する。

```jsonc
{
  "id": "...",
  "startedAt": 1753500000000,
  "mapId": "49-3",
  "eventLabel": "2026夏",       // 後述
  "spots": [31, 23, 40],        // api_no の列（表示時に文字へ変換）
  "reached": true,              // 目標マスに到達したか
  "rank": "S",                  // 到達時の勝利ランク
  "drops": [530],               // ドロップ艦の api_ship_id
  "retreatedAt": null,          // 未到達なら最終マスの api_no
  "materials": { "fuel": -350, "ammo": -420, "steel": 0, "bauxite": -120 }
}
```

- **到達判定** = ユーザーが指定した目標マスが `spots` に含まれるか
  - 堀りの目標は必ずしもボスではないので、目標マスは**ユーザー選択式**にする
- **到達率** = 到達数 / 総出撃数
- README の例（S43 + A3 = 到達46、撤退13、合計59）がそのまま再現できる

### イベント海域IDの使い回し問題

イベント海域は `49-3` のような ID がイベントごとに再利用される。
レコードにイベント識別子（`eventLabel`）を付けて集計キーに含めないと、
前回イベントのデータが新しいイベントの集計に混入する。
**後から入れるのは面倒なので最初から入れる。**

---

## 6. 永続化

プラグインの reducer 状態はメモリ上のみ。再起動で消える。
README の「これまで出た艦娘の保存」のためにファイル保存が必要。

`poi-plugin-ezexped` の `p-state/` パターンを踏襲する:

- 保存先: `window.APPDATA_PATH` 配下にプラグイン専用ディレクトリを作る
  （`~/Library/Application Support/poi/drop-counter/` になる）
- `fs-extra` の `writeJsonSync` / `ensureDirSync` で読み書き
- `pluginDidLoad` で読み込んで dispatch
- 保存データにスキーマバージョンを持たせ、マイグレーションできるようにしておく
- 書き込みは `redux-observers` で状態変化を監視して行う

---

## 7. 類似プラグイン調査

インストール済みプラグインを調査した結果、**新規に作る価値がある**と判断。

| プラグイン | 内容 | 本プラグインとの関係 |
|---|---|---|
| **akashic-records (Logbook)** | 「1**戦闘** = 1行」の生ログ表 | 最も近いが集計機能がなく、到達率も撤退内訳も出せない。マス表示にも問題あり（§3） |
| **wheres-my-fuel-gone** | 出撃ごとの資材消費を記録 | 「資材の増減」実装の参考になる |
| poi-plugin-map-hp | 海域HP表示 | 無関係 |
| poi-plugin-hensei-nikki | 編成保存 | 無関係 |
| poi-plugin-ezexped | 遠征支援 | **実装パターンの参考**（永続化・observer・アクション型） |

Logbook は「ログを眺めるツール」であって「1回の出撃がどう終わったか」という単位を持たない。
堀りカウンタが必要とする到達率・撤退マス別カウントはそこからは導出できない。

---

## 8. 開発環境

確認済みの環境:

- poi 本体: `/Applications/poi.app`（インストール済み）
- Node.js v24.18.0 / npm 11.16.0
- プラグイン置き場: `~/Library/Application Support/poi/plugins/node_modules/`
- poi のデータディレクトリ（`APPDATA_PATH`）: `~/Library/Application Support/poi/`

### ローカル開発の手順

```bash
# プラグインのディレクトリで
npm link

# poi のプラグインフォルダで
cd ~/Library/Application\ Support/poi/plugins
npm link poi-plugin-drop-counter
```

---

## 参考リンク

- [poi プラグイン開発ドキュメント](https://dev.poi.moe/docs/plugin/introduction)
  - [exports](https://dev.poi.moe/docs/plugin/exports) / [meta fields](https://dev.poi.moe/docs/plugin/meta-fields)
  - [events](https://dev.poi.moe/docs/api/events) / [redux](https://dev.poi.moe/docs/api/redux) / [debugging](https://dev.poi.moe/docs/guides/debugging)
- [poooi/poi](https://github.com/poooi/poi) — 本体。`views/redux/sortie/index.ts`, `views/components/info/map-reminder.tsx`, `assets/data/fcd/map.json`
- [poooi/poi-plugin-ezexped](https://github.com/poooi/poi-plugin-ezexped) — 実装パターンの参考
- [ElectronicObserver apilist.txt](https://github.com/andanteyk/ElectronicObserver/blob/develop/ElectronicObserver/Other/Information/apilist.txt) — API 仕様の一覧
