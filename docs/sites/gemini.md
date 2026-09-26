# Gemini

Gemini（`https://gemini.google.com/*`）の会話画面を横長ディスプレイへ合わせる。変えるのは会話の横幅と配置だけで、会話内容、フォント、色、送信処理、認証状態は変えない。移行元は`Gemini_chromeUIchanger`（commit `f303c45`）。

## 責務

| ファイル | 責務 |
|---|---|
| `src/sites/gemini/layout-markers.ts` | 拡張が付ける目印の単一情報源。役割の属性名と役割の一覧、html要素の属性、CSS変数 |
| `src/sites/gemini/gemini-selectors.ts` | GeminiのDOMを探すselectorの単一情報源 |
| `src/sites/gemini/layout-metrics.ts` | 寸法の計算（純関数）。列幅から余白・キャンバス・本文幅を、実測値から入力欄の位置と幅を計算する |
| `src/sites/gemini/content-classifier.ts` | Model応答の本文の親の特定と、直下の子のtext/wide分類（DOMを読むだけ） |
| `src/sites/gemini/conversation-locator.ts` | 会話画面の範囲、メッセージ、ターン、入力欄とその枠、Userの吹き出しの検出（DOMを読むだけ） |
| `src/sites/gemini/layout-plan.ts` | 検出と分類の結果から「どの要素へどの役割を付けるか」の計画を作る（DOMを読むだけ） |
| `src/sites/gemini/dom-tagger.ts` | 計画をDOMへ反映する。差分だけを書き、計画にない目印を文書全体から外す |
| `src/sites/gemini/layout-style-writer.ts` | html要素の属性とCSS変数の書き込みと撤去 |
| `src/sites/gemini/layout-geometry.ts` | 幅と位置の読み取り（`clientWidth`、`getBoundingClientRect`、`getComputedStyle`） |
| `src/sites/gemini/gemini-layout.ts` | `SiteLayout`の実装。監視部品の張り外しと、検出→計画→付与→計測→書き込みの順序を担う。依存は`GeminiLayoutDependencies`で注入する |
| `src/sites/gemini/index.ts` | 入口。共通の`startSiteContentScript`へ渡すだけ |
| `src/sites/gemini/content.css` | 見た目。拡張の目印だけを参照し、Geminiのclass名は参照しない |

ON/OFFの保存、popupとの通信、起動、多重enable/disableの防止は共通基盤（`src/core/`）が担う。DOM変更の監視、リサイズの監視、rAFでの間引きは共通の`MutationWatcher`、`ResizeWatcher`、`AnimationFrameThrottle`を使う。

`GeminiLayout`の再計算は次の順に行う。`enable()`で1回目を同期で行い、以後はElementの追加・削除と会話の列のリサイズのたびに1フレーム1回行う。

1. `findConversationRegion`で会話画面を探す。見つからなければ目印、属性、CSS変数をすべて外して終わる
2. `buildLayoutPlan`で会話の列の中の役割の計画を作り、`DomTagger.apply`で差分だけを書く
3. 会話の列の`clientWidth`を測り、`calculateLayoutMetrics`で寸法を計算して`LayoutStyleWriter`で書く
4. wideのときは、最後に表示されている本文ブロックと入力欄の親の位置を測り、`calculateComposerAlignment`で入力欄の位置と幅を書く

## レイアウトモデル

Geminiの会話の列（`chat-window`、サイドバーを含まない）の実測幅を`W`とする。

| 値 | 式 |
|---|---|
| 左右余白 `g` | `clamp(16px, 2.5% × W, 48px)` |
| 会話キャンバス `C` | `min(W - 2g, 1680px)` |
| 本文幅 `T` | `min(C, clamp(1200px, 80% × W, 1400px))` |

`W < 960px`では`compact`として幅の上書きをすべて止め、Geminiの標準表示にする。popupには「Standard layout (window too narrow)」と出る。

| 要素 | 幅と位置 |
|---|---|
| ターンの枠（`turn-frame`） | `min(100% - 2g, C)`で中央。ターンの親からchat-windowの手前までの祖先は全幅にする |
| text block（段落、見出し、箇条書きなど） | `min(100%, T)`で左寄せ |
| wide block（コード、表、画像、グラフ、横長数式、既知の大型カード） | 本文の親の幅いっぱい（最大`C`）。はみ出す分はブロック内でスクロールする |
| Userの吹き出し | 幅はGeminiの標準のまま、キャンバスの右端へ寄せる |
| 入力欄 | 本文ブロックの左端と幅へ揃える（実測）。本文がない画面（新規チャット）では移行元と同じく本文幅で中央に置く |

例（サイドバーを閉じた1920pxの画面、`W=1848`）: 余白46.2px、キャンバス1680px、本文1400px。

## 目印

- 要素には`data-uic-gemini`属性へ役割名を空白区切りで付ける（例: `data-uic-gemini="turn turn-frame assistant-message"`）。GeminiはAngularの再描画でclass属性を書き換えることがあるため、classは使わない。
- html要素には、会話画面の幅を測れた間だけ`data-uic-gemini-enabled="true"`と`data-uic-gemini-layout="wide|compact"`を付け、入力欄を揃えられた間だけ`data-uic-gemini-composer="aligned"`を付ける。CSS変数は`--uic-gemini-*`をhtml要素のstyleへ書く。
- `content.css`の全規則は`html[data-uic-gemini-enabled="true"][data-uic-gemini-layout="wide"]`の下にある。OFF、compact、会話画面でないページでは何も効かない。
- OFFでは、文書全体から`data-uic-gemini`を外し、html要素の属性とCSS変数を外し、拡張が作った空のstyle属性も外す。E2Eで、OFF後の全要素の属性が拡張を入れる前と一致することを確かめている。

## 2026年9月の実DOMで確かめた構造

2026年9月26日に、実際のgemini.google.comから保存したDOMのスナップショット（コード・表を含む会話画面と、新規チャット画面`/app`）で確かめた。スナップショットは個人の会話から作るため、リポジトリには入れていない。

### 会話画面の親子関係

```text
main.chat-app
└ bard-sidenav-container
  ├ bard-sidenav（サイドバー。開くと288px、閉じると52px）
  └ bard-sidenav-content > .content-wrapper > .main-content > .content-container
    └ chat-window（会話の列。幅の計測に使う）
      └ .chat-container（会話の履歴と入力欄を縦に並べる）
        ├ chat-window-content（display: contents）
        │ └ #chat-history.chat-history-scroll-container > infinite-scroller.chat-history
        │   └ .conversation-container（1往復ごと。直下のuser-queryとmodel-responseがターン）
        │     ├ user-query > span.user-query-container > user-query-content > .user-query-container
        │     │   > .query-content > .query-bubble-with-status > .user-query-bubble-with-background（吹き出し）
        │     └ model-response > div > response-container > .response-container
        │         ├ .response-container-header
        │         ├ .presented-response-container > .response-container-content > .response-content
        │         │   > model-response-content > structured-content-container > .container
        │         │   > message-content > .markdown.markdown-main-panel（本文の親）
        │         └ .response-container-footer（評価やコピーのボタン）
        └ input-container（入力欄の枠）
          ├ .input-area-container（入力欄） > fieldset.input-area-fieldset > input-area-v2 > .input-area > … > rich-textarea
          └ hallucination-disclaimer
```

- 新規チャット画面も`chat-window > .chat-container > [chat-window-content, input-container]`で、履歴の中は`.zero-state-container`になる。会話がないため`model-response`、`user-query`、`.conversation-container`はない。
- `.bottom-container`、`form`、`textarea`、アイコン欄（`.avatar-gutter`）は、どちらの画面にもなかった。`.bottom-container`は古い構造の候補として残している。
- サイドバー（`conversations-list`など）には、会話画面の証拠になる要素がない。

### 本文の中のブロック

- 本文の親（`.markdown`）の直下に、`h3`、`h4`、`p`、`ol`、`ul`、表の包み（`div.horizontal-scroll-wrapper > .table-block-component > response-element > table-block > .table-block > .table-content > table`）が並ぶ。
- コードブロックは`response-element.no-md > code-block > .code-block > … > pre`。今回の会話では箇条書きの項目の中にあり、その箇条書き全体がwide blockになる（設計どおり、深さを問わずコードを含む子はwide）。
- 段落内のリンクや引用は`response-element > link-block`、`source-footnote > sup`、`sources-carousel-inline > source-inline-chip`で、段落はtext blockのまま。
- 数式は今回の会話になかった。Geminiのstyle sheetには`.math-block .katex-display`の規則があり、`.katex-display`はwide blockの許可リストに入っている。画像と図も今回はなかった。

### Geminiが幅を決めている仕組み

`chat-window-content`に`enable-extended-and-xl-grid`と`enable-luminous-content-width-update`のclassが付き、次の規則で幅が決まる。移行元の頃の「会話の列全体を約760pxに狭める」方式ではなくなっていた。

- 会話の列と`.conversation-container`は全幅（`max-width: none`）。本文の親も全幅。
- 本文の親の直下の各ブロックに`max-width: 708px; margin-inline: auto`（詳細度の高い`:not(#_)`付き）が付き、1つずつ中央に置かれる。コードを含むブロックは740px、表を含むブロックは`max-width: none`で列の幅いっぱい。
- `user-query`は`max-width: 708px; margin-inline: auto`。吹き出しは`.query-content`の`justify-content: flex-end`で右に寄り、最大幅は476pxから左右の余白を引いた幅。
- `.response-container-header`、`.response-container-footer`、`model-response-disclaimers`も`max-width: 708px; margin-inline: auto`。拡張はこれらに触れないため、wideの間もキャンバスの中で708px幅の中央に残る。
- `.input-area-container`は`max-width: 660px`で中央寄せ。`input-container`は`position: relative`、`display: flex`（縦並び）、左右のpadding 16px。
- 新規チャット画面と、入力欄が画面中央から下へ移るアニメーションの間、`.input-area-container`にはstyle属性で`position: absolute`が付く。
- CSS変数`--bard-chat-window-content-width-default: 708px`、`--bard-chat-window-max-width-default`（708px + 16px）が既定の幅の元になっている。

拡張の`content.css`はすべて`!important`のため、これらの`max-width`と`margin-inline`に勝つ。

### 確認結果と修正

| 項目 | 結果 |
|---|---|
| `gemini-selectors.ts`の会話画面の証拠、会話の列、メッセージ、本文の親、吹き出し、入力欄、入力欄の内側 | 実DOMに一致した |
| ターン | `.conversation-container`の直下の`user-query`と`model-response`がターンになる。`[class*="turn"]`などに一致する要素はなかった |
| 入力欄の枠 | 実DOMには`.bottom-container`がなく、子が1つだけの包み要素を遡る処理が枠を決めていた。通常は`input-container`になるが、撮影時に付いていた目印では、会話の履歴を含む`.chat-container`が枠になっていた（目印を付けた時点で`.chat-container`の子が`input-container`だけだったと考えられる）。`input-container`で止めるよう直した |
| 入力欄の位置 | `.input-area-container`が`position: absolute`のとき、入力欄は包含ブロックのpadding領域の左端から始まるのに、親の内容領域を基準に測っていた。スナップショットでは本文と左端がそろわず、実際のGeminiのCSS（`input-container`が`position: relative`で左右padding 16px）では16pxずれる。包含ブロック（offsetParent）を基準に測るよう直した |
| wide blockの分類 | 表の包みとコードを含む箇条書きがwide、それ以外の見出し・段落・箇条書きがtextになった |

## selector方針

### 優先順位

1. `model-response`、`user-query`、`chat-window`、`rich-textarea`、`data-test-id`、`role`など意味を持つcustom elementと属性
2. `main`、`form`、`pre`、`code-block`、`table`など意味要素
3. 親子関係と`closest()`による構造（`.conversation-container`、`.bottom-container`、`input-container`）
4. `.markdown`、`message-content`、`.text-content`など意味が安定しているclassを限定的なfallbackとして使う

ビルドごとに変わるhash class、深い`nth-child`、表示文言には依存しない。複数の候補がある場合は配列の優先順に1つずつ探す（`querySelector`はselector listの順ではなく文書順で返すため）。

### fail closed

次のいずれかを確認できた場合だけ適用する。一般的な`form`、`textarea`、`contenteditable`は設定画面やGem管理画面にもあるため、証拠にしない。

- Modelメッセージ（`model-response`、`[data-test-id="model-response"]`など）
- Userメッセージ（`user-query`、`[data-test-id="user-query"]`など）
- `.conversation-container`
- Gemini固有の入力欄（`.input-area-container`、`rich-textarea`）

### wide blockの許可リスト

本文の親の直下の子のうち、次を含むものをwide blockにする。未知のカードは、操作UIを誤って全幅にしないようtext blockにする。

- 深さを問わず含めばwide: `pre`、`code-block`、`table`、`[role="table"]`、`.table-block`、`table-block`、`.table-block-component`、`.horizontal-scroll-wrapper`、`[class*="code-block"]`、`[class*="formatted-code-block"]`、`.katex-display`
- 子自身か直接の子のときだけwide: `img`、`svg`、`canvas`、`data-testid`に`research`か`tool`を含む要素、`data-test-id`に`tool`を含む要素

### 保守

Gemini更新後に表示が効かない場合は、まず`gemini-selectors.ts`を確認する。selectorを足す場合は、実DOMで複数種類の会話に共通することを確認し、`tests/sites/gemini/`の模擬DOMテストと、必要なら`tests/e2e/gemini/fixtures/conversation.html`を更新する。

## 移行元から変えた点

数値（1200〜1400px、1680px、960px未満compact、余白のclamp）は変えていない。次は移行元の不具合の修正で、見た目が変わるものを含む。

| 項目 | 移行元 | 統合版 | 理由 |
|---|---|---|---|
| 幅を測る要素 | `main`（Geminiではサイドバーを含む） | `chat-window`（幅がなければ`main`） | サイドバーを開閉しても`W`が変わらず、compact判定と寸法が追従しなかった |
| 会話画面でないページ | 証拠のない`main`もfallbackとして返し、設定画面などにも属性とCSS変数を付けていた | 証拠がなければ何もしない | fail closedの方針どおりにする |
| 入力欄の位置 | 本文幅から余白を2回引いた幅で中央寄せ。広い画面では本文より右にずれていた（移行元のスクリーンショットでは1600pxの画面で本文の左端140px、入力欄226px） | 本文ブロックの左端と幅を実測して揃える | 「Model本文と入力欄の左端・幅を統一」を満たすため |
| Userの吹き出し | Gemini内部の中央寄せの列に残り、キャンバスの右端へ寄らなかった | 標準の幅のまま右端へ寄せる | 「Userメッセージの右寄せ」を満たすため |
| 幅の経路の目印 | メッセージ自身がターンのとき、html要素まで`width-path`を付け、OFF後も`main`、`body`、`html`に残していた | ターンの親からchat-windowの手前までに限る | 撤去漏れと、無関係な祖先への幅指定をなくす |
| ターンの判定 | 付けたclass名（`gcuic-turn-frame`）が`[class*="turn"]`に一致し、入れ子のターンが再計算のたびに内側へずれた | 目印をclassから専用のdata属性へ移した | 判定が自分の目印に影響されないようにする |
| 入力欄の候補 | selector listを1回の`querySelector`で探し、文書順で先に来た`form`（応答内のformなど）を入力欄にすることがあった | 優先順に探し、メッセージ内の要素を除く | 優先順位どおりにする |
| 入力欄の枠 | 新規チャット画面で会話の列全体まで遡り、見出しごと本文幅へ狭めていた | `.bottom-container`、なければ`input-container`、どちらもなければ子が1つだけの包み要素に限る | 入力欄以外を狭めない |
| 本文の親 | 最初のMarkdownだけ | 入れ子でないMarkdownをすべて | 思考過程の欄が回答より前にあると、回答が分類されなかった |
| 幅の計測 | DOM変更時は`clientWidth`、リサイズ時は`contentRect.width` | どちらも`clientWidth` | paddingがあると値が交互に変わっていた |
| 非表示・幅0 | 0pxの寸法とcompactを書いていた | 何も書かず「Page not supported」。表示されたら再計算する | 不正な値を書かない |
| 全幅にする要素 | `box-sizing`の指定なし | `box-sizing: border-box` | paddingを持つ要素で横スクロールが出るのを防ぐ |
| OFF後のstyle属性 | html要素に空の`style=""`が残った | 拡張が作ったstyle属性は外す | 元のDOMへ戻す |
| 使われない目印 | `gcuic-assistant-turn`、`gcuic-conversation-container`、`gcuic-bottom-container`を付けていた | 付けない（CSSが参照しない） | 不要な書き込みをなくす |

## 既知の制約

- GeminiのDOMは公開APIではない。class名や構造が変わるとselectorの保守が必要になる。E2Eのfixtureは2026年9月の実DOMの親子関係を手で再現したもので、Geminiの見た目のCSSは標準表示の振る舞いを近似しているだけである。
- 本文の親の外にある応答の見出し欄とボタンの欄（`.response-container-header`、`.response-container-footer`）は、Geminiの708px幅の中央寄せのまま残る。wideの間は本文の左端とそろわない。
- 入力欄の位置は、最後に表示されている本文ブロックの位置から実測する。本文のない新規チャット画面では移行元と同じ中央寄せになり、最初の応答が出た時点で本文の位置へ移る。
- Userの吹き出しは`.user-query-bubble-with-background`を目印にする。見つからない場合は移行元と同じ配置になる。
- DOM変更はElementの追加・削除だけを監視する。ページ側がhtml要素の属性やstyleだけを書き換えた場合は、次のDOM変更またはリサイズで書き戻す。
- 背景タブではrAFが止まるため、再計算はタブが前面に出たときに行う。
- 再計算は会話の列全体を毎回調べる。非常に長い会話のストリーミング中は1フレームあたりの処理が増える。
- compactの間も要素の目印は残す（CSSは効かない）。OFFにすると外す。
- 未知のカードはtext block幅で表示する。

## テスト

- 単体テスト（`tests/sites/gemini/*.test.ts`、`fake-dom.ts`の模擬DOMを使う）: 寸法の計算、text/wide分類、本文の親、会話画面の検出とfail closed、入力欄と枠、計画、差分書き込みと撤去、html要素への書き込み、`GeminiLayout`と共通ライフサイクルの結線（監視の張り外し、素早いON/OFF、DOM変更とリサイズ、SPA遷移、非表示、例外）、CSSがprefixと目印だけを使うこと。
- E2E（`tests/e2e/gemini/*.spec.ts`、fixtureは`tests/e2e/gemini/fixtures/`）: 拡張を読み込んだChromiumで、本文・wide block・入力欄・Userの吹き出しの位置と幅、画面幅によるcompact/wideの切り替えと境界での静止、サイドバー開閉、ページ全体の横スクロールなしとブロック内スクロール、popupからのOFFで元のDOMへ戻ることとON、素早いON/OFF、ストリーミング相当の追加、再描画とclass書き換え、SPA遷移、会話画面でないページへの非適用、popupの状態表示。
- 実DOMのスナップショットのE2E（`tests/e2e/gemini/snapshot.spec.ts`、手元専用）: 環境変数`UIC_SNAPSHOT_DIR`に`uic-snap-gemini-conversation-mixed.html`と`uic-snap-gemini-newchat.html`の置き場所を渡したときだけ動き、なければskipする。`UIC_SNAPSHOT_DIR=<置き場所> npx playwright test tests/e2e/gemini`で実行する。スナップショットを`https://gemini.google.com/app/…`として返し、1456px、1920px、2560px、1100px、900px（サイドバーを開いた状態）とサイドバーを閉じた1100pxで、本文とwide blockの幅、入力欄と本文の左端・幅、Userの右寄せ、横スクロールがないこと、compactでOFFと同じ表示になること、OFFで元のDOMへ戻ることを実測する。新規チャット画面は1920pxと2560pxで、入力欄が列の中央にあり、枠が`input-container`で、履歴の幅が変わらないことを確かめる。1920pxのON/OFFの全ページのスクリーンショットをテストの出力先（`test-results/`）へ保存する。
  - 2026年9月のスナップショットは、Angularが部品のCSSを閉じ込めるための属性（`_nghost-…`、`_ngcontent-…`）を保存していない。そのため部品に閉じたCSS（custom elementの`display`、サイドバーの横並び、`.conversation-container`や`user-query`の708px、入力欄の660pxなど）が効かず、Geminiの全体に効くCSSだけで描画される。テストは、この属性がないときだけ、幅の経路にある部品をblockにし、サイドバーを横に並べ、`input-container`を`position: relative`にする最小限のCSSを補う。属性を保ったスナップショットでは補わない。
  - 補ったときの会話の列の幅は「画面幅 - サイドバー288px（閉じた状態は52px）」になる。吹き出しの標準の幅はGeminiの部品のCSSで決まるため、補ったときは比べない。

## 手動確認（実機）

実行していない項目をPASSにしない。検証対象のcommit SHAとChrome versionを記録する。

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
5. 対象commitを更新した場合は、build後に拡張とGeminiタブを再読み込みする

### チェックリスト

| 項目 | 結果 | 観測結果 |
|---|---|---|
| 通常の長文回答が本文幅（1200〜1400px）で表示される | NOT RUN | |
| 見出し・箇条書きが本文幅で左端がそろう | NOT RUN | |
| 長いコードブロックがキャンバス幅で、ブロック内で横スクロールする | NOT RUN | |
| 列数の多い表がキャンバス幅で、ブロック内で横スクロールする | NOT RUN | |
| 画像・グラフがキャンバス幅に収まる | NOT RUN | |
| ブロック数式がキャンバス幅で表示される | NOT RUN | |
| 段落内の引用チップやアイコンで段落がwideにならない | NOT RUN | |
| 思考過程（Show thinking）を開いたときの表示が崩れない | NOT RUN | |
| Userの吹き出しが標準の幅のままキャンバスの右端に寄る | NOT RUN | |
| 入力欄の左端と幅が本文とそろう | NOT RUN | |
| 新規チャット画面で入力欄が中央に置かれ、見出しが狭まらない | NOT RUN | |
| サイドバー開閉で幅が追従する | NOT RUN | |
| 新規チャットへのSPA遷移 | NOT RUN | |
| 過去チャットへのSPA遷移 | NOT RUN | |
| 回答のストリーミング中に崩れない | NOT RUN | |
| popupからOFF→ON（OFFで標準表示へ完全に戻る） | NOT RUN | |
| popupの状態表示（Active / window too narrow / Standard layout / Page not supported） | NOT RUN | |
| ウィンドウ幅を狭めて960px未満の列で標準表示に戻る | NOT RUN | |
| ダークモード | NOT RUN | |
| ライトモード | NOT RUN | |
| Chrome zoom 80% / 100% / 125% | NOT RUN | |
| スクロールバーが常に表示される環境（Windowsなど）で入力欄と本文がそろう | NOT RUN | |
| ページ全体の横スクロールが出ない | NOT RUN | |
| サイドバーを開いた1456px幅で、会話の列の幅がサイドバーを除いた幅（`chat-window`の幅）で計算される | NOT RUN | |
| 背景タブで開いた会話を前面にしたとき、本文・入力欄・吹き出しに目印が付き直す | NOT RUN | |
| 新規チャットで最初の質問を送った直後（入力欄が下へ移るアニメーションの間と後）に、入力欄が本文の左端とそろう | NOT RUN | |
| 応答の下のボタン欄（評価、コピーなど）の位置が不自然でない（Geminiの708px幅の中央寄せのまま残る） | NOT RUN | |
| 設定、Gem管理、Gem編集（プレビュー欄を含む）、共有リンクの画面へ誤適用しない | NOT RUN | |

### 失敗時に記録すること

- URLの画面種別。会話IDなど個人に結び付く値は伏せる
- サイドバーの状態、zoom、ウィンドウ幅
- 崩れた要素
- DevToolsで確認した安定した属性と親子構造（`data-uic-gemini`の付き方を含む）
- 再現手順
- スクリーンショット。会話内容や個人情報を含めない
