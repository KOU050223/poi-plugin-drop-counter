# TODO / 進捗

セッションをまたいで作業を再開するための現在地メモ。
**設計や調査結果はここに書かない**（[docs/plan.md](docs/plan.md) と
[docs/research.md](docs/research.md) が正）。ここは「今どこまで進んだか」だけ。

最終更新: 2026-07-26

---

## 現在地

**Step 2 完了。実機で 5 出撃・記録を確認済み。次は Step 3（永続化）。**

reducer が出撃 1 回を 1 レコードに畳めている。実機でレコードが積まれることも確認した。
永続化がまだなので、poi を再起動すると `records` は消える。

```bash
npm test    # 74 件すべて通過（依存ゼロ・poi 起動不要）
```

---

## 完了

### Step 1: スケルトン + API ダンプ

- [x] `package.json`（`poiPlugin` メタ。`id` は省略）
- [x] poi への接続（`npm link` 二段。実機で動作確認済み）
- [x] `debug/api-dump.es` — 対象 5 パスを JSON に追記
- [x] `redux/spot.es` — 辺ID → マス文字の変換（`resolveSpot`）
- [x] テスト環境（`node --test` + `.es` loader）
- [x] **実データ 1 出撃分を取得し未決事項を検証**

### Step 2: 出撃レコードの構築

- [x] `redux/actions.es` — セッションの作成・選択・更新・アーカイブ
- [x] `redux/sortie.es` — レコード構築の純粋関数
- [x] `redux/index.es` — 上記を束ねた reducer
- [x] `setRouteTableProvider` — `fcd.map` を `index.es` から注入
- [x] 暫定 UI（セッション作成ボタン + レコード一覧）
- [x] **実機で 5 出撃し、記録されることを確認**
- [x] 実データでドロップの取り方を確定（下記）
- [x] 資材は記録しないと決定（下記）
- [x] テスト 41 → 74 件

---

## 次にやること

### Step 3: 永続化

plan.md の Step 3 を参照。

- [ ] `store/p-state.es`（ezexped の p-state パターン）
- [ ] `~/Library/Application Support/poi/drop-counter/records.json`
- [ ] `pluginDidLoad` で復元、`redux-observers` で変化時に保存
- [ ] `$dataVersion` を持たせマイグレーション可能に
- [ ] 永続化するフィールドは **ホワイトリストで指定する**
      （`sessions` / `activeSessionId` / `records` のみ）
      - `inFlight` を除外するブラックリスト方式にしない。
        壊れた `inFlight` が復元されると `advanceSortie` の
        `[...inFlight.spots]` が throw し、poi のタブごと落ちる
      - `observed` も永続化しない

---

## 未決事項（実データ待ち・要判断）

| 項目 | 必要なもの | 影響 |
|---|---|---|
| 連合艦隊 `battleresult` の差異 | **連合艦隊での出撃** | 連合艦隊のドロップ記録。今は通常艦隊と同じ経路で処理している |
| 資材消費の取得方法 | `api_req_map/start` より前の API の調査 | 資材を出したくなった時だけ。優先度低 |
| 既存 Logbook データの取り込み | — | やるかどうか（優先度低） |

ダンプは動き続けているので、連合艦隊は出撃を重ねれば自然に集まる。

---

## 確定した事項（2026-07-26 実データ検証）

詳細は [docs/research.md](docs/research.md) の「実データで確定」の各項。

- ✅ `api_no` は**辺ID**（`3→C, 2→B, 1→A` と引け、出発マスが前のマスに連鎖）
- ✅ `api_bosscell_no` も同じ辺ID体系（`11 → route[11] = ["E","K"]`）
- ✅ `api_material` は 8 要素すべて来る（`{api_id, api_value}` のオブジェクト配列）
- ⚠️ **`api_ship_id` はドロップ艦ではない**。敵艦の艦種ID配列（1500番台）

### 2 回目の検証（5 出撃、うち 2 回ドロップ）

- ✅ **`api_get_ship` は単体オブジェクト**（配列ではない）。
  `api_ship_id` が艦娘ID（利根=71、暁=34）
- ✅ **`api_get_flag[1]` が艦娘ドロップのフラグ**。無し `[0,0,0]` / あり `[0,1,0]`
- ⚠️ **資材消費は `api_req_map/start` の時点で既に引かれている**。
  直前の `api_port/port` に反映済みなので、port 間の差分には自然回復しか残らない。
  → **資材は記録しないと決定**（`materials` / `materialsConfidence` を削除）

---

## ハマったこと（再発防止）

次に同じ症状が出たらここを見る。

| 症状 | 原因 | 対処 |
|---|---|---|
| プラグインが一覧に出ない | `plugins/node_modules` のリンクが消える。poi の `ensurePackageJson` が `plugins/package.json` を書き換えるため | リンクの有無を最初に確認する。無ければ `npm link` を張り直す |
| `Cannot read properties of undefined` | poi が `store.ext` に `{}` を先に置くため、reducer の既定引数が発火しない | reducer 側で `normalize()`、selector 側でフィールド単位のフォールバック |
| reducer のテストで `fs-extra` が見つからない | reducer が副作用モジュールを静的 import していた | `setDumpSink` で注入する形にした |
| 描画中に画面が落ちる | `getDumpFilePath()` が `mkdirSync` していた | パス計算と副作用を分離 |
| reducer から `fcd.map` に届かない | プラグインの reducer は `(state, action)` のみ。アクションにも fcd は載っていない | `setRouteTableProvider` で `index.es` から `getStore('fcd.map')` を注入 |
| **ボタンを押しても画面が変わらない** | selector が `state.ext[パッケージ名]` を読んでいた。正しくは **`state.ext[パッケージ名]._`**。poi は reducer を `combineReducers({_: func})` で包むので 1 段深い | `selectors/index.es` に集約し、`_` 込みの形をテストで固定した |

> `_` の件は Step 1 では気付けなかった。`observed` が常に空配列になるが、
> それは「まだ何も届いていない」状態と見た目が完全に同じだったため。
> **フォールバックが正常値と区別が付かない設計は、バグを隠す。**

### 開発コマンド

```bash
npm test    # テスト

# poi に接続（リンクが消えた時）
npm link
cd ~/Library/Application\ Support/poi/plugins && npm link poi-plugin-drop-counter
```

ダンプの出力先: `~/Library/Application Support/poi/drop-counter/api-dump.json`
