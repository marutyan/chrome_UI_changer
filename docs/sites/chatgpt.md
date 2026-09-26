# ChatGPT

`https://chatgpt.com/*`の会話画面を横長ディスプレイへ合わせる。変えるのは会話の横幅と配置だけで、会話内容、フォント、色、送信処理、認証状態は変えない。移行元は`Chatgpt_chromeUIchanger`（namespace `Cguic`）。

## 責務

| ファイル | 責務 |
|---|---|
| `src/sites/chatgpt/layout-names.ts` | 拡張が付けるclass名、html要素の属性名、CSS変数名の単一情報源 |
| `src/sites/chatgpt/chatgpt-selectors.ts` | ChatGPTのDOMを読むselectorの単一情報源 |
| `src/sites/chatgpt/layout-metrics.ts` | main幅から余白、本文幅、キャンバス幅、compact判定を計算する純関数 |
| `src/sites/chatgpt/dom-queries.ts` | 会話画面のmain、Composer、Composerの外枠、turn直下の要素、祖先の経路を探す（読むだけ） |
| `src/sites/chatgpt/content-classifier.ts` | assistant本文の入れ物を探し、各ブロックをtextかwideに分類する（読むだけ） |
| `src/sites/chatgpt/tag-plan.ts` | どの要素へどのclassを付けるかの計画を作る（DOMを変えない） |
| `src/sites/chatgpt/class-tagger.ts` | 計画をDOMへ差分で反映し、撤去時にclass属性を元の文字列へ戻す |
| `src/sites/chatgpt/layout-style.ts` | html要素へ`data-uic-chatgpt-layout`とCSS変数を書き、撤去時にstyle属性を元の文字列へ戻す |
| `src/sites/chatgpt/chatgpt-layout.ts` | `SiteLayout`の実装。いつ再計算し、いつ撤去するかを決め、部品と共通の監視部品を結線する |
| `src/sites/chatgpt/content.css` | 幅の上書き。全規則を`html[data-uic-chatgpt-layout="wide"]`の下に置く |
| `src/sites/chatgpt/index.ts` | content scriptの入口 |

ON/OFF設定、popupとの通信、起動処理は共通基盤（`src/core/`）が担う。監視には`dom-watchers.ts`の`MutationWatcher`、`ResizeWatcher`、`AnimationFrameThrottle`を使う。

## 処理の流れ

1. `enable()`で要素の追加・削除の監視を始め、すぐに1回再計算する。
2. 再計算では、発言またはComposerを含む`main`を探す。見つからなければ付けたものをすべて外し、状態を`unavailable`にする。
3. 見つかれば`main`のサイズ監視を付け替え、付与計画を作ってDOMへ差分で反映し、`main.clientWidth`から寸法を計算してhtml要素へ書く。
4. 要素の追加・削除（SPA遷移、回答の追加）は、1フレームに1回の再計算へまとめる。
5. `main`のサイズ変化（サイドバー開閉、ウィンドウ幅の変更）は、同じフレーム内で寸法だけを書き直す。切り離された`main`の幅は測らず、再計算を予約する。
6. `disable()`で監視を止め、予約済みの再計算を取り消し、class、属性、CSS変数を外してclass属性とstyle属性を元の文字列へ戻す。

`getStatus()`は、`main`が見つからなければ`unavailable`、compactなら`compact`、それ以外は`applied`を返す。

## レイアウトモデル

`main`要素の`clientWidth`を`W`とする。

- 左右余白: `clamp(16px, 2.5% × W, 48px)`
- 会話キャンバス: `min(W − 2 × 左右余白, 1680px)`
- 本文: `min(会話キャンバス, clamp(1200px, 80% × W, 1400px))`
- `W < 960px`ではcompactとし、幅の上書きをやめてChatGPT標準の表示にする。幅0、負数、NaNも同じ扱いにする。

配置は次のとおり。

- 発言のturn直下の要素（turnFrame）とComposerの外枠（composerFrame）は、会話キャンバス幅でmainの中央に置く。ChatGPTが付ける左右padding（`--thread-content-margin`）はその内側に残る。
- 段落、見出し、箇条書きなどのtext blockとComposerは、本文幅を上限にキャンバスの内側で中央に置く。左端と幅が一致する。
- コード、表、画像、図、ブロック数式、既知の大型カードのwide blockは、キャンバスの内側いっぱいに広げ、はみ出す分はブロックの中でスクロールさせる。
- userの発言は外側のturnだけをキャンバスへ広げ、吹き出しには印を付けない。吹き出しは右寄せのままで、上限はChatGPTの指定（列の内側の割合）に従う。

例（サイドバー260px、ChatGPTの左右padding 24pxのfixtureで実測）:

| ウィンドウ | W | 本文の左端 / 幅 | wide blockの左端 / 幅 | Composerの左端 / 幅 |
|---|---|---|---|---|
| 1600px | 1340px | 330 / 1200 | 317.5 / 1225 | 330 / 1200 |
| 2200px | 1940px | 530 / 1400 | 414 / 1632 | 530 / 1400 |
| 1220px | 960px | 308 / 864 | 308 / 864 | 308 / 864 |

### 移行元から変えた配置

移行元は本文をキャンバスの左端へ寄せ、Composerの外枠を本文幅で中央に置いていた。キャンバスが本文より広くなる`W > 約1263px`では、本文とComposerの左端と幅がずれていた（README上は「本文と入力欄の左端・幅を統一」）。

| ウィンドウ | 移行元の本文 | 移行元のComposer | 統合版の本文とComposer |
|---|---|---|---|
| 1600px | 317.5 / 1200 | 354 / 1152 | 330 / 1200 |
| 2200px | 414 / 1400 | 554 / 1352 | 530 / 1400 |

統合版はComposerの外枠をturnFrameと同じキャンバス幅にし、本文とComposerを同じ幅でキャンバス内の中央に置く。Composerはこれまでどおりmainの中央にあり、`W ≤ 約1263px`では移行元と同じ位置と幅になる。wide blockとuserの吹き出しの位置は変えていない。

## selector方針

優先順位は次のとおり。selectorは`chatgpt-selectors.ts`だけに書く。

1. `data-message-author-role`、`data-testid`、`data-type`など意味を持つ属性
2. `main`、`article`、`form`、`pre`、`table`などの意味要素
3. 親子関係と`closest()`による構造
4. `.markdown`、`.katex-display`など意味が安定したclass（限定的に使う）

ビルドごとに変わるhash class、深い`nth-child`、表示文言には依存しない。

### 会話画面の判定（fail closed）

次のどちらかを含む`main`だけを対象にする。どちらもなければ何もしない。

- `[data-message-author-role="assistant"]`または`[data-message-author-role="user"]`
- `form[data-type="unified-composer"]`、または`#prompt-textarea` / `[contenteditable="true"]`を含む`form`

### 付与する要素

| class | 要素 |
|---|---|
| `uic-chatgpt-turn` | 発言を含む`[data-testid^="conversation-turn-"]`または`article` |
| `uic-chatgpt-turn-frame` | turn直下で発言を含む要素 |
| `uic-chatgpt-width-path` | turnFrameから発言までの間の要素 |
| `uic-chatgpt-assistant-message` | assistantの発言 |
| `uic-chatgpt-content-root` | assistant本文の入れ物（`[data-message-content]`、`.markdown`、なければ本文らしい子が最も多いdiv） |
| `uic-chatgpt-text-block` / `uic-chatgpt-wide-block` | content root直下の各ブロック |
| `uic-chatgpt-composer-frame` | Composerから最大5段上った外枠。発言を含む要素とmainの手前で止まる |
| `uic-chatgpt-composer-path` | composerFrameからComposerまでの間の要素 |
| `uic-chatgpt-composer` | Composerのform |

### wide blockの判定

content root直下の要素が次のどれかに当たればwide blockにする。

- 要素自身が`pre`、`table`、`figure`、`img`、`svg`、`canvas`、`[role="table"]`、`.katex-display`、`data-testid`に`research`または`tool`を含む要素
- 子孫に`pre`、`table`、`figure`、`[role="table"]`、`.katex-display`を含む
- 直下の子が`img`、`svg`、`canvas`、`data-testid`に`research`または`tool`を含む要素

段落内のアイコン（button内のsvgなど）では全幅にしない。未知のカードはtext blockにし、操作UIを誤って全幅にするより狭い表示を優先する。

### 保守

ChatGPTの更新で効かなくなった場合は、まず`chatgpt-selectors.ts`を確認する。selectorを足すときは、実DOMで複数種類の会話に共通することを確かめ、`tests/sites/chatgpt/`の偽DOMのテストと`tests/e2e/chatgpt/fixtures/`を更新する。単体テストの偽DOMは単純なselector（tag、`#id`、`.class`、属性）だけを解釈するため、子孫結合子や`:scope`を使うと単体テストが例外で知らせる。

## 既知の制約

- ChatGPTのDOMは公開APIではない。fixtureは2025〜2026年のDOM構造を基に作ったもので、実画面との一致は手動確認でしか保証できない。
- コードを含む箇条書きは、箇条書き全体がwide blockになり、文章もキャンバス幅で表示される（移行元と同じ）。
- 画像を2段以上深く包んだ未知のカードはtext blockになる（移行元と同じ）。
- 1つの発言に`.markdown`が複数ある場合は、最初の1つだけを本文として分類する。
- 監視は要素の追加・削除だけで、ChatGPTがclass属性だけを書き換えた場合は、次に要素が増減するまで印が付き直らない。回答の完了時は操作ボタンが追加されるため、通常は付き直る。
- 長いuserの発言の吹き出しは、ChatGPTの指定どおり列の内側の70%まで広がる（キャンバスが広いほど標準より広くなる。移行元と同じ）。
- GPT編集画面のプレビューなど、main内に発言とComposerを持つ画面は会話画面として扱う。
- Canvas（独立した編集領域）、モバイル表示、`chatgpt.com`以外は対象外。

## テスト

- 単体テスト（`tests/sites/chatgpt/`）: 寸法の純関数、会話画面の判定、分類、付与計画、差分での付与と撤去、html要素への書き込みと撤去、ライフサイクルとの結線、`content.css`とclass名・CSS変数名の一致。
- E2E（`tests/e2e/chatgpt/`）: fixtureを拡張入りのChromiumで開き、`getBoundingClientRect`で位置と幅を実測する。ON/OFF後の`outerHTML`の一致、高速な切り替え、SPA遷移、ストリーミング相当の追加、新規チャットの最初の送信、横スクロール、対象外画面、popupの状態表示を確かめる。

## 手動確認

実行していない項目をPASSにしない。確認したcommit SHAとChromeのバージョンを記録する。

### 環境

- Commit SHA: 要記入
- Chrome version: 要記入
- OS: 要記入
- 画面解像度: 要記入

### 準備

1. `npm install`
2. `npm run build`
3. `chrome://extensions/`でデベロッパーモードを有効にする
4. `dist/`をパッケージ化されていない拡張機能として読み込む
5. commitを更新した場合は、build後に拡張機能とChatGPTのタブを再読み込みする

### チェックリスト

| 項目 | 結果 | 観測結果 |
|---|---|---|
| 通常の長文回答が本文幅で表示される | NOT RUN | |
| 見出し・箇条書きが本文幅で表示される | NOT RUN | |
| 長いコードブロックがキャンバス幅で、コード内だけ横スクロールする | NOT RUN | |
| コードブロックの見出し（言語名とコピー）がスクロール中も上に残る | NOT RUN | |
| 列数の多い表がキャンバス幅で、表の中だけ横スクロールする | NOT RUN | |
| 画像・グラフがキャンバス幅に収まる | NOT RUN | |
| ブロック数式がキャンバス幅で表示される | NOT RUN | |
| Deep Researchの結果・ツールのカード | NOT RUN | |
| 思考過程・検索結果の表示が崩れない | NOT RUN | |
| userの発言が右寄せで、吹き出しが読みやすい幅 | NOT RUN | |
| 入力欄と本文の左端・幅がそろう（1600px以上の画面を含む） | NOT RUN | |
| 入力欄の添付・ツールのメニューが開ける | NOT RUN | |
| 回答のストリーミング中と完了後に崩れない | NOT RUN | |
| 新規チャットで最初の送信後も会話がキャンバス幅のまま | NOT RUN | |
| サイドバーの開閉に追従する | NOT RUN | |
| ウィンドウ幅を960px前後で変えても点滅しない | NOT RUN | |
| 新規チャットへのSPA遷移 | NOT RUN | |
| 過去のチャットへのSPA遷移 | NOT RUN | |
| プロジェクト内のチャット | NOT RUN | |
| popupでOFF→標準表示へ戻る→ON | NOT RUN | |
| popupの状態表示（Active / window too narrow / Page not supported） | NOT RUN | |
| ダークモード | NOT RUN | |
| ライトモード | NOT RUN | |
| Chrome zoom 80% | NOT RUN | |
| Chrome zoom 100% | NOT RUN | |
| Chrome zoom 125% | NOT RUN | |
| ページ全体の横スクロールが出ない | NOT RUN | |
| 設定画面を開いても設定の表示は変わらない | NOT RUN | |
| GPT一覧・ライブラリ・画像・Codexなどの画面へ誤適用しない（popupが「Page not supported」） | NOT RUN | |
| GPT編集画面のプレビュー | NOT RUN | |
| Canvasを開いた会話 | NOT RUN | |

### 失敗時に記録すること

- URLの画面種別。会話IDなど個人の値は伏せる
- サイドバーの状態、zoom、ウィンドウ幅
- 崩れた要素
- DevToolsで確認した安定した属性と親子構造（`data-testid`、`data-message-author-role`など）
- 再現手順
- スクリーンショット。会話内容や個人情報を含めない
