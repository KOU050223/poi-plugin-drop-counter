# TODO / 進捗

セッションをまたいで作業を再開するための現在地メモ。
**設計や調査結果はここに書かない**（[docs/plan.md](docs/plan.md) と
[docs/research.md](docs/research.md) が正）。ここは「今どこまで進んだか」だけ。

最終更新: 2026-07-27

---

## 現在地

**Step 5 の集計・セッション設定 UI と npm 公開準備まで実装済み。次は poi 実機確認と仕上げ。**

`records.json` への保存・復元、observer、データバージョン、ホワイトリストを実装した。
一時ディレクトリを使う自動テストでは保存・復元を確認済み。
集計パネル、セッション切替、ラベル・海域・目標マス・目標艦の設定を追加した。
ドロップ記録と集計は対象マスでの取得だけに限定した。
出撃記録はアクティブなセッションの目標マップと一致する場合だけに限定した。
npm で公開されるメタデータと README を英語化し、日本語 README への導線を残した。
poi 実機で UI と「セッション作成 → 出撃 → poi 再起動 → 記録復元」を確認する必要がある。

```bash
npm test    # 109 件すべて通過（依存ゼロ・poi 起動不要）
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

### Step 3: 永続化（実装）

- [x] `store/p-state.es` — 保存形式、読み書き、バージョン、変更判定
- [x] `store/observer.es` — `redux-observers` + 500ms debounce
- [x] `pluginDidLoad` で復元、`pluginWillUnload` で保留保存を flush
- [x] 保存先 `~/Library/Application Support/poi/drop-counter/records.json`
- [x] `$dataVersion: "1.0.0"`
- [x] `sessions` / `activeSessionId` / `records` のホワイトリスト
- [x] `inFlight` / `observed` / `ready` を保存・復元しない
- [x] 不正 JSON・未知バージョン・壊れたフィールド／配列要素の安全なフォールバック
- [x] 読み込めない元ファイルを `.bak` へ退避
- [x] 同期復元後に observer を登録し、起動時の状態競合を回避
- [x] 一時ファイル + rename による保存
- [x] テスト 74 → 84 件

### 表示改善

- [x] reducer 第3引数の root state から `fcd.map` を読み、今後のマスを記録時に解決
- [x] 保存済みの `?辺ID` を `rawSpots` と現在の fcd から表示時に再解決
- [x] ドロップ艦IDを `const.$ships` の艦娘名で表示
- [x] 確認ダイアログ付きの記録全件リセット（セッション設定は保持）
- [x] テスト 84 → 92 件

### Step 5: 集計と UI

- [x] セッション別の出撃回数・到達数・到達率
- [x] 勝利ランク別・撤退マス別・ドロップ艦別の集計
- [x] 目標艦のドロップ数・到達あたりドロップ率
- [x] ドロップ記録を対象マスの戦闘だけに限定
- [x] 目標マップ以外への出撃を記録・集計から除外
- [x] セッションの新規作成・切替・記録停止
- [x] イベントラベル・目標海域・目標マス・目標艦の設定
- [x] 目標艦候補から敵艦・改装後艦を除外
- [x] 目標艦を艦名・読み仮名で検索して複数追加
- [x] 開催中イベント海域を `62-1 (2026夏 E1)` 形式で表示
- [x] `fcd.map` から海域・マス候補を生成
- [x] テスト 92 → 107 件

### npm 公開準備

- [x] npm 配布対象を実行時に必要なファイルへ限定
- [x] README・パッケージメタデータ・MIT LICENSE を整備
- [x] npm 公開面を英語化し、日本語版 README を配布対象として保持
- [x] `task publish -- 0.1.0` 形式の公開タスクを追加
- [x] 公開前の clean／npm 認証確認、リリースコミット・タグ作成・push を自動化
- [x] Nix 開発環境（Node.js 24・go-task・nixfmt）を整備

---

## 次にやること

### Step 3: 永続化の実機確認

- [ ] poi を再読み込みし、プラグインが正常に起動する
- [ ] セッション設定・集計・リセットを画面上で確認する
- [ ] セッション作成後、`records.json` に 3 フィールドと
      `$dataVersion` だけが保存される
- [ ] 1 出撃後に poi を再起動し、セッションとレコードが復元される
- [ ] `inFlight` / `observed` が復元されない

### Step 6: 仕上げ

- [ ] 記録の JSON エクスポート
- [ ] 表示の最終調整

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
| 航路がすべて `?3→?2→?1` になる | reducer 中の `getStore()` はネストした `combineReducers` のキャッシュ（プラグイン state）を参照し、`fcd.map` に届かない | reducer 第3引数の root state を provider に渡す。保存済みの値は `rawSpots` から表示時に再解決 |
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
