# UI Changer

ChatGPT、Gemini、Xの画面を横長ディスプレイに合わせて広げるChrome拡張です。会話や投稿の内容、フォント、配色は変えません。3サイトとも実装済みで、buildした`dist/`をChromeへ読み込んで使います。

## 主な機能

- 会話画面（ChatGPT、Gemini）とタイムライン（X）を、画面の幅に合わせて広げる
- 画面が狭いときは自動で切り替える。ChatGPTとGeminiは標準の表示へ戻し、Xはタイムラインを最大600pxにする（1000px以下では右サイドバーも隠す）
- popupのスイッチで、サイトごとにON/OFFを切り替える。ページの再読み込みは不要
- popupに現在のタブの状態を表示する

対象URLは`https://chatgpt.com/*`、`https://gemini.google.com/*`、`https://x.com/*`、`https://twitter.com/*`です。Chromeの権限は`storage`だけを使い、保存するのはサイトごとのON/OFFだけです。外部通信はせず、会話、投稿、入力内容、Cookieを保存も送信もしません。

## 仕組み

![UI Changerの構成図](docs/architecture.png)

popupのスイッチがサイトごとのON/OFFを保存し、その変更通知を受けたタブのcontent scriptが、`html`要素に属性を付け外しします。CSSは属性が付いている間だけ効きます。

図はChatGPTのタブの例です。GeminiとXのタブでも、サイト別のcontent scriptとCSSが同じ形で動きます。スイッチをOFFにしたときと、対象の画面を特定できないときは、属性を外してサイト標準の表示へ戻します。

## 使い方

Node.js 22以上とnpmが必要です。

```bash
npm install
npm run build
```

1. Chromeで`chrome://extensions/`を開き、「デベロッパー モード」を有効にする
2. 「パッケージ化されていない拡張機能を読み込む」で、このリポジトリの`dist/`を選ぶ
3. 開いていた対象サイトのタブを再読み込みする
4. ツールバーのアイコンからpopupを開き、サイトごとのスイッチで切り替える。初期状態は全サイトON

同じサイトの幅を変える別の拡張を使っている場合は、レイアウトが二重に適用されないよう無効にしてください。

更新するときは、`npm run build`の後に拡張機能を再読み込みし、対象サイトのタブも再読み込みします。タブを再読み込みするまで、ページは標準表示に戻ります。

### popupの表示

| 表示 | 意味 |
|---|---|
| This tab: Active | 横長レイアウトを適用中 |
| This tab: Standard layout | このサイトの設定がOFF |
| This tab: Standard layout (window too narrow) | 画面が狭いため標準表示 |
| This tab: Page not supported | 対象サイトだが、対象の画面ではない |
| This tab is not a supported site | 対象外のサイト、または再読み込みが必要なタブ |

## 開発と検証

| コマンド | 内容 |
|---|---|
| `npm run build` | `dist/`へ拡張を作る |
| `npm run typecheck` | 実装とテストの型を検査する |
| `npm test` | build、生成したJavaScriptの構文確認、単体テストを行う |
| `npm run test:e2e` | build後、拡張を読み込んだChromiumでE2Eテストを行う |
| `npm run clean` | `dist/`と`.test-dist/`を消す |
| `npm run icons` | 拡張アイコンのPNGを元SVG（`static/icons/app-icon.svg`、`app-icon-small.svg`）から作り直す |

`npm run test:e2e`と`npm run icons`はPlaywrightのChromiumを使います。未取得なら`npx playwright install chromium`を実行してください。アイコンのPNGはbuildでは作られないため、元SVGを変えたときは作り直してcommitします。

## フォルダ構成

| 場所 | 内容 |
|---|---|
| `src/core/` | 設定の保存、ON/OFFの切り替え、DOMの監視など全サイト共通の部品 |
| `src/sites/<サイト>/` | サイトごとのレイアウト実装とCSS |
| `src/popup/` | popupの画面 |
| `static/` | manifestとアイコン |
| `tests/` | 単体テストとE2Eテスト（`tests/e2e/`） |
| `scripts/` | build、型検査、テストのscript |

## 詳しい文書

- [全体の設計とサイトの足し方](docs/architecture.md)
- サイト別の設計、既知の制約、実機での確認手順: [ChatGPT](docs/sites/chatgpt.md)、[Gemini](docs/sites/gemini.md)、[X](docs/sites/x.md)
- [サービスロゴの取得元とライセンス](static/icons/sites/SOURCES.md)
