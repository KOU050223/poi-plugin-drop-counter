# poi-plugin-drop-counter

poiのプラグインとして堀の自動カウントをしてくれるものを実装したい

## 欲しい機能

- 堀目標の艦娘
- 目的マス表示
- 堀の自動カウント
- 到達率
- これまで出た艦娘の保存
- どこで撤退したかのカウント
- 資材の増減
- できたらその目標マスでn%なのかを表示とか

## 例

E1-3花月、桐堀りは出撃59回
S勝利43回、A勝利3回、P撤退3回、Q撤退2回、Q2撤退4回、V撤退4回
※到達率46/59(78%)

## 開発

```bash
npm test          # 純粋ロジックのテスト（依存ゼロ・poi 起動不要）

# poi に接続する
npm link
cd ~/Library/Application\ Support/poi/plugins && npm link poi-plugin-drop-counter
```

## ドキュメント

- [TODO.md](TODO.md) — **現在地**。進捗、次にやること、ハマったこと
- [docs/research.md](docs/research.md) — 事前調査メモ（poi プラグインの仕組み、API、マス文字の解決方法、類似プラグイン調査）
- [docs/plan.md](docs/plan.md) — 実装方針（データモデル、実装ステップ、設計判断）

## 参考資料

poiのプラグイン公式資料

<https://dev.poi.moe/docs/plugin/introduction>
