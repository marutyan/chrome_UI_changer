# UI Changer

ChatGPT、Gemini、Xの画面を横長ディスプレイへ合わせるChrome拡張です。別々だった3つの拡張（ChatGPT / Gemini / X向け）を1つのManifest V3拡張へまとめています。

## 現在の状態

共通基盤（設定、ライフサイクル、popup、build、テスト）の上に、ChatGPT、Gemini、Xの3サイトのレイアウトを移植済みです。各サイトの設計、selectorの方針、手動確認の手順は各サイトの文書に書きます。

- [ChatGPT](docs/sites/chatgpt.md)
- [Gemini](docs/sites/gemini.md)
- [X](docs/sites/x.md)

## 対象と権限

| サイト | 対象URL |
|---|---|
| ChatGPT | `https://chatgpt.com/*` |
| Gemini | `https://gemini.google.com/*` |
| X | `https://x.com/*`、`https://twitter.com/*` |

- Chrome権限は`storage`だけです。`tabs`権限、host permission、background service workerは使いません。
- 保存する値はサイトごとのON/OFF（`chrome.storage.local`の`layoutEnabled.<サイトID>`）だけです。既定値は全サイトONです。
- 外部通信、telemetry、analyticsはありません。会話本文、投稿、入力内容、Cookie、認証情報を読み取りも保存もしません。

## 開発

### 必要なもの

- Node.js 22以上
- npm

### 準備

```bash
npm install
```

E2Eテストは Playwright の Chromium を使います。未取得の場合は`npx playwright install chromium`で取得します。

### コマンド

| コマンド | 内容 |
|---|---|
| `npm run build` | `dist/`へ拡張を作る |
| `npm run typecheck` | 全サイトのcontent script、popup、単体テスト、E2Eテストを型検査する |
| `npm test` | build、生成JavaScriptの構文確認、単体テスト（`node:test`）を実行する |
| `npm run test:e2e` | build後、拡張を読み込んだChromiumでE2Eテスト（Playwright）を実行する |
| `npm run clean` | `dist/`と`.test-dist/`を消す |
| `npm run icons` | 拡張アイコンのPNG（16/32/48/128px）を元SVGから作り直す |

### 拡張アイコン

`static/icons/icon-<サイズ>.png`はcommit済みで、buildでは生成しません。元SVGを変えたときだけ`npm run icons`を実行し、生成したPNGもcommitします。生成にはE2Eと同じPlaywrightのChromiumを使います。

| 元SVG | 出力 |
|---|---|
| `static/icons/app-icon.svg` | `icon-48.png`、`icon-128.png`。popupの見出しもこのSVGを表示する |
| `static/icons/app-icon-small.svg` | `icon-16.png`、`icon-32.png`。同じ図柄を1pxの格子へ合わせ、16pxでも矢印が潰れないようにしたもの |

popupの各行のサービスロゴは`static/icons/sites/`に置き、取得元とライセンスを[`static/icons/sites/SOURCES.md`](static/icons/sites/SOURCES.md)に記録しています。

## Chromeへの読み込み

1. `npm run build`を実行する
2. `chrome://extensions/`を開き、「デベロッパー モード」を有効にする
3. 移行元の3拡張（ChatGPT / Gemini / X向けの別々の拡張）を入れている場合は無効にする。同じページへ2つの拡張のレイアウトが二重に適用されるのを避けるため
4. 「パッケージ化されていない拡張機能を読み込む」で、このリポジトリの`dist/`を選ぶ
5. 開いていた対象サイトのタブを再読み込みする

拡張を更新したときは、`npm run build`を実行して拡張機能を再読み込みし、対象サイトのタブも再読み込みしてください。Chromeは開いたままのタブへ新しいcontent scriptを入れません。タブを再読み込みするまでは、古いcontent scriptが拡張との接続切れを検出してページを標準表示へ戻し、popupはそのタブを「This tab is not a supported site」と表示します。

## 使い方

ツールバーのアイコンからpopupを開き、サイトごとのスイッチでON/OFFを切り替えます。行のどこを押しても切り替わり、キーボードではTabでスイッチへ移動してSpaceで切り替えます。切り替えはページを再読み込みせずに反映されます。

popupはサイトごとに1行（ロゴ、サービス名、対象ホスト、スイッチ）を並べます。現在のタブのサイトの行は色付きになり、「This tab」の目印が付きます。下部には現在のタブの状態を色付きの点と文言で表示します。ライト/ダークはOSとChromeの設定に従います。

| 表示 | 点の色 | 意味 |
|---|---|---|
| This tab: Active | 緑 | 横長レイアウトを適用中 |
| This tab: Standard layout | 灰 | このサイトの設定がOFF |
| This tab: Standard layout (window too narrow) | 黄 | 画面が狭いため標準表示に戻している |
| This tab: Page not supported | 灰 | 対象サイトだが、対象の画面を特定できない |
| This tab is not a supported site | 灰 | 対象サイトではないタブ |
| Checking this tab… | 灰 | 現在のタブへ問い合わせ中 |

## 設計文書

- [Architecture](docs/architecture.md)
