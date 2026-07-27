# 実装方針

`poi-plugin-drop-counter` の実装計画。
技術的な裏付けは [research.md](./research.md)、要件は [../README.md](../README.md) を参照。

---

## 全体像

```
api_req_map/start  ──┐
api_req_map/next   ──┤
api_req_sortie/battleresult          ├──> 出撃中レコード ──> 確定レコード配列 ──> 集計・表示
api_req_combined_battle/battleresult ─┤         (in-flight)      (records)         (derived)
api_port/port      ──┘                                              │
                                                                    └──> JSON ファイル永続化
```

**出撃1回 = 1レコード**を積み、表示値はすべて派生で計算する。
カウンタを直接持たない（README の全機能が同じデータから出る）。

---

## ディレクトリ構成

```
poi-plugin-drop-counter/
├── index.es              エントリ（各種 export）
├── package.json          poiPlugin メタ情報
├── docs/                 このドキュメント群
├── redux/
│   ├── index.es          reducer 合成
│   ├── actions.es        アクション定義
│   └── sortie.es         出撃レコードの構築ロジック
├── store/
│   └── p-state.es        永続化（load / save）
├── debug/
│   └── api-dump.es       生 API レスポンスのダンプ（Step 1・開発用）
├── selectors/
│   └── index.es          store からの取り出し + 集計（到達率・撤退内訳・ドロップ集計）
│                         ※ state は ext[パッケージ名]._ にある。`_` を忘れない
├── views/
│   ├── index.es          メインパネル
│   ├── settings.es       設定パネル
│   └── components/       表示部品
├── i18n/                 ja-JP.json ほか
├── assets/
└── test/
    ├── loader.mjs        Node に .es を ESM として読ませるフック
    └── *.test.es         純粋ロジックのテスト（`npm test`）
```

---

## データモデル

### セッション

「目標海域 + 目標マス + 目標艦」の組を**セッション**という単位で持つ。
README の例でいえば「E1-3花月、桐堀り」がちょうど1セッションにあたる。

```jsonc
{
  "id": "s-1753500000000",
  "name": "E1-3 花月・桐堀り",   // ユーザーが付ける表示名
  "mapId": "49-3",
  "targetSpot": "Q",            // 目標マス（文字）。ボスとは限らないのでユーザー選択
  "targetShipIds": [530, 531],  // 堀り対象の艦娘
  "createdAt": 1753500000000,
  "archived": false             // 終わった堀りは畳む
}
```

イベント海域は `49-3` のような ID がイベントごとに再利用される（research.md §5）。
セッションを分ければ、前回イベントのレコードが混ざらない。
`eventLabel` という別タグを持たせるより、集計キーが `sessionId` 一本になって単純。

### 出撃レコード

```jsonc
{
  "id": "1753500000000",
  "sessionId": "s-1753500000000",  // 集計はこれ一本でフィルタする
  "startedAt": 1753500000000,
  "endedAt": 1753500900000,
  "mapId": "49-3",             // セッションから引けるが、突き合わせ用に冗長保持
  "spots": ["R", "Q", "Z1"],   // マス文字の列。記録時に正規化済み（下記注意）
  "rawSpots": [31, 23, 40],    // 変換前の api_no。デバッグ用。判定には使わない
  "reached": true,             // 目標マスに到達したか
  "rank": "S",                 // 到達時の勝利ランク
  "drops": [71],               // 目標マスでのドロップ艦ID（api_get_ship.api_ship_id）
  "retreatedAt": null          // 未到達なら最終マスの文字
}
```

> **資材は記録しない。** 実データで**出撃消費は `api_req_map/start` の時点で
> 既に引かれており、直前の `api_port/port` に反映済み**と判明したため
> （research.md「資材消費は出撃前に反映済み」）。
> port 間の差分には自然回復しか残らず、消費として意味を成さない。

> **マス文字への正規化は記録時に行う**（表示時ではない）。
> `api_no` は辺IDで、同じマスに複数の辺から到達しうる（research.md §3）。
> 生の `api_no` で判定すると到達を取りこぼし、撤退カウンタも分裂する。

> **`reached` も記録時に確定させる**。判定にはその時点のセッションの `targetSpot` を使う。
> 後からセッションの目標マスを変えても過去のレコードは作り直さない
> （履歴の意味が変わってしまうため）。

### プラグイン状態

```jsonc
{
  "$dataVersion": "1.0.0",
  "sessions": [ /* 上記セッションの配列 */ ],
  "activeSessionId": "s-1753500000000",  // 記録先。null なら記録しない
  "records": [ /* 上記レコードの配列 */ ],
  "inFlight": null,            // 出撃中の作りかけレコード（永続化対象外）
  "ready": false               // p-state 読み込み完了フラグ（永続化対象外）
}
```

`activeSessionId` が null の間と、出撃先がアクティブなセッションの
`mapId` と一致しない場合は出撃を記録しない。
「堀っていない時の通常出撃」がデータに混ざるのを防ぐ、明示的な ON/OFF になる。

---

## 集計ロジック（すべて records からの派生）

| 表示項目 | 算出方法 |
|---|---|
| 出撃回数 | `records.length` |
| 到達数 | `records.filter(r => r.reached).length` |
| 到達率 | 到達数 / 出撃回数 |
| ランク別（S43, A3…） | `reached` なレコードを `rank` で group |
| 撤退マス別（P3, Q2…） | `!reached` なレコードを `retreatedAt` で group し、マス文字へ変換 |
| ドロップ艦一覧 | 対象マスで取得した全レコードの `drops` を集計 |
| 目標艦のドロップ率 | 対象マスでの目標艦取得数 / 目標マス到達数 |

集計は `sessionId` でフィルタしてから行う。

---

## 実装ステップ

### Step 1: スケルトン + 生 API ダンプ ← 最初のゴール

- `package.json`（`poiPlugin` メタ、`main: index.es`）
  - `name` は **`poi-plugin-drop-counter`**（ディレクトリ名 `poi-drop-counter` とは別）。
    poi の探索条件が `poi-plugin-*` のため
  - **`poiPlugin.id` は書かない**。省略すると `store.ext` のキーがパッケージ名になり、
    `extensionSelectorFactory('poi-plugin-drop-counter')` と一致する。
    `id` を入れると両者がずれる（ezexped も省略している）
- `index.es` で `reactClass` だけ export したプレースホルダ
- **対象5パスの生アクションを JSON へ追記するダンプ機能**を同居させる
  - `action.type` / `body` / `postBody` / `time` をそのまま保存
  - 出撃を重ねることで未決事項が実データで確定し、Step 2 を推測なしで書ける
    （実際に `api_no` の意味・ドロップの取り方・資材の扱いがここで決まった）
- `npm link` で poi に接続し、プラグイン一覧に出ることを確認

ここまでで開発ループが回る状態になる。**出撃1回してダンプを見てから Step 2 へ進む。**

### Step 2: 出撃レコードの構築 ← 完了（2026-07-26）

- reducer で `@@Response/kcsapi/...` を処理（research.md §2, §4）
- `api_req_map/start` → in-flight 生成（`activeSessionId` が null、または
  出撃先がセッションの `mapId` と不一致なら何もしない）
  - **`start` の `api_no` も辺ID。これを `spots` に積み忘れると初手のマスが欠落する**
- `api_req_map/next` → `spots` 追記
- `battleresult`（通常・連合の両方）→ マスごとの `rank`, `drops`
- `api_port/port` → 確定して `records` へ push
  - **`api_port/port` は起動時や出撃以外の操作でも飛んでくる。**
    `inFlight` が非 null の時だけ確定処理を行い、処理後は無条件に `inFlight` をクリアする
  - `api_material` は読まない（資材は記録しないと決定。上記参照）

マス文字への変換（Step 4）は**このタイミングで行う**。
永続フォーマットに生の `api_no` を残すと後で作り直しになる。

**poi 本体の `store.sortie` には依存しない**（出撃終了時にクリアされるため。research.md §4）

### Step 3: 永続化 ← 実装完了（2026-07-26、実機再起動確認待ち）

- ezexped の `p-state` パターン（research.md §6）
- `~/Library/Application Support/poi/drop-counter/records.json`
- `pluginDidLoad` で復元、`redux-observers` で変化時に保存
- `$dataVersion` を持たせマイグレーション可能にしておく
- 永続対象は `sessions` / `activeSessionId` / `records` の
  **ホワイトリスト**。`inFlight` / `observed` / `ready` は復元しない
- 保存は一時ファイルへの書き込み後に rename し、途中までの JSON が
  `records.json` に残りにくくする
- 未知の `$dataVersion`、不正 JSON、壊れたフィールド／配列要素は
  空状態または安全な要素だけへ倒す
- 読めない元ファイルは上書き前に `.bak`（既存時は連番）へ退避する
- `pluginDidLoad` では同期的に復元してから observer を登録する
- observer は復元完了後だけ動作し、500ms の debounce をかける。
  plugin unload 時には保留中の保存を flush する

### Step 4: マス文字変換（Step 2 に組み込む）

- `store.fcd.map[mapKey].route[api_no][1]` で文字を取得（research.md §3）
- 解決できない時（fcd 未取得・該当辺なし）は **`?23` の形**にフォールバックする
  - `String(api_no)` だと実在マス文字と見分けが付かず、集計で混ざる。
    しかも「未解決だった」ことが後から判別できない
  - 接頭辞付きなら `isUnresolved()` で判別でき、辺IDも値に残るので
    fcd 取得後に再解決できる
  - 新イベント直後は fcd 未整備になりやすく、そこがまさに堀りの盛期
- **`api_no` は辺IDでありマス番号ではない。辺→マスは多対一**
  （49-3 は 42辺→28マス。Qマスへは辺17と辺23の2経路）
- そのため**レコード保存時に文字へ正規化する**。表示時変換では判定を誤る

### Step 5: 集計と UI ← 完了（2026-07-26、実機確認待ち）

- selectors でセッション別に集計
- パネル：出撃回数 / 到達率 / ランク別 / 撤退マス別 / 対象マスのドロップ一覧
- 対象マスでの目標艦取得数と、目標マス到達数を分母にしたドロップ率
- 設定パネル：セッション切替 / 目標海域 / 目標マス / 目標艦 / イベントラベル
- 目標海域・マスの選択 UI は `fcd.map` から候補を出す
- 目標艦候補は `api_sortno > 0` の味方艦に限定し、他艦の
  `api_aftershipid` に登場する改装後艦を除外する
- 目標艦は艦名・読み仮名で検索し、複数追加できる
- 開催中イベントは `api_mst_maparea.api_type` で判定し、
  内部IDを残した `62-1 (2026夏 E1)` 形式で表示する
- 海域を変更した時は、別海域の `targetSpot` が残らないよう null に戻す

### Step 6: 仕上げ

- i18n（ja-JP）
- リセット／エクスポート機能
- 表示の作り込み

---

## 判断済みの設計方針

| 論点 | 決定 | 理由 |
|---|---|---|
| データ構造 | 出撃レコードの配列 | 全機能が同じデータから導出でき、後から指標を足せる |
| 到達判定 | ユーザー指定の目標マス | 堀り目標はボスとは限らない |
| `store.sortie` 利用 | **使わない**。自前で保持 | 出撃終了時にクリアされ、reducer の実行順に依存してしまう |
| マス文字 | `fcd.map` の `route` 経由 | API に文字は無い。数値フォールバックあり |
| マス文字の変換タイミング | **記録時**に正規化 | 辺→マスが多対一。生の `api_no` 比較では到達を取りこぼす |
| 未解決マスの表現 | `?23` の形（接頭辞付き） | 実在マス文字と衝突せず、未解決と判別でき、辺IDが残るので後から再解決できる |
| テスト | `node --test` + `.es` loader、純粋ロジックのみ | 依存ゼロ。poi ランタイム不要。集計の正しさがこのプラグインの価値そのもの |
| イベント識別 | **セッション**（目標の組に名前を付ける単位） | 海域IDがイベント間で使い回される。集計キーが `sessionId` 一本になり selectors が単純化。README の「E1-3花月・桐堀り」がそのまま1単位 |
| 記録の ON/OFF | `activeSessionId` が null なら記録しない | 堀っていない時の通常出撃が混ざらない |
| 記録対象の海域 | 出撃開始時の `mapId` がアクティブなセッションの `mapId` と一致する場合だけ記録する | 記録を有効にしたまま別海域へ出撃しても、堀りの出撃回数・到達率に混ざらない |
| エントリ形式 | `.es` | poi が Babel 処理するのでビルド不要 |
| `fcd.map` の参照経路 | reducer 第3引数の root state を `setRouteTableProvider` 経由で読む | reducer 中の `getStore()` はネストした `combineReducers` のキャッシュを指し、プラグイン state から `fcd.map` を探して失敗する。第3引数なら root state が保持される。保存済みの未解決値は `rawSpots` から表示時にも再解決する |
| `rank` の採り方 | 「目標マスでの戦闘」のランク。最後の戦闘ではない | 堀りの目標マスはボスとは限らず、通過して先へ進むことがある。`inFlight` に戦闘ごとの `{spot, rank, drops}` を持ち、`api_port/port` で目標マスの分を引く。永続フォーマットは変えない |
| `drops` の採り方 | **目標マスでの戦闘だけ**（重複除去） | ドロップ率を「取得数 / 目標マス到達回数」と定義するため、分子と分母の条件を揃える。ランクも目標マスの戦闘を採っており、レコードの意味が一貫する |
| 資材 | **記録しない** | 実データ 5 出撃で、**出撃消費は `api_req_map/start` の時点で既に引かれ、直前の `api_port/port` に反映済み**と判明（research.md）。port 間の差分に残るのは自然回復だけで、消費として意味を成さない。バケツ消費も見えなくなるが、嘘の数字を出すよりよい。堀りの主目的（到達率・ドロップ）には影響しない |

> `drops` を全戦闘から対象マス限定へ変更する前の保存済みレコードは、
> ドロップ元のマスを永続化していないため遡及修正できない。
> npm 公開前の開発データは記録リセットで揃える。

---

## 実データで確定した事項（2026-07-26、2-2 を 1 出撃）

詳細は research.md §3 の「実データで確定」の各項を参照。

- ✅ **`api_no` は辺ID** — `3→C, 2→B, 1→A` と出発マスが連鎖することで裏付け
- ✅ **`api_bosscell_no` も同じ辺ID体系** — `11 → route[11] = ["E","K"]` = K マス
- ✅ **`api_material` は 8 要素すべて来る** — ただし `{api_id, api_value}` の
  オブジェクト配列。`api_id` 1〜8 でマッピングが必要
- ⚠️ **`api_ship_id` はドロップ艦ではない** — 敵艦の艦種ID配列（1500番台）。
  ドロップは `api_get_ship` を見る。**ドロップ無しの時はキーごと存在しない**

## 未決事項

- **`api_get_flag` の要素の意味** — 3 要素の配列。ドロップ無しでは `[0,0,0]`。
  どの要素が艦娘に対応するかはドロップありの実データが要る
- **連合艦隊時のドロップ** — `api_req_combined_battle/battleresult` の
  フィールド差異を実データで確認する必要あり（今回は通常艦隊のみ）
- **既存 Logbook データの取り込み** — やるかどうか（優先度低）
