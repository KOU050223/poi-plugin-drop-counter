# poi-plugin-drop-counter

[English](https://github.com/KOU050223/poi-plugin-drop-counter#readme) | 日本語

艦これブラウザツール [poi](https://poi.moe/) 用の、堀りを自動集計するプラグインです。

## スクリーンショット

![poi 上の Drop Counter プラグイン画面](https://raw.githubusercontent.com/KOU050223/poi-plugin-drop-counter/main/docs/images/ui.png)

## 機能

- 海域・目標マス・目標艦をまとめたセッションの作成と切り替え
- 出撃回数、目標マス到達数・到達率の自動集計
- 勝利ランク別、撤退マス別、対象マスでのドロップ艦別の集計
- 対象マスでの目標艦取得数と、目標マス到達あたりのドロップ率
- セッションと出撃記録の自動保存・復元

記録データは poi のアプリケーションデータ内に保存されます。

## インストール

poi のプラグイン設定で `poi-plugin-drop-counter`を入力してインストールボタンを押すか、ターミナルで以下を実行してください。

```bash
cd ~/Library/Application\ Support/poi/plugins
npm install poi-plugin-drop-counter
```

インストール後、poi のプラグイン設定で「Drop Counter」を有効にしてください。

## 開発

Nix を使う場合は、開発環境に Node.js 24 と go-task が入ります。

```bash
nix develop

# direnv を使う場合
direnv allow
```

```bash
npm test          # 純粋ロジックのテスト（依存ゼロ・poi 起動不要）

# poi に接続する
npm link
cd ~/Library/Application\ Support/poi/plugins && npm link poi-plugin-drop-counter
```

## 公開

事前に npm へログインし、`main` ブランチの変更をすべてコミットします。
`--` より後に、未公開のバージョンを渡してください。

```bash
npm login
task publish -- 0.1.1
```

公開タスクはテスト後にリリースコミットと `v0.1.1` 形式のタグを作成し、
npm への公開が成功したらコミットとタグを GitHub へ push します。

`npm version` より後に公開が失敗した場合、リリースコミットとタグは
ローカルに残ります。原因を解消して `npm publish --access public` を再実行し、
成功後にコミットとタグを push してください。

## ドキュメント

- [TODO.md](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/TODO.md) — 現在地
- [docs/plan.md](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/docs/plan.md) — 実装方針
- [docs/research.md](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/docs/research.md) — 調査記録

## 参考資料

[poi プラグイン公式資料](https://dev.poi.moe/docs/plugin/introduction)
