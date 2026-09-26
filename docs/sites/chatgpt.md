# ChatGPT

`https://chatgpt.com/*`の会話画面を横長ディスプレイへ合わせる。変えるのは会話の横幅と配置だけで、会話内容、フォント、色、送信処理、認証状態は変えない。移行元は`Chatgpt_chromeUIchanger`（namespace `Cguic`）。

## 責務

| ファイル | 責務 |
|---|---|
| `src/sites/chatgpt/layout-names.ts` | 拡張が付けるclass名、html要素の属性名、CSS変数名の単一情報源 |
| `src/sites/chatgpt/chatgpt-selectors.ts` | ChatGPTのDOMを読むselectorの単一情報源 |
| `src/sites/chatgpt/layout-metrics.ts` | main幅から余白、会話キャンバス幅、compact判定を計算する純関数 |
| `src/sites/chatgpt/dom-queries.ts` | 会話画面のmain、会話列、入力欄の外枠を探す（読むだけ） |
| `src/sites/chatgpt/tag-plan.ts` | どの要素へどのclassを付けるかの計画を作る（DOMを変えない） |
| `src/sites/chatgpt/class-tagger.ts` | 計画をDOMへ差分で反映し、撤去時にclass属性を元の文字列へ戻す |
| `src/sites/chatgpt/layout-style.ts` | html要素へ`data-uic-chatgpt-layout`とCSS変数を書き、撤去時にstyle属性を元の文字列へ戻す |
| `src/sites/chatgpt/chatgpt-layout.ts` | `SiteLayout`の実装。いつ再計算し、いつ撤去するかを決め、部品と共通の監視部品を結線する |
| `src/sites/chatgpt/content.css` | ChatGPTの幅の変数の上書き。全規則を`html[data-uic-chatgpt-layout="wide"]`の下に置く |
| `src/sites/chatgpt/index.ts` | content scriptの入口 |

ON/OFF設定、popupとの通信、起動処理は共通基盤（`src/core/`）が担う。監視には`dom-watchers.ts`の`MutationWatcher`、`ResizeWatcher`、`AnimationFrameThrottle`を使う。

## 処理の流れ

1. `enable()`で要素の追加・削除の監視を始め、すぐに1回再計算する。
2. 再計算では、ターンまたは会話画面の入力欄を含む`main`を探す。見つからなければ付けたものをすべて外し、状態を`unavailable`にする。
3. 見つかれば`main`のサイズ監視を付け替え、付与計画を作ってDOMへ差分で反映し、`main.clientWidth`から寸法を計算してhtml要素へ書く。
4. 要素の追加・削除（SPA遷移、回答の追加、仮想スクロールによるターンの出し入れ）は、1フレームに1回の再計算へまとめる。
5. `main`のサイズ変化（サイドバー開閉、ウィンドウ幅の変更）は、同じフレーム内で寸法だけを書き直す。切り離された`main`の幅は測らず、再計算を予約する。
6. `disable()`で監視を止め、予約済みの再計算を取り消し、class、属性、CSS変数を外してclass属性とstyle属性を元の文字列へ戻す。

`getStatus()`は、`main`が見つからなければ`unavailable`、compactなら`compact`、それ以外は`applied`を返す。

## 2026年9月の実DOMで確認した構造

2026年9月26日に取得した実画面のスナップショット（会話3種類と新規チャット、ウィンドウ1456×812、サイドバーを閉じた状態）で確認した。スナップショットは個人の画面から取るためリポジトリへ入れない。

以前の前提だった`[data-message-author-role]`、`article`、`[data-testid^="conversation-turn-"]`、`.markdown`、`pre`、`form[data-type="unified-composer"]`、`#thread-bottom-container`はどれも存在しない。

```text
main
└ … [data-app-shell-main-content-top-fade]            --thread-content-responsive-max-width を選ぶ
  └ … .thread-scroll-container                        縦スクロールする領域
    ├ div（container-name: thread-content、overflow-x: clip）
    │ └ [data-thread-user-message-navigation-content]  会話列。--thread-content-max-width と
    │   │                                              --thread-body-max-width を宣言し、mx-auto、px 16px
    │   └ … [data-turn-key]                            1ターン
    │     ├ user:      … [data-user-message-bubble]    吹き出し。max-width: var(--user-chat-width) = 70%
    │     └ assistant: h4[data-conversation-role="assistant"]、活動の見出し（思考時間などと推測）、
    │                  [data-chatgpt-selection-message-id]
    │                  └ [data-markdown-text-style="assistant-message"]  本文の入れ物
    │                    ├ p / h1〜h3 / ul / ol / blockquote / hr
    │                    ├ div > div[data-markdown-copy][data-theme] > div.overflow-auto > code   コード
    │                    ├ div[data-markdown-table][data-wide-block] > … > table                   表
    │                    └ span[data-math-display="true"] > .katex-display                         ブロック数式
    │                  操作ボタン（max-width: var(--thread-content-max-width)）
    └ [data-thread-scroll-footer]（absolute、下端）
      └ [data-pip-obstacle="thread-footer"]            入力欄の外枠。会話列と同じ変数を宣言する
        └ div.contents × 5
          └ form[data-composer-placement="thread"][data-chatgpt-composer]
```

- 幅はCSS変数で決まる。`body`が`--thread-content-max-width: 48rem`と`--thread-content-expanded-max-width`、`--thread-content-compact-max-width: 40rem`、`--thread-body-inline-padding`（16px）を宣言し、アプリ本体の枠が`--thread-content-responsive-max-width`を選ぶ（領域が53.5rem未満なら40rem）。会話列と入力欄の外枠は、それぞれ`--thread-content-max-width: var(--thread-content-responsive-max-width)`と`--thread-body-max-width: calc(--thread-content-max-width + 16px × 2)`を宣言し、`max-width: var(--thread-body-max-width)`で中央に置かれる。
- コードブロックは本文の入れ物の幅いっぱい（`w-full`）になる。表は`width: fit-content`で、ChatGPT自身が会話列の右へはみ出してよい上限（`--wide-block-width`）を持つ。この上限は`--wide-block-panel-max-width`から計算され、`:root`の`--wide-block-panel-max-width-override`（無限大）で決まる。
- インラインのコードは`<code>`ではなく`span.inline-markdown[data-markdown-copy]`で、`data-theme`を持たない。インラインの数式は`[data-math-display="false"]`。
- 新規チャット画面の入力欄は`form[data-composer-placement="home"]`で、会話列も`[data-pip-obstacle="thread-footer"]`もない。
- 長い会話は仮想スクロールで一部のターンだけが描画される。
- class名の多くはビルドごとのhash付き（`MarkdownRoot-`の後に6文字前後の英数字が続く形など）で、selectorには使わない。

## レイアウトモデル

`main`要素の`clientWidth`を`W`とする。

- 左右余白: `clamp(16px, 2.5% × W, 48px)`
- 会話キャンバス: `min(W − 2 × 左右余白, 1680px)`
- `W < 960px`ではcompactとし、幅の上書きをやめてChatGPT標準の表示にする。幅0、負数、NaNも同じ扱いにする。

文章（段落、見出し、箇条書き、引用）、コード、表、数式、画像、思考時間の表示、操作ボタン、入力欄は、すべて会話キャンバス幅の1つの列に置く。本文とwide blockの幅の区別はない。配置は、ChatGPTが幅を決めるCSS変数を置き換えて作る。

- 会話列と入力欄の外枠の`--thread-content-max-width`を会話キャンバス幅にする。どちらもChatGPTの規則のまま中央に置かれるため、全要素の左端と右端がそろう。
- 会話列と入力欄の外枠の`--wide-block-panel-max-width-override`を`100%`にする。ChatGPTは表や画像を会話列の右へはみ出させるが、この値でその上限が列の幅になり、右端が列からはみ出さない。
- userの吹き出しは列の右端に寄り、上限は列の70%（ChatGPTの指定）のままになる。
- 表の外枠（`[data-markdown-table]`）は、ChatGPTが`width: fit-content`で内容の幅にするため、個別に印を付けて列の幅いっぱい（`width: 100%`）にする。列の少ない短い表も本文と同じ左端と幅になる。
- 表の中身（table要素とその親）も`min-width: 100%`で外枠の幅まで引き伸ばす。ChatGPTが横長として扱わない表（`[data-wide-block]`のない表）に使う規則と同じで、枠だけを広げると表が左に寄って右に空白が残るため。列より広い表は、ChatGPTの内側のスクロール領域の中で横にスクロールする。コードと長い数式も、それぞれの中でスクロールする。
- 印を付けるのは会話列、入力欄の外枠、会話列の中の表の外枠の3種類だけで、ターン、発言、ほかの本文のブロック、吹き出しには付けない。

例（fixture: サイドバー260px、会話列と入力欄の左右padding 16px）:

| ウィンドウ | W | 全要素の左端 / 幅 | userの発言の右端 |
|---|---|---|---|
| 1600px | 1340px | 293.5 / 1273 | 1566.5 |
| 2200px | 1940px | 390 / 1680 | 2070 |
| 1600px（サイドバーなし） | 1600px | 40 / 1520 | 1560 |
| 1220px | 960px | 284 / 912 | 1196 |

### 以前の版から変えた配置

以前の版は会話列を本文幅（`min(会話キャンバス, clamp(1200px, 80% × W, 1400px))`）にし、コード、表、数式、画像などのwide blockだけを会話キャンバス幅まで左右へ広げていた。今の版はユーザーの判断で、すべてを広い方（会話キャンバス幅）にそろえる。

- 文章、思考時間の表示、操作ボタン、入力欄が会話キャンバス幅になる。
- userの吹き出しの右端が会話キャンバスの右端にそろい、上限は会話キャンバス幅の70%になる。
- wide blockの分類（`content-classifier.ts`）と、wide blockを負の`margin-inline`で広げる規則は削除した。

## selector方針

優先順位は次のとおり。selectorは`chatgpt-selectors.ts`だけに書く。

1. `data-turn-key`、`data-thread-user-message-navigation-content`、`data-pip-obstacle`など意味を持つ属性
2. `main`、`form`などの意味要素
3. 親子関係と`closest()`による構造

ビルドごとに変わるhash class、Tailwindの任意値のclass、深い`nth-child`、表示文言には依存しない。2026年9月より前のDOM（`[data-message-author-role]`、`article`、`.markdown`など）への対応は残さない。

### 会話画面の判定（fail closed）

次のどちらかを含む`main`だけを対象にする。どちらもなければ何もしない。

- ターン: `[data-turn-key]`
- 会話画面の入力欄: `form[data-chatgpt-composer][data-composer-placement="thread"]`（会話を開いた直後はターンより先に描かれる）

新規チャット（`data-composer-placement="home"`）、GPT一覧、ライブラリ、設定、ログインは対象外で、popupは「Page not supported」を表示する。新規チャットで最初の送信をすると、ターンと会話列が追加された時点で適用する。

### 付与する要素

| class | 要素 | CSSで変えること |
|---|---|---|
| `uic-chatgpt-thread` | main内の会話列`[data-thread-user-message-navigation-content]` | `--thread-content-max-width`を会話キャンバス幅、`--wide-block-panel-max-width-override`を`100%`にする |
| `uic-chatgpt-composer-frame` | 会話画面の入力欄を含む`[data-pip-obstacle="thread-footer"]`（mainの内側にあるときだけ） | 同上 |
| `uic-chatgpt-table-frame` | 会話列の中の表の外枠`[data-markdown-table]` | `width: 100%`にし、中のtable要素とその親を`min-width: 100%`にする |

content.cssが上書きするChatGPTの変数は`--thread-content-max-width`と`--wide-block-panel-max-width-override`の2つだけで、単体テストで確かめる。コード（`[data-markdown-copy][data-theme]`）とブロック数式（`[data-math-display="true"]`）は実DOMで確認した構造で、E2Eの測定対象としてだけ使う。画像、Deep Research、ツールのカードは実DOMで未確認。

### 保守

ChatGPTの更新で効かなくなった場合は、まず`chatgpt-selectors.ts`と、会話列が今も`--thread-content-max-width`で幅を決めているか、表や画像のはみ出しが今も`--wide-block-panel-max-width-override`で止まるかを確認する。selectorを足すときは、実DOMで複数種類の会話に共通することを確かめ、`tests/sites/chatgpt/`の偽DOMのテストと`tests/e2e/chatgpt/fixtures/`を更新する。単体テストの偽DOMは単純なselector（tag、`#id`、`.class`、属性）だけを解釈するため、子孫結合子や`:scope`を使うと単体テストが例外で知らせる。

## 既知の制約

- ChatGPTのDOMは公開APIではない。fixtureは2026年9月の実DOMの構造を手で再現したもので、実画面との一致は手動確認と手元専用のスナップショットE2Eでしか保証できない。
- 文章も会話キャンバス幅（最大1680px）で表示されるため、広い画面では1行が長くなる（ユーザーの判断）。
- 監視は要素の追加・削除だけで、ChatGPTがclass属性や`data-composer-placement`だけを書き換えた場合は、次に要素が増減するまで印が付き直らない。
- 寸法は`main`の幅から決める。右側のパネルなどで会話の領域だけが狭くなった場合、会話列と入力欄はChatGPTの`w-full`で領域に収まるが、compactへの切り替えは`main`の幅で判定する。
- 縦のscrollbarが幅を持つ環境（Windowsなど）では、会話列はscrollbarの分だけ狭い領域の中央に、入力欄は領域全体の中央に置かれるため、左端がscrollbar幅の半分ずれると推測する（構造からの推測で未確認。ChatGPT標準の表示でも同じ構造）。
- GPT編集画面のプレビューなど、main内にターンと会話画面の入力欄を持つ画面は会話画面として扱う。
- Canvas（独立した編集領域）、モバイル表示、`chatgpt.com`以外は対象外。

## テスト

- 単体テスト（`tests/sites/chatgpt/`）: 寸法の純関数、会話画面の判定、付与計画、差分での付与と撤去、html要素への書き込みと撤去、ライフサイクルとの結線、`content.css`とclass名・CSS変数名の一致、上書きするChatGPTの変数。偽DOMは2026年9月の実DOMの属性と入れ子の順を再現する。
- E2E（`tests/e2e/chatgpt/layout.spec.ts`、`lifecycle.spec.ts`）: fixtureを拡張入りのChromiumで開き、`getBoundingClientRect`で位置と幅を実測する。ON/OFF後の`outerHTML`の一致、高速な切り替え、SPA遷移、ストリーミング相当の追加、新規チャットと最初の送信、横スクロール、対象外画面、popupの状態表示を確かめる。
- 手元専用のE2E（`tests/e2e/chatgpt/snapshot.spec.ts`）: 実DOMのスナップショットを`https://chatgpt.com/c/…`として配信し、1456px、1920px、2560px、1100px、900pxで本文、コード、表の外枠（短い表を含む）、数式、入力欄が同じ左端と幅になること、userの吹き出しが列の右端に寄ること、横スクロールがないこと、OFFでDOMが元へ戻ることを実測する。スナップショットにはscriptがなくReactが動かないため、SPAの動きはfixtureのE2Eで確かめる。

```sh
# スナップショットのフォルダを渡したときだけ動く。渡さなければskipになる。
UIC_SNAPSHOT_DIR=/path/to/snapshots npx playwright test tests/e2e/chatgpt/snapshot.spec.ts
# 1920pxのON/OFFのスクリーンショットを保存する場合
UIC_SNAPSHOT_DIR=/path/to/snapshots CHATGPT_SCREENSHOT_DIR=/path/to/shots npx playwright test tests/e2e/chatgpt/snapshot.spec.ts
```

フォルダには`uic-snap-chatgpt-conversation-code.html`、`uic-snap-chatgpt-conversation-math.html`、`uic-snap-chatgpt-conversation-table.html`、`uic-snap-chatgpt-newchat.html`を置く。以前の版の拡張を入れたまま取得したスナップショットでも動くよう、配信前に拡張の印を取り除く。

### スナップショットE2Eの実測値（2026年9月26日）

サイドバーを閉じた状態（幅52pxのレールとmainの枠線1px）で、会話の領域は左端53px、幅はウィンドウ幅 − 53px。3種類の会話で同じ値になった。

| ウィンドウ | モード | 本文、コード、数式、入力欄の左端 / 幅 | userの吹き出しの右端 |
|---|---|---|---|
| 1456px | wide | 88.08 / 1332.83 | 1420.92 |
| 1920px | wide | 146.5 / 1680 | 1826.5 |
| 2560px | wide | 466.5 / 1680 | 2146.5 |
| 1100px | wide | 79.19 / 994.63 | 1073.82 |
| 900px | compact | 156.5 / 640 | 796.5 |

表の外枠は、wideの各幅で本文と同じ左端と幅になった（1456pxで88.08 / 1332.83、1920pxと2560pxで幅1680、1100pxで79.19 / 994.63）。table要素は列の幅以上で、列より広い表は外枠の中でスクロールする。900px（compact）はChatGPT標準の表示で、外枠は内容の幅（156.5 / 608）になった。

## 手動確認

実行していない項目をPASSにしない。確認したcommit SHAとChromeのバージョンを記録する。上のスナップショットE2Eは実画面の構造での寸法を確かめるが、React、仮想スクロール、ストリーミングは動かないため、次の項目は実機で確かめる。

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
| 通常の長文回答が会話キャンバス幅（最大1680px）で表示される | NOT RUN | |
| 見出し・箇条書き・引用が会話キャンバス幅で表示される | NOT RUN | |
| 思考時間の表示と操作ボタン（コピーなど）が本文と同じ左端にそろう | NOT RUN | |
| 長いコードブロックが会話キャンバス幅で、コード内だけ横スクロールする | NOT RUN | |
| コードブロックの見出し（言語名とコピー）がスクロール中も上に残る | NOT RUN | |
| 列数の多い表が会話キャンバス幅までに収まり、右端が本文からはみ出さず、表の中だけ横スクロールする | NOT RUN | |
| 列の少ない短い表の外枠と罫線が本文と同じ幅になる | NOT RUN | |
| 表のコピーなどの操作ボタンが表の右上に出る | NOT RUN | |
| 画像・グラフが会話キャンバス幅に収まり、右端が本文からはみ出さない | NOT RUN | |
| ブロック数式が会話キャンバス幅で表示され、長い数式は数式の中だけ横スクロールする | NOT RUN | |
| Deep Researchの結果・ツールのカード | NOT RUN | |
| 検索結果・出典の表示が崩れない | NOT RUN | |
| userの発言が右寄せで、吹き出しの右端が本文と入力欄の右端にそろう | NOT RUN | |
| userの添付画像が右寄せのまま | NOT RUN | |
| 本文、コード、表、数式、入力欄の左端・幅がそろう（1600px以上の画面を含む） | NOT RUN | |
| 入力欄の添付・ツールのメニューが開ける | NOT RUN | |
| 回答のストリーミング中と完了後に崩れない | NOT RUN | |
| 長い会話をスクロールして、後から描画されたターンも同じ幅になる | NOT RUN | |
| 新規チャット画面は変わらず、popupが「Page not supported」 | NOT RUN | |
| 新規チャットで最初の送信後に会話へ適用される | NOT RUN | |
| サイドバーの開閉に追従する | NOT RUN | |
| ウィンドウ幅を960px前後で変えても点滅しない | NOT RUN | |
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
| 右側のパネル（出典など）を開いた会話 | NOT RUN | |

### 失敗時に記録すること

- URLの画面種別。会話IDなど個人の値は伏せる
- サイドバーの状態、zoom、ウィンドウ幅
- 崩れた要素
- DevToolsで確認した安定した属性と親子構造（`data-turn-key`、`data-markdown-text-style`、`data-pip-obstacle`など）と、会話列の`--thread-content-max-width`の計算値
- 再現手順
- スクリーンショット。会話内容や個人情報を含めない
