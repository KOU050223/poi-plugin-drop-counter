# TODO / 進捗

セッションをまたいで作業を再開するための現在地メモ。
**設計や調査結果はここに書かない**（[docs/plan.md](docs/plan.md) と
[docs/research.md](docs/research.md) が正）。ここは「今どこまで進んだか」だけ。

最終更新: 2026-07-26

---

## 現在地

**Step 1 完了。次は Step 2（出撃レコードの構築）。**

poi 上でプラグインが動作し、API ダンプが取得できている。
実データで未決事項の検証も済んでいる。

```bash
npm test    # 41 件すべて通過（依存ゼロ・poi 起動不要）
```

---

## 完了

### Step 1: スケルトン + API ダンプ

- [x] `package.json`（`poiPlugin` メタ。`id` は省略）
- [x] poi への接続（`npm link` 二段。実機で動作確認済み）
- [x] `debug/api-dump.es` — 対象 5 パスを JSON に追記
- [x] `redux/spot.es` — 辺ID → マス文字の変換（`resolveSpot`）
- [x] テスト環境（`node --test` + `.es` loader）
- [x] **実データ 1 出撃分を取得し未決事項を検証**（下記「確定した事項」）

---

## 次にやること: Step 2（出撃レコードの構築）

plan.md の Step 2 を参照。実装順の目安:

- [ ] セッションのデータモデル（`sessions` / `activeSessionId`）
- [ ] `api_req_map/start` → `inFlight` 生成
      - `activeSessionId` が null なら何もしない
      - **`start` の `api_no` も `spots` に積む**（初手のマスが欠落する）
- [ ] `api_req_map/next` → `spots` 追記
- [ ] `battleresult`（通常・連合の両方）→ `rank`, `drops`
      - **ドロップは `api_get_ship`。無い時はキーごと存在しない**
      - `api_ship_id` は敵艦IDなので使わない
- [ ] `api_port/port` → 確定して `records` へ push
      - `inFlight` が非 null の時だけ確定し、処理後は無条件にクリア
      - `api_material` は `api_id` 1〜8 でマッピング
- [ ] reducer のテスト（アクション列 → 期待レコード）

> reducer は純粋関数なので poi を起動せずテストできる。
> 副作用は `setDumpSink` と同じ要領で注入する。

---

## 未決事項（実データ待ち・要判断）

| 項目 | 必要なもの | 影響 |
|---|---|---|
| `api_get_flag` の 3 要素の意味 | **ドロップありの出撃** | ドロップ判定の確証。`api_get_ship` の有無で代用できるので Step 2 は進められる |
| 連合艦隊 `battleresult` の差異 | **連合艦隊での出撃** | 連合艦隊のドロップ記録 |
| 資材差分の基準点 | 設計判断 | 出撃中に自然回復・遠征帰投で資材が動く（実測で燃料が増えていた） |
| 既存 Logbook データの取り込み | — | やるかどうか（優先度低） |

ダンプは動き続けているので、上2つは出撃を重ねれば自然に集まる。

---

## 確定した事項（2026-07-26 実データ検証）

詳細は [docs/research.md](docs/research.md) の「実データで確定」の各項。

- ✅ `api_no` は**辺ID**（`3→C, 2→B, 1→A` と引け、出発マスが前のマスに連鎖）
- ✅ `api_bosscell_no` も同じ辺ID体系（`11 → route[11] = ["E","K"]`）
- ✅ `api_material` は 8 要素すべて来る（`{api_id, api_value}` のオブジェクト配列）
- ⚠️ **`api_ship_id` はドロップ艦ではない**。敵艦の艦種ID配列（1500番台）

---

## ハマったこと（再発防止）

次に同じ症状が出たらここを見る。

| 症状 | 原因 | 対処 |
|---|---|---|
| プラグインが一覧に出ない | `plugins/node_modules` のリンクが消える。poi の `ensurePackageJson` が `plugins/package.json` を書き換えるため | リンクの有無を最初に確認する。無ければ `npm link` を張り直す |
| `Cannot read properties of undefined` | poi が `store.ext` に `{}` を先に置くため、reducer の既定引数が発火しない | reducer 側で `normalize()`、selector 側でフィールド単位のフォールバック |
| reducer のテストで `fs-extra` が見つからない | reducer が副作用モジュールを静的 import していた | `setDumpSink` で注入する形にした |
| 描画中に画面が落ちる | `getDumpFilePath()` が `mkdirSync` していた | パス計算と副作用を分離 |

### 開発コマンド

```bash
npm test    # テスト

# poi に接続（リンクが消えた時）
npm link
cd ~/Library/Application\ Support/poi/plugins && npm link poi-plugin-drop-counter
```

ダンプの出力先: `~/Library/Application Support/poi/drop-counter/api-dump.json`
