# X

X（旧Twitter、`https://x.com/*`、`https://twitter.com/*`）のデスクトップ表示で、左ナビと右サイドバーをXの標準のまま保ち、中央のタイムライン（主カラム）を空いた横幅いっぱいに広げる。画面が狭いときはXの標準幅（最大600px）へ戻す。移行元は`X_chromeUIchanger`（`main`、`d275681`）で、レイアウトの数値と見た目は移行元と同じにしている。

2026年9月26日に保存した実際のx.comのDOM（ホームとツイート詳細、2180px幅）で骨格とCSSの効き方を確かめ、ずれを直した（「実DOMで確かめた構造」）。

投稿の内容、フォント、配色、操作、通信、Cookie、認証情報には触れない。拡張がDOMへ書き込むのは、html要素の2つの属性と、一部の要素のclassだけである（inline styleは書かない）。

## 責務

| ファイル | 責務 |
|---|---|
| `src/sites/x/x-dom.ts` | selector、付けるclass名、html属性名の単一情報源（`SELECTORS`、`CLASS_NAMES`、`HTML_ATTRIBUTES`） |
| `src/sites/x/layout-targets.ts` | DOM検出。骨格（main、主カラム、サイドバー、左ナビ）の探索、タグ付け計画の作成、DOM変更が重要かの判定。読むだけで書かない |
| `src/sites/x/layout-measurer.ts` | 実測。ビューポート幅、左ナビの幅、サイドバーの表示有無をDOMから読む |
| `src/sites/x/layout-mode.ts` | モード判定の純関数`resolveLayoutMode`と、判定に使う数値 |
| `src/sites/x/class-tagger.ts` | タグ付け。計画どおりにclassを付け外しし、disableで全部外す |
| `src/sites/x/document-layout-state.ts` | html要素の`data-uic-x-enabled`と`data-uic-x-layout`の書き込みと削除 |
| `src/sites/x/refresh-scheduler.ts` | DOM変更の種類の判定（URL変化か、主要な要素の追加・削除か）と、待ち時間後に次のフレームで1回だけ実行する予約 |
| `src/sites/x/x-layout.ts` | `SiteLayout`の実装。上の部品と共通の監視部品（`MutationWatcher`、`ResizeWatcher`、`AnimationFrameThrottle`）を結線し、enable/disable/getStatusを担う |
| `src/sites/x/content.css` | 列幅の配分。全規則を`html[data-uic-x-enabled="true"]`の下に置く |
| `src/sites/x/index.ts` | 入口。`UiChanger.startSiteContentScript("x", new UiChanger.X.XLayout())`だけを書く |

ON/OFFの保存、popupとの通信、起動、設定読み込み失敗時の扱い（標準表示のまま）は共通基盤が担う。`XLayout`はブラウザの入口（`document`、`window`、`location`、requestAnimationFrame、setTimeout、Observerの作り方）を`XLayoutEnvironment`として受け取り、単体テストでは偽物を渡す。

## 処理の流れ

1. `enable()`: 主カラム（`div[data-testid="primaryColumn"]`）を探す。見つかれば、同じ同期処理の中で`data-uic-x-enabled="true"`を付け、classを付け、左ナビの幅を実測し、`data-uic-x-layout`を付ける（中間の描画を出さない）。見つからなければ何も書かない。その後、DOM変更とリサイズの監視を始める。
2. DOM変更: `document.body`の子要素の追加・削除を監視する。URLが変わったら50ms、主カラム・サイドバー・`cellInnerDiv`・mainの追加・削除（要素自身または子孫）なら200ms、最後の変更から待ってから次のフレームで探し直す（無限スクロール中はスクロールが落ち着くまでまとめる）。主カラムがなくなった画面では属性とclassを全部外し、戻ってきたら再び付ける。
3. リサイズ: html要素と左ナビのサイズ変化を監視し、次のフレームで実測とモード判定をやり直す。モードが変わったときだけ`data-uic-x-layout`を書き換える。
4. `disable()`: 監視、待ち中のtimer、フレームの予約をすべて止めてから、付けたclassと属性を外す。classを付ける前にclass属性がなかった要素は、class属性ごと消して元のDOMへ戻す。

`getStatus()`は、wideで`"applied"`、compactで`"compact"`、主カラムがない画面で`"unavailable"`を返す。popupはそれぞれ「This tab: Active」「This tab: Standard layout (window too narrow)」「This tab: Page not supported」と表示する。

## 実DOMで確かめた構造（2026年9月26日）

2026年9月26日に実際のx.com（日本語表示、ダークテーマ、ログイン済み）のホーム（`/home`、ツイート14件、動画の写真枠2件）とツイート詳細（`/<user>/status/<id>`）を2180x1241pxで保存し、拡張を読み込んだChromiumで実測した。保存したDOMは個人のタイムラインを含むためリポジトリへ入れない（手元専用のE2Eは「テスト」を参照）。

```text
body > div#react-root > div > div
  > div（横並びの行。拡張がuic-x-app-rowを付ける）
    > header[role="banner"]（Xはflex-grow: 1で伸ばし、2180pxで幅732.5px）
      > div（ナビ列。width: 275px、margin-left: 60px） > div（position: fixed） > …
    > main[role="main"]（align-items: flex-start）
      > div（包み1。width: 1050px）
        > div（包み2。flex-grow: 1）
          > div（包み3。横並び、justify-content: space-between、width: 100%。拡張がuic-x-main-rowを付ける）
            > div[data-testid="primaryColumn"]（max-width: 600px、左右の枠線1px）
              > div[tabindex="0"][aria-label="Timeline: …"]（固定ヘッダー、投稿欄、タイムラインを縦に積む。aria-labelは実機で確認）
                > div（固定ヘッダー。position: sticky）
                > …（投稿欄）
                > div（ホームだけ。max-width: 600px、margin: auto、width: 100%）
                  > section[role="region"] > div > div（仮想リスト） > div[data-testid="cellInnerDiv"] > … > article[data-testid="tweet"]
            > div[data-testid="sidebarColumn"]（width: 350px、margin-right: 70px）
```

- 包み1の1050pxは、主カラム600px + 間30px + サイドバー350px + サイドバーの右margin 70pxである。
- ツイート詳細は同じ骨格で、`section[role="region"]`が`div[tabindex="0"]`の直下にある（最大幅600pxの枠がない）。
- 保存したDOMでは`aria-label`がすべて消えている。2026年9月の実機（ホーム、innerWidth 2100px）では、主カラム直下の`div[tabindex="0"]`に`aria-label="Timeline: Your Home Timeline"`があり、`section[role="region"]`より外側で`div[aria-label*="Timeline"]`の候補に一致した。手元専用のE2Eは、配信するHTMLにだけこのaria-labelを差し込んで再現する。
- ツイート内の写真枠（`data-testid="tweetPhoto"`）は2件とも動画のサムネイルだった。本文列の1件は、Xがinline styleの`max-width`（例: 234.812px）で幅を決める。カードのカルーセル内の1件は、カードの`padding-bottom: 66%`と枠の`aspect-ratio`で本文列の幅に合わせて伸びる。アバターは40px（引用内は24px）。

統合時の実装とのずれと修正:

| ずれ | 症状（2180px） | 修正 |
|---|---|---|
| ホームのタイムラインの区画の親に、Xの`max-width: 600px`と`margin: auto`がある | 主カラムは1335pxに伸びるが、ツイートは600pxのまま中央に残った（本文が広がらない） | `uic-x-timeline-wrapper`を区画から主カラムまでの祖先にも付け、最大幅を外す |
| 包み要素が3段ある（fixtureは2段） | 全段に`padding-right: 20px`が付き、右余白が60pxになった | 横並び・gap・右余白は主カラムの直接の親（`uic-x-main-row`）だけに付け、他の段は幅100%だけにする |
| サイドバーにXの`margin-right: 70px`がある（fixtureは10px） | 右余白の合計が130pxになり、主カラムが判定の前提より110px狭かった（wideへ切り替わる幅で主カラムが500px） | wideではサイドバーの左右marginを0にする |
| 主カラム直下のdivに`aria-label="Timeline: …"`がある（実機で判明） | 区画の候補を1つのselectorで探していたため、文書順で先に現れるこのdivが選ばれ、sectionとその親の最大幅600pxの枠にclassが付かなかった。実機のホーム（2100px）で主カラムは1365pxに伸びたが、ツイートは600pxのまま中央に残った | 候補を優先順（`section[role="region"]`が最優先）に1つずつ探す。さらに、最初のセル（`cellInnerDiv`）の祖先も主カラムまでたどって`uic-x-timeline-wrapper`を付け、どの候補を選んでも枠の最大幅が外れるようにする |
| 左ナビのナビ列に`margin-left: 60px`がある（fixtureは0） | 左ナビの幅は335pxになる。拡張はheaderの幅を実測するため、判定は正しく動いていた | 期待値と境界の表を335pxに合わせた |

修正後は、wideで主カラムの幅が判定の利用可能幅と一致する（2180pxで1445px、1456pxで721px）。

## レイアウト判定モデル

```text
headerPx  = 左ナビの実測幅 > 0 ? 左ナビの実測幅 + 20 : 0
sidebarPx = サイドバーが表示されている ? 350 + 30 : 0
available = ビューポート幅 - headerPx - sidebarPx
直前がwide    → available < 590 ならcompact、そうでなければwide
直前がcompact → available < 610 ならcompact、そうでなければwide（初回はcompact扱い）
```

- ビューポート幅は`window.innerWidth`（0なら`documentElement.clientWidth`）。NaN、負数、Infinityは0として扱い、compactになる。
- 左ナビの幅はCSSでheaderの伸長を止めた後に読む。
- サイドバーは、要素があり、幅が0より大きく、`display`が`none`でないときに表示ありとする。1000px以下ではCSSが隠すため、表示なしとして判定される。
- 590pxと610pxの差20pxがヒステリシスの幅で、境界付近でモードが振動するのを防ぐ。

Xの実際のナビ幅での境界（画面幅）:

| 左ナビ | サイドバー | compact→wide | wide→compact |
|---|---|---|---|
| 335px（ナビ列275px + 左margin 60px。Xは1265px以上で表示） | あり | 1345px以上 | 1325px未満 |
| 88px（アイコンのみ） | あり | 1098px以上 | 1078px未満 |
| 88px | なし（1000px以下） | 718px以上 | 698px未満 |

## CSSによる幅配分

移行元の`content.css`と同じ値である（属性名とclass名だけを`uic-x-`へ変えた）。

| 対象 | wide | compact |
|---|---|---|
| 横に並ぶ行（`.uic-x-app-row`） | `display: flex`、横並び、幅100% | 同左 |
| 左ナビ（`header[role="banner"]`） | `flex: 0 0 auto`、`width: auto`。幅はXのナビ列（275px/88px）に任せ、列の幅の遷移を止める | 同左 |
| main | `flex: 1 1 0%`、`min-width: 0` | 同左 |
| 主カラムからmainまでの包み要素（`.uic-x-main-wrapper`のclassが付いた要素だけ） | 幅100% | Xのまま |
| 主カラムの直接の親（`.uic-x-main-row`） | 横並び、`gap: 30px`、`padding-right: 20px` | Xのまま |
| 主カラム | `flex: 1 1 0%`、`max-width: none`（伸びる） | `max-width: 600px` |
| 右サイドバー | 350px固定、左右のmarginを0 | Xのまま |
| 画面幅1000px以下 | サイドバーを`display: none`、主カラムを幅100% | サイドバーを隠す |
| タイムラインの区画、最初のセルの祖先、それらから主カラムまでの祖先（`.uic-x-timeline-wrapper`） | 幅100%、`max-width: 100%` | 同左 |
| ツイートのルート、本文、アクションバー、投稿欄 | 幅100%、本文の折り返し、アクションバーの均等配置 | 同左 |
| 長文記事（`.uic-x-article`など） | `max-width: 950px` | 同左 |

html、body、行、mainには`overflow-x: clip`を付け、横スクロールを防ぐ（`hidden`はbodyをスクロールコンテナにしてXの仮想スクロールを壊すため使わない）。

ツイート内部の写真、動画、カード、引用、アバター、スレッドの連結線の寸法は上書きしない。Xは写真の表示寸法をinline styleで決め、縮む包みで囲むため、包みを全幅にするとサムネイルの幅が0になった（移行元`824e4f9`）。アバターを40pxに固定すると引用ツイートの24pxアバターが潰れた（移行元`d275681`）。左ナビへ固定px幅を与えるとXのナビ列と食い違い、主カラムへ重なった（移行元`ef80122`）。`tests/sites/x/content-css.test.ts`とE2Eがこれらの再発を検出する。

## selector方針

- XはReact Native for Webで描画され、`css-175oi2r`や`r-18u37iz`のようなclass名はdeployごとに変わる。これらは使わない。深い子セレクタや`nth-child`、表示文言にも依存しない。
- 使うのは`data-testid`（`primaryColumn`、`sidebarColumn`、`cellInnerDiv`、`tweet`、`tweetText`、記事の候補）と、ARIA属性（`main[role="main"]`、`header[role="banner"]`、`section[role="region"]`、`aria-label*="Timeline"`）だけである。候補が複数ある対象はカンマ区切りで並べる。ただしタイムラインの区画は、外側の要素が文書順で先に選ばれないよう、優先順の配列（`SELECTORS.TIMELINE_CONTAINERS`）で1つずつ探す。
- 主カラムがない画面（ログイン、読み込み中、DMなど）では属性もclassも付けない。CSSは属性の下にしか効かないため、その画面は完全にXの標準表示になる。
- ツイート内部で付けるclassは、ツイートのルート（`uic-x-tweet`）と最初の本文（`uic-x-tweet-text`）だけである。
- 主カラムの中で付けるclassは、主カラム自身と、タイムラインの区画・最初のセルから主カラムまでの祖先（`uic-x-timeline-wrapper`）だけである。主カラム直下のdivを一律に広げる構造selectorは使わない。
- selectorを変えるときは`x-dom.ts`だけを直し、`tests/sites/x/layout-targets.test.ts`に偽物のDOMでの例を足す。CSSのclass名と属性名が`x-dom.ts`と一致することは単体テストが確かめる。

## 移行元から変えた挙動

| 項目 | 移行元 | 統合版 | 理由 |
|---|---|---|---|
| 設定の読み込み失敗 | ONとして扱う | 標準表示のまま | 共通基盤の方針 |
| 主カラムがない画面 | html属性を付け、mainが見つかるとmainや左ナビへCSSを当てた（ログイン画面のmain直下を横並びにし得た） | 属性もclassも付けない | ログイン画面やDMを壊さないため。代わりに、DMなどへ遷移すると左ナビの位置がXの標準（中央寄せ）へ戻る |
| モード判定のサイドバー幅 | 実測幅（未計測なら350px） | 常に350px | wideではCSSが350pxに固定するため、Xの自然な幅（compact時）を使うと入力がモードで変わり、Xが290pxのサイドバーを出す幅でwideとcompactが振動する |
| 属性とclassの名前 | `data-xcuic-*`、`xcuic-*` | `data-uic-x-*`、`uic-x-*` | 統合拡張の命名にそろえる。値と見た目は同じ |
| 再タグ付けの契機 | 追加・削除された要素自身だけを判定 | 子孫に主カラムなどを含む部分木も判定 | 初回描画やSPA遷移でアプリがまとめて描画されたとき、セルの追加がない画面（設定など）で適用されなかった |
| 左ナビの幅の変化 | 監視しない | 左ナビのサイズ変化でも再計測する | Xがリサイズの後でナビを88px⇄275pxへ描き直すと、モードが古い幅のまま残った |
| 包み要素の規則の対象 | `main[role="main"] > div`と付与済みのclass | 付与済みのclassだけ | 主カラムやサイドバーがmain直下にある構造では、構造selectorがそれら自身に一致し、横並び・gap・paddingを当てた。実際のXの構造（main直下に包み要素がある）では対象は同じ |
| 包み要素の余白 | 全段へ横並び・gap・`padding-right: 20px` | 主カラムの直接の親だけ | 実際のXは3段あり、右余白が60pxになって判定の前提とずれた |
| サイドバーのmargin | Xのまま | wideで左右を0 | Xのmargin-right 70pxが残ると主カラムが判定の前提より狭くなる |
| タイムラインの最大幅 | 区画だけを幅100% | 区画から主カラムまでの祖先も幅100%、`max-width: 100%` | Xは区画の親に`max-width: 600px`を付け、ツイートが600pxのまま残った |
| リサイズ後の処理 | 再計測だけ | タグ付けもやり直す | Xが画面幅の区切りでclass属性を書き直すと付けたclassが消え、包み要素の規則が外れたままになり得るため（上の変更で構造selectorの予備がなくなった） |

不具合の修正（挙動の意図は変えないもの）:

- 無効化の後にrequestAnimationFrameで再タグ付けが1回走り得た（timerの後の予約を保持していなかった）。
- 無効化でmainの外にある行（`uic-x-app-row`）のclassが残った。
- `/status/`から他の画面へSPA遷移しても主カラムの`status-detail`が残った。
- 主カラムがmain直下にある構造では、主カラム自身を包み要素として横並びのflexにした。
- 付ける前にclass属性がなかった要素に、空のclass属性が残った。

CSSのうち、classの計画より広く一致するselectorとして次が残っている。どれも要素の箱の寸法を変えない指定（幅100%、折り返し、box-sizing）で、E2Eでもツイート内部とモーダルの寸法がOFF時と一致することを確かめている。

- `div[data-testid="tweetText"]`は、計画では除く引用ツイートの本文にも一致する。
- `div[data-testid="primaryColumn"] section`は、計画で選ぶタイムライン以外のsectionにも一致する。
- `article[data-testid="tweet"]`と記事のselectorは、main外（モーダル内）の要素にも一致する。

## 既知の制約

- XのDOM（`data-testid`など）は公開仕様ではない。X側の変更で探索できなくなると、その画面は標準表示になる。
- 350pxと30pxはCSSと`layout-mode.ts`の両方にある（CSSをJavaScriptから書き換えない設計のため）。一致は単体テストで確かめる。
- ツイート詳細の判定はパスに`/status/`を含むかだけで行う。
- タグ付けはDOM変更が落ち着いてから200ms後に行う。CSSの多くの規則はclassとselectorの両方で書いているため、待ちの間も見た目は変わらない。
- 主カラムがない画面との間を遷移すると、左ナビの位置が左寄せとXの標準の間で変わる。
- E2Eのfixtureは、骨格（包み3段、ナビ列の左margin 60px、サイドバーのmargin-right 70px、ホームのタイムラインの枠、主カラム直下のdivのaria-label）を2026年9月の実DOMと実機に合わせ、それ以外は移行元の観測に基づく再現である。次の点は実機で確かめていない: Xが1095px未満でサイドバーを290pxにすること、ナビの切り替えが1265pxであること、アイコンのみ（88px）のナビ列の左margin、2180px以外の幅での包み1の幅とサイドバーのmargin、プロフィールと検索のタイムラインの枠（あっても最初のセルの祖先として外れる想定）、ホーム以外の画面の主カラム直下のaria-labelの文言、DMに主カラムがないこと、ログイン画面の構造、モーダルの構造。
- 保存したDOMはscriptを含まないため、手元専用のE2Eでは画面幅を変えてもXの描き直しが起きない（ナビは275pxのまま）。1280px以下での結果は拡張のCSSと判定の確認であり、実機のXの見た目ではない。

## テスト

| 種類 | ファイル | 内容 |
|---|---|---|
| 単体 | `tests/sites/x/layout-mode.test.ts` | 判定の境界、ヒステリシス、不正値 |
| 単体 | `tests/sites/x/layout-targets.test.ts` | 骨格の探索、タグ付け計画、包み要素、DOM変更の判定 |
| 単体 | `tests/sites/x/class-tagger.test.ts` | 付け外し、DOMから外れた要素と行の撤去、class属性の復元 |
| 単体 | `tests/sites/x/x-layout.test.ts` | enable/disableの結線、撤去後のDOMの一致、timerとフレームの取り消し、ON/OFFの連打、SPA遷移、無限スクロール、リサイズ、振動、幅0 |
| 単体 | `tests/sites/x/content-css.test.ts` | 全規則が属性の下にあること、名前の一致、数値、直近の不具合の再発防止 |
| E2E | `tests/e2e/x/x-layout.spec.ts` | 列の幅と位置、画面幅の往復、振動しないこと、ツイート内部の寸法、記事幅、main直下の構造で主カラムとサイドバーへ包み要素の規則が当たらないこと、x.comとtwitter.com |
| E2E | `tests/e2e/x/x-lifecycle.spec.ts` | popupでのOFF→元のDOMとの一致→ON、状態表示、連打、SPA遷移、無限スクロール、初回描画の遅れ、ログイン・DM・モーダル |
| E2E（手元専用） | `tests/e2e/x/x-snapshot.spec.ts` | 保存した実DOMを`https://x.com/home`などとして返し、2180px〜900pxの7つの幅で列の位置と幅、wide/compact、写真とアバターの寸法、横スクロール、OFFでのDOMの復元を実測する。環境変数`UIC_SNAPSHOT_DIR`（`uic-snap-x-home.html`と`uic-snap-x-status.html`を置いたフォルダ）がないときはskipする |

fixture（`tests/e2e/x/fixtures/x-app.html`）は架空の内容で、実在のアカウントや投稿を含まない。

手元専用のE2Eは、`npm run build`の後に`UIC_SNAPSHOT_DIR=<保存したDOMのフォルダ> npx playwright test tests/e2e/x/x-snapshot.spec.ts`で動かす。保存したDOMは、文字を`x`へ置き換え、画像を空にし、hrefを消し、style内の`url()`を`none`にし、ページが読み込んだCSSを`<style>`へ入れ、scriptを除いたものを使う。

## 手動実機確認

実行していない項目を合格にしない。記録には、commit、Chromeのバージョン、OS、画面解像度、ズーム倍率を書く。

準備: `npm run build`の後、`chrome://extensions/`で`dist/`を読み込み、Xのタブを再読み込みする。

| # | 確認内容 | 期待 |
|---|---|---|
| 1 | ホーム（1920px） | 主カラムとツイートが左ナビとサイドバーの間いっぱいに広がる。左ナビは左端でXの幅（ナビ列275px + 左余白60px）のまま、サイドバーは350px、間は30px、右端の余白は20px |
| 2 | 画面幅を1920px→1280px→1200px→1050px→900px→1920pxと往復 | 1265px前後でナビが88px⇄275pxに切り替わる間も主カラムと重ならない。1050pxでは標準幅（600px）、900pxではサイドバーが消え主カラムが全幅 |
| 3 | 1000〜1100pxで少しずつ幅を変え、止めて数秒待つ | 表示がちらつかない（wideとcompactが交互にならない）。このときXのサイドバーの標準の幅（OFF時）も記録する |
| 4 | 写真1枚・複数枚、動画、GIF、リンクカード、引用ツイート、スレッド | 写真はXが決めた大きさのまま（幅0にならない）。動画とカードは本文列に合わせて広がる。引用ツイートのアバターが表示される。スレッドの連結線が細い線のまま |
| 5 | ツイート詳細（`/status/`）、長文記事 | 詳細は主カラムが広がる。記事は最大950px |
| 6 | SPA遷移: ホーム→詳細→プロフィール→検索→設定→ホーム | 再読み込みなしで各画面に追従する。詳細から戻った後のホームも同じ広さ |
| 7 | DM（`/messages`、`/i/chat`）、Grok、ログアウト状態のトップとログイン画面 | 表示が崩れない。主カラムがない画面はXの標準表示（左ナビが中央寄せに戻るのは仕様） |
| 8 | 投稿作成（`/compose/post`）、画像ビューア（`/photo/1`） | モーダルの大きさと操作がOFF時と同じ |
| 9 | タイムラインを長くスクロールしてから上へ戻る | 空白にならず再描画される。新着ポストのボタンを押すと最上部へ戻る |
| 10 | ズーム50%、67%、80%、100%、125%、150% | 左右の列が重ならず、横スクロールが出ない |
| 11 | popupでXをOFF→ON | OFFで即座にXの標準表示へ戻り、ONで再び広がる。popupの表示が「This tab: Standard layout」→「This tab: Active」 |
| 12 | 画面が狭い状態（1050px）でpopupを開く | 「This tab: Standard layout (window too narrow)」 |
| 13 | 設定画面を直接開く（`/settings/account`を再読み込み） | 適用される（初回描画の後にも追従する）。設定の詳細欄が主カラムに重ならない |
| 14 | twitter.comのURLを開く | x.comへ転送される場合は転送先で1〜13と同じ |

失敗したときは、画面の種類（アカウント名や非公開情報は伏せる）、ウィンドウ幅、ズーム倍率、崩れた要素と症状、DevToolsで見た`data-testid`・`role`・付いているclass、再現手順、スクリーンショット（個人情報を含めない）を記録する。
