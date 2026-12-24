# Architecture

## 方針

- 1つのManifest V3拡張で、サイトごとに別のcontent script（`content-<id>.js`）とCSS（`content-<id>.css`）を注入する。manifestの`content_scripts`はサイトごとに1エントリで、`run_at`は`document_idle`。
- 権限は`storage`だけにする。popupは`chrome.tabs.query`と`chrome.tabs.sendMessage`で現在タブへ問い合わせる。どちらも`tabs`権限なしで使え、URLを読まずに対象サイトかを判定できる。
- TypeScriptは`module: none` + `outFile` + namespace方式で、`tsc`だけで1ファイルにまとめる。bundlerは使わない。共通部品は`UiChanger`、サイトは`UiChanger.ChatGpt` / `UiChanger.Gemini` / `UiChanger.X`に置く。
- サイト非依存の部品は`src/core/`に置き、サイト固有の判定はサイト側から渡す。

## 責務

| ファイル | 責務 |
|---|---|
| `src/core/sites.ts` | サイト定義の単一情報源（`SiteId`、表示名、ホスト表示、ロゴ、matches）。popupの行とmanifestの照合に使う |
| `src/core/settings-store.ts` | サイト別ON/OFFの保存と購読（`SiteSettingsStore`、`chrome.storage.local`実装、テスト用メモリ実装）。キーは`layoutEnabled.<id>`、既定値はON |
| `src/core/site-layout.ts` | サイトのレイアウト実装が満たす`SiteLayout`と`LayoutStatus` |
| `src/core/site-lifecycle.ts` | 設定を読み、ONならenable、OFFならdisableし、設定変更に追従する。多重呼び出し、読み込み中の変更、失敗を吸収する |
| `src/core/messages.ts` | popupとcontent scriptの間のメッセージ型、作成、検証 |
| `src/core/status-responder.ts` | content script側で状態問い合わせへ応答するlistenerの登録 |
| `src/core/dom-watchers.ts` | 3サイト共通の監視部品（rAFでの間引き、MutationObserverとResizeObserverの張り外し） |
| `src/core/extension-context.ts` | 拡張の再読み込み・更新で取り残されたcontent scriptを検出する`ExtensionContextWatcher` |
| `src/core/content-bootstrap.ts` | content scriptの合成ルート。storage、ライフサイクル、応答listener、拡張との接続確認を結線する |
| `src/sites/<id>/` | サイト固有のレイアウト実装、入口`index.ts`、`content.css` |
| `src/popup/popup-status.ts` | 現在タブの応答から表示内容を決める純関数 |
| `src/popup/popup-view.ts` | popupのDOMの取得と描画 |
| `src/popup/popup.ts` | popupの制御（設定の読み書き、現在タブへの問い合わせ、イベント結線） |
| `static/manifest.json` | manifest。内容と`SITE_DEFINITIONS`の一致は単体テストで確かめる |
| `scripts/` | build、型検査、単体テスト。サイトはルートの`tsconfig.content.<id>.json`から自動で見つける |

## データの流れ

```text
popupのスイッチ操作
  → SiteSettingsStore.saveEnabled(siteId, enabled)
  → chrome.storage.local["layoutEnabled.<id>"]
  → chrome.storage.onChanged（対象サイトの全タブのcontent scriptへ届く）
  → SiteLifecycle が SiteLayout.enable() / disable() を呼ぶ（再読込なし）

popupを開く、またはスイッチを操作した後
  → chrome.tabs.query({ active: true, currentWindow: true })
  → chrome.tabs.sendMessage(tabId, { type: "uiChanger/getStatus" })
  → content script が { siteId, enabled, status } を同期で返す
  → describeTabStatus() が表示内容を決め、フッターと現在サイトの行を更新する
  応答がない（content scriptがない）タブは「対象外」と表示する
```

content scriptの起動順は次のとおり。

1. `index.ts`が`startSiteContentScript(siteId, layout)`を呼ぶ
2. 状態問い合わせのlistenerを先に登録する
3. 拡張との接続確認（`ExtensionContextWatcher`）を始める
4. `SiteLifecycle.start()`が設定の購読を始め、保存値を読む
5. ONなら`layout.enable()`を呼ぶ。以後は変更通知ごとに状態が変わるときだけ`enable`または`disable`を呼ぶ

## 失敗時の動作

- 設定の読み込みに失敗した場合は、標準表示のまま（enableしない）にしてconsoleへ記録する。その後に届く変更通知には追従する。
- `enable()`が例外を投げた場合は記録し、付与途中の変更を残さないよう`disable()`を呼ぶ。次にONへ変わったときに再び`enable()`を試す。
- 読み込み中に変更通知が届いた場合は、変更通知の値を正とし、古い読み込み結果を使わない。
- popupは不正な応答を「対象外」と同じに扱う。

## 拡張の再読み込み・更新

拡張を再読み込み・更新すると、開いたままのタブの古いcontent scriptは拡張との接続を失う。設定の変更通知もpopupの問い合わせも届かなくなり、Chromeは新しいcontent scriptを既存のタブへ入れない。popupはそのタブを「This tab is not a supported site」と表示する。

- 古いcontent scriptは`ExtensionContextWatcher`で接続切れを検出し、`SiteLifecycle.stop()`で購読を外して`layout.disable()`を呼ぶ。ページは再読み込みなしで標準表示へ戻り、popupの「対象外」表示と一致する。以後は何もしない。
- 接続切れは`chrome.runtime.id`が`undefined`になることで判定する。拡張の再読み込みはページへイベントを送らないため、ページのイベント（`visibilitychange`、`focus`、`pageshow`）のたびと、2秒ごと（`EXTENSION_CONTEXT_CHECK_INTERVAL_MS`）に確かめる。確認はプロパティを1回読むだけで、background service workerや権限は使わない。
- 接続が切れた後は購読解除のchrome API呼び出しが失敗しうるため、`stop()`は失敗を記録して標準表示へ戻す処理を続ける。
- 再び横長レイアウトにするには、対象タブを再読み込みして新しいcontent scriptを入れる。

## サイト実装の契約

### サイトを足すときに変える場所

次を新しく作る。

| ファイル | 内容 |
|---|---|
| `src/sites/<id>/*.ts` | `UiChanger.<Site>`名前空間に`SiteLayout`の実装と、その部品 |
| `src/sites/<id>/index.ts` | `UiChanger.startSiteContentScript("<id>", new UiChanger.<Site>.<Layout>());`だけを書く |
| `src/sites/<id>/content.css` | サイトのCSS。`dist/content-<id>.css`へ複製される |
| `tsconfig.content.<id>.json` | `dist/content-<id>.js`を出すtsconfig |
| `static/icons/sites/<ロゴ>.svg` | popupの行に出すロゴ |
| `tests/sites/<id>/*.test.ts` | 単体テスト（`node:test`） |
| `tests/e2e/<id>/*.spec.ts` | E2Eテスト（Playwright）。fixture HTMLは`tests/e2e/<id>/fixtures/`に置く |
| `docs/sites/<id>.md` | サイト固有の設計、selector方針、手動確認手順 |

次の既存ファイルへ追記する。

| ファイル | 変えること |
|---|---|
| `src/core/sites.ts` | `SiteId`と`SITE_DEFINITIONS`へサイトを足す。popupの行はここから作られる |
| `static/manifest.json` | `content_scripts`へ、`SITE_DEFINITIONS`と同じ順序と`matches`で1エントリ足す。`description`のサイト名も直す |
| `tsconfig.test.json` | サイトの実装（`index.ts`を除く）と単体テストを`files`へ足す |
| `static/icons/sites/SOURCES.md` | ロゴの取得元とライセンスを書く |
| `tests/core/`、`tests/e2e/core/`、`tests/e2e/popup/` | サイトの一覧を期待値に持つテスト（`sites.test.ts`、`settings-store.test.ts`、`extension-smoke.spec.ts`、`extension-reload.spec.ts`、`popup-appearance.spec.ts`）へ足す |
| `README.md`、この文書の「サイト別の文書」、`package.json`の`description` | 対象サイトの説明を足す |

`scripts/`は`tsconfig.content.<id>.json`からサイトを見つけるため、変えなくてよい。manifest、`SITE_DEFINITIONS`、`tsconfig.content.<id>.json`、`src/sites/`のサイトが一致することは`tests/core/project-structure.test.ts`が確かめる。

### tsconfig

`files`は依存される順に並べる。`module: none` + `outFile`では並び順がそのまま出力順になるため、共通部品を先に、`index.ts`を最後に置く。共通部品の一覧は既存の`tsconfig.content.<id>.json`と同じにする。`tsconfig.test.json`には`index.ts`を入れない（読み込んだ時点でchrome APIを呼ぶため）。

### CSS

`content-<id>.css`はmanifestによって対象ページへ常に注入される。OFFのときに何も効かないよう、すべての規則をレイアウト実装が`html`要素へ付ける属性（例: `html[data-uic-chatgpt-enabled="true"]`）の下に置き、`disable()`でその属性を外す。

### 共通の監視部品

`dom-watchers.ts`の部品は、サイト固有の判定を引数で受け取る。

- `AnimationFrameThrottle`: 同じフレーム内の複数の要求を1回の実行にまとめる
- `MutationWatcher`: `document.body`（なければ`documentElement`）の子要素の追加・削除を監視し、判定関数が真のときだけ通知する
- `hasAddedOrRemovedElement`: ChatGPTとGeminiが使う判定（Elementの追加・削除があるか）
- `ResizeWatcher`: 1つの要素のサイズ変化を監視し、対象が差し替わったら付け替える

## popupの契約

- `popup.html`の`#site-list`、`#site-row-template`、`#tab-status`と、template内の`img[data-field="logo"]`、`data-field="name"`、`data-field="host"`、`input[data-field="toggle"]`を`popup-view.ts`が使う。
- `img[data-field="logo"]`の`src`には`SiteDefinition.logoPath`（`dist/`からの相対パス。元ファイルは`static/icons/sites/`）が入る。ロゴとサイトの対応は`SITE_DEFINITIONS`だけが持ち、HTMLへサイトごとに書かない。
- 行の最上位要素には`data-site-id`が付き、現在タブのサイトの行には`data-current="true"`が付く。
- `#tab-status`には文言と`data-state`（`checking` / `active` / `standard` / `compact` / `unavailable` / `unsupported`）が入る。

## テスト

- 単体テスト: `tests/core/`（共通基盤）と`tests/sites/<id>/`（サイト）。全サイト分を`tsconfig.test.json`で`.test-dist/unit.test.js`へまとめ、`node --test`で実行する。1つのプロセスで動くため、テストで変えたglobalは元へ戻す。`tsconfig.test.json`の`files`に載せたテストだけが実行される。
- E2E: `tests/e2e/`。`tests/e2e/helpers/`の共有helperを使う。
  - `extension-test.ts`: `dist/`を読み込んだChromiumを`launchPersistentContext`で起動する`test`。拡張IDは`dist/`の絶対パスから計算する（Chromeが展開済み拡張のIDを決める方法と同じ）。service workerを持たないため、Playwrightからは他の方法でIDを得られない。
  - `site-fixtures.ts`: `page.route`相当の`context.route`で実サイトのURLへローカルのHTMLを返し、それ以外のhttp(s)には404を返す。実サイトへは通信しない。
  - `popup-page.ts`: popupを開き、行、スイッチ、フッター、保存値を操作する。開いたサイトのタブでcontent scriptが応答するまで待つ（`waitForSiteContentScript`）。`currentTab`を渡すと、そのタブを前面にしてからpopupを読み込み、本番と同じ`tabs.query`でそのタブを「現在タブ」にする。

## サイト別の文書

- [ChatGPT](sites/chatgpt.md)
- [Gemini](sites/gemini.md)
- [X](sites/x.md)
