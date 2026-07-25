# AGENTS.md

poi のプラグイン `poi-plugin-drop-counter`（堀りの自動カウント）。

## 最初に読むもの

1. **[TODO.md](TODO.md)** — 現在地。どこまで進んだか、次に何をやるか
2. [docs/plan.md](docs/plan.md) — 実装方針・データモデル・判断済みの設計
3. [docs/research.md](docs/research.md) — 調査結果。API の仕様や実データの検証記録

`../poi/` に poi 本体のクローンがあるので、本体実装はそちらを参照する。

## 進め方

- 作業を終えたら **TODO.md を更新する**（現在地・完了・ハマったこと）
- 設計判断や調査結果は docs/ に書く。TODO.md には書かない
- ロジックを足したらテストも足す（`npm test`。依存ゼロ・poi 起動不要）

## 注意

- パッケージ名は `poi-plugin-drop-counter`。ディレクトリ名（`poi-drop-counter`）とは別
- `poiPlugin.id` は書かない（`store.ext` のキーをパッケージ名に一致させるため）
- `fs-extra` / `path-extra` は使わない。Node 標準で足りる
