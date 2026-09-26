# サービスロゴの取得元

popupの各行に表示するサービスのロゴです。popupは外部通信をしないため、配布元から一度だけ取得したSVGをこのフォルダへ保存して使います。

## 取得元

| ファイル | サービス | 取得元 | 取得日 |
|---|---|---|---|
| `openai.svg` | ChatGPT（OpenAIのロゴ） | `https://cdn.jsdelivr.net/npm/simple-icons@15.22.0/icons/openai.svg` | 2026-09-26 |
| `googlegemini.svg` | Gemini | 形: `https://cdn.jsdelivr.net/npm/simple-icons@15.22.0/icons/googlegemini.svg`、色: `https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.95.1/icons/gemini-color.svg` | 2026-09-26 |
| `x.svg` | X | `https://cdn.jsdelivr.net/npm/simple-icons@15.22.0/icons/x.svg` | 2026-09-26 |

- Simple Icons（`simple-icons`）は version `15.22.0` に固定しています。OpenAIのロゴは version `16.0.0` でSimple Iconsから削除されたため、全ロゴを含む最後の version を使っています。
- Geminiの色は、現在の公式ロゴ（青を基調に、緑・赤・黄が重なるスパークル）を再現した lobe-icons（`@lobehub/icons-static-svg`）version `1.95.1` のグラデーションの色と座標を使っています。

## 取得後に加えた変更

- `openai.svg`、`x.svg`: 元のSVGには色の指定がありません。popupのライト/ダークどちらでも読めるよう、`<style>`で通常は黒（`#000`）、`prefers-color-scheme: dark`では白（`#fff`）に塗ります。図形（`path`）は変えていません。
- `googlegemini.svg`: Simple Iconsの図形（`path`）を4回重ね、下から青（`#3186FF`）、緑（`#08B962`）、赤（`#F94543`）、黄（`#FABC12`）のグラデーションで塗ります。グラデーションのidは`gemini-green`などへ名前を変えています。

## ライセンスと商標

- Simple Iconsのファイルは CC0 1.0 Universal で配布されています（`https://cdn.jsdelivr.net/npm/simple-icons@15.22.0/LICENSE.md`）。
- lobe-icons（`@lobehub/icons-static-svg`）は MIT License で配布されています。このリポジトリでは色の値と座標だけを使っています。
- ロゴは各社の商標です。OpenAIとChatGPTのロゴはOpenAI、GeminiのロゴはGoogle、XのロゴはX Corp.に帰属します。この拡張は各社と提携しておらず、承認も受けていません。ロゴは対象サービスを示すためだけに使います。
- 各社のブランド指針: OpenAI `https://openai.com/brand`、X `https://about.x.com/en/who-we-are/brand-toolkit`。
