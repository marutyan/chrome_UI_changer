// XLayout（ライフサイクルと監視の結線）の単体テスト。偽物のDOM、timer、Observerで、
// 撤去の完全さ、ON/OFFの連打、SPA遷移、無限スクロール、リサイズ、境界での振動を確かめる。
namespace XLayoutTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, buildXHome, buildTweet, createHarness, serialize, findExtensionMarks, mutation, textMutation } = XTestDom;

  const htmlAttribute = (harness: XTestDom.Harness, name: string) => harness.page.html.getAttribute(name);
  const layoutAttribute = (harness: XTestDom.Harness) => htmlAttribute(harness, "data-uic-x-layout");

  // 監視と予約が1つも残っていないことを確かめる。
  function assertNothingRunning(harness: XTestDom.Harness): void {
    assert.equal(harness.mutations.activeCount, 0, "MutationObserver");
    assert.deepEqual(harness.resizes.activeTargets(), [], "ResizeObserver");
    assert.equal(harness.pendingWork(), 0, "timer / animation frame");
  }

  test("enable: ホーム画面へ同期的に有効化属性、wide、classを付け、監視を1つずつ始める", () => {
    const harness = createHarness();
    harness.layout.enable();

    assert.equal(htmlAttribute(harness, "data-uic-x-enabled"), "true");
    assert.equal(layoutAttribute(harness), "wide");
    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(harness.page.primaryColumn.classList.contains("uic-x-primary-column"), true);
    assert.equal(harness.page.appRow.classList.contains("uic-x-app-row"), true);
    assert.equal(harness.page.timelineList.querySelectorAll(".uic-x-tweet").length, 2);
    assert.equal(harness.mutations.activeCount, 1);
    assert.deepEqual(harness.resizes.activeTargets(), [harness.page.header, harness.page.html]);
    harness.layout.disable();
  });

  test("disable: DOM全体を走査しても付けたclassと属性が残らず、元のDOMと一致し、監視と予約も残らない", () => {
    const harness = createHarness();
    const before = serialize(harness.page.html);
    harness.location.pathname = "/someone/status/1";
    harness.layout.enable();
    assert.notEqual(serialize(harness.page.html), before);

    harness.layout.disable();
    assert.deepEqual(findExtensionMarks(harness.page.html), []);
    assert.equal(serialize(harness.page.html), before);
    assertNothingRunning(harness);
  });

  test("disable: 待ち中のtimerとフレーム予約を取り消し、無効化後に再タグ付けが走らない", () => {
    // 移行元RefreshObserverはtimer後のrequestAnimationFrameを保持せず、stop後にもrefreshが1回走り得た。
    const harness = createHarness();
    const before = serialize(harness.page.html);
    harness.layout.enable();

    harness.mutations.emit(mutation([buildTweet("late").cell]));
    assert.equal(harness.timers.pendingCount, 1);
    harness.timers.runAll();
    assert.equal(harness.frames.pendingCount, 1, "timerの後にフレームが予約される");

    harness.layout.disable();
    assertNothingRunning(harness);
    harness.settle();
    assert.equal(serialize(harness.page.html), before);
  });

  test("ON/OFFの連打（共通ライフサイクル経由）でObserverの二重登録、予約の取り残し、例外が起きない", async () => {
    const harness = createHarness();
    const before = serialize(harness.page.html);
    const store = new UiChanger.InMemorySiteSettingsStore();
    const errors: unknown[] = [];
    const lifecycle = new UiChanger.SiteLifecycle("x", harness.layout, store, (_message, error) => errors.push(error));
    await lifecycle.start();

    for (let round = 0; round < 25; round++) {
      await store.saveEnabled("x", false);
      assertNothingRunning(harness);
      assert.equal(serialize(harness.page.html), before);
      await store.saveEnabled("x", true);
      // 変更とリサイズを挟み、予約が溜まった状態でも切り替えられること。
      harness.mutations.emit(mutation([buildTweet(`r${round}`).cell]));
      harness.resizes.resize(harness.page.html);
      assert.equal(harness.mutations.activeCount, 1);
      assert.equal(harness.resizes.activeTargets().length, 2);
    }
    await store.saveEnabled("x", false);
    assertNothingRunning(harness);
    assert.deepEqual(findExtensionMarks(harness.page.html), []);
    assert.deepEqual(errors, []);
    lifecycle.stop();
  });

  test("変更の種類で待ち時間を選ぶ: URLの変化は50ms、主要な要素の追加・削除は200ms、無関係な変更は予約しない", () => {
    const harness = createHarness();
    harness.layout.enable();

    harness.mutations.emit(textMutation(), mutation([el("span")]));
    assert.equal(harness.timers.pendingCount, 0);

    harness.location.href = "https://x.com/someone/status/1";
    harness.location.pathname = "/someone/status/1";
    harness.mutations.emit(textMutation());
    assert.deepEqual(harness.timers.pendingDelays(), [50]);

    // 待ち中にセルが追加されたら、最後の変更から200ms待ち直す（予約は1つだけ）。
    harness.mutations.emit(mutation([el("div", { "data-testid": "cellInnerDiv" })]));
    assert.deepEqual(harness.timers.pendingDelays(), [200]);

    harness.settle();
    assert.equal(harness.page.primaryColumn.classList.contains("uic-x-status-detail"), true);
    harness.layout.disable();
  });

  test("SPA遷移: /status/から離れたらstatus-detailを外す", () => {
    const harness = createHarness();
    harness.location.href = "https://x.com/someone/status/1";
    harness.location.pathname = "/someone/status/1";
    harness.layout.enable();
    assert.equal(harness.page.primaryColumn.classList.contains("uic-x-status-detail"), true);

    // 主カラムの要素はそのままで中身だけ入れ替わる遷移。
    harness.location.href = "https://x.com/home";
    harness.location.pathname = "/home";
    harness.mutations.emit(textMutation());
    harness.settle();
    assert.equal(harness.page.primaryColumn.classList.contains("uic-x-status-detail"), false);
    assert.equal(harness.page.primaryColumn.classList.contains("uic-x-primary-column"), true);
    harness.layout.disable();
  });

  test("SPA遷移: 主カラムのない画面（DMなど）では標準表示へ戻し、戻ってきたら再び適用する", () => {
    const harness = createHarness();
    harness.layout.enable();
    const { innerWrapper, primaryColumn, sidebarColumn } = harness.page;

    primaryColumn.remove();
    sidebarColumn.remove();
    const dm = innerWrapper.append(el("section", { "aria-label": "Section details" }));
    harness.location.href = "https://x.com/messages";
    harness.mutations.emit(mutation([dm], [primaryColumn, sidebarColumn]));
    harness.settle();
    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.deepEqual(findExtensionMarks(harness.page.html), []);
    assert.equal(harness.mutations.activeCount, 1, "遷移を待つため監視は続ける");

    dm.remove();
    innerWrapper.append(primaryColumn, sidebarColumn);
    harness.location.href = "https://x.com/home";
    harness.mutations.emit(mutation([primaryColumn, sidebarColumn], [dm]));
    harness.settle();
    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(primaryColumn.classList.contains("uic-x-primary-column"), true);
    harness.layout.disable();
  });

  test("主カラムがない画面でenableしても何も書き込まず、後からアプリ全体が描画されたら適用する", () => {
    const page = buildXHome();
    const { appRow } = page;
    const reactRoot = appRow.parentElement!;
    appRow.remove();
    const harness = createHarness(page);
    const before = serialize(page.html);

    harness.layout.enable();
    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.equal(serialize(page.html), before);

    // 初回描画: 主カラムを子孫に含む部分木が1回で追加される。
    reactRoot.append(appRow);
    harness.mutations.emit(mutation([appRow]));
    harness.settle();
    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(htmlAttribute(harness, "data-uic-x-enabled"), "true");
    harness.layout.disable();
  });

  test("無限スクロール: 追加されたセルのツイートを200ms後にタグ付けする", () => {
    const harness = createHarness();
    harness.layout.enable();
    const added = [buildTweet("a"), buildTweet("b"), buildTweet("c")];
    for (const tweet of added) {
      harness.page.timelineList.append(tweet.cell);
    }
    harness.mutations.emit(mutation(added.map((tweet) => tweet.cell)));
    assert.equal(added[0]!.tweet.classList.contains("uic-x-tweet"), false, "待ち時間の前は付けない");
    harness.settle();
    for (const tweet of added) {
      assert.equal(tweet.tweet.classList.contains("uic-x-tweet"), true);
      assert.equal(tweet.tweetText.classList.contains("uic-x-tweet-text"), true);
    }
    assert.equal(harness.page.timelineList.querySelectorAll(".uic-x-tweet").length, 5);
    harness.layout.disable();
  });

  test("リサイズ: ヒステリシスの帯の中ではwide/compactを保ち、帯を越えたら切り替える", () => {
    const harness = createHarness(buildXHome(), 1340);
    harness.layout.enable();
    // 左ナビ335px、画面1340px: 利用可能幅 1340 - 355 - 380 = 605pxはcompactからwideへの610px未満。
    assert.equal(layoutAttribute(harness), "compact");
    assert.equal(harness.layout.getStatus(), "compact");

    const resizeTo = (widthPx: number) => {
      harness.view.innerWidth = widthPx;
      harness.resizes.resize(harness.page.html);
      harness.settle();
    };
    resizeTo(1350);
    assert.equal(layoutAttribute(harness), "wide");
    resizeTo(1340);
    assert.equal(layoutAttribute(harness), "wide", "wideからは590px未満まで維持する");
    resizeTo(1325);
    assert.equal(layoutAttribute(harness), "wide");
    resizeTo(1324);
    assert.equal(layoutAttribute(harness), "compact");
    harness.layout.disable();
  });

  test("境界付近でも、CSSで変わるサイドバーの自然幅に引きずられてモードが振動しない", () => {
    // Xは画面1095px未満でサイドバーを290pxにすると仮定する。wideではCSSが350pxへ固定する。
    // 移行元は実測幅を判定に使ったため、1050pxでcompact→（290pxで）wide→（350pxで）compact…と振動した。
    const page = buildXHome();
    page.header.width = 88;
    page.sidebarColumn.width = () => (page.html.getAttribute("data-uic-x-layout") === "wide" ? 350 : 290);
    const harness = createHarness(page, 1050);
    harness.layout.enable();
    assert.equal(layoutAttribute(harness), "compact");

    const history: (string | null)[] = [];
    for (let round = 0; round < 6; round++) {
      harness.resizes.resize(page.html);
      harness.mutations.emit(mutation([el("div", { "data-testid": "cellInnerDiv" })]));
      harness.settle();
      history.push(layoutAttribute(harness));
    }
    assert.deepEqual(history, ["compact", "compact", "compact", "compact", "compact", "compact"]);
    harness.layout.disable();
  });

  test("サイドバーの有無の変化に追従する（サイドバーが消えたら利用可能幅が増えてwideになる）", () => {
    const page = buildXHome();
    page.header.width = 88;
    const harness = createHarness(page, 1050);
    harness.layout.enable();
    assert.equal(layoutAttribute(harness), "compact");

    const sidebar = page.sidebarColumn;
    sidebar.remove();
    harness.mutations.emit(mutation([], [sidebar]));
    harness.settle();
    assert.equal(layoutAttribute(harness), "wide");

    page.innerWrapper.append(sidebar);
    harness.mutations.emit(mutation([sidebar]));
    harness.settle();
    assert.equal(layoutAttribute(harness), "compact");

    // display: none（1000px以下のCSS）で隠れたサイドバーは、ないものとして扱う。
    sidebar.computedDisplay = "none";
    harness.resizes.resize(page.html);
    harness.settle();
    assert.equal(layoutAttribute(harness), "wide");
    harness.layout.disable();
  });

  test("左ナビの幅だけが後から変わっても（88px⇄275px）再計測する", () => {
    const page = buildXHome();
    page.header.width = 88;
    const harness = createHarness(page, 1200);
    harness.layout.enable();
    assert.equal(layoutAttribute(harness), "wide");

    // ビューポートは変えずに、Xがナビを275pxで描き直した場合。
    page.header.width = 275;
    harness.resizes.resize(page.header);
    harness.settle();
    assert.equal(layoutAttribute(harness), "compact");
    harness.layout.disable();
  });

  test("リサイズ後にタグ付けもやり直す（Xがclass属性を書き直して付けたclassが消えた場合）", () => {
    const harness = createHarness();
    harness.layout.enable();
    const { outerWrapper, html } = harness.page;
    assert.equal(outerWrapper.classList.contains("uic-x-main-wrapper"), true);

    // Reactが画面幅の区切りでclassNameを置き換えた場合に相当する（childListの変更ではないため、DOM変更の監視では拾えない）。
    outerWrapper.setAttribute("class", "css-175oi2r r-rewritten");
    harness.resizes.resize(html);
    harness.settle();
    assert.equal(outerWrapper.getAttribute("class"), "css-175oi2r r-rewritten uic-x-main-wrapper");
    harness.layout.disable();
    assert.equal(outerWrapper.getAttribute("class"), "css-175oi2r r-rewritten");
  });

  test("幅0や非表示でも例外を出さずcompactにし、復帰後に再計測する", () => {
    const page = buildXHome();
    page.header.width = 0;
    page.sidebarColumn.width = 0;
    const harness = createHarness(page, 0);
    harness.layout.enable();
    // innerWidthもclientWidth（偽物ではhtmlの幅）も0。
    assert.equal(layoutAttribute(harness), "compact");

    harness.view.innerWidth = Number.NaN;
    harness.resizes.resize(page.html);
    harness.settle();
    assert.equal(layoutAttribute(harness), "compact");

    page.header.width = 275;
    page.sidebarColumn.width = 350;
    harness.view.innerWidth = 1920;
    harness.resizes.resize(page.html);
    harness.settle();
    assert.equal(layoutAttribute(harness), "wide");
    harness.layout.disable();
  });

  test("getStatusはwideでapplied、compactでcompact、対象画面がないときunavailableを返す", () => {
    assert.equal(createHarness().layout.getStatus(), "unavailable", "enable前");
    const wide = createHarness(buildXHome(), 1920);
    wide.layout.enable();
    assert.equal(wide.layout.getStatus(), "applied");
    wide.layout.disable();

    const compact = createHarness(buildXHome(), 1001);
    compact.layout.enable();
    assert.equal(compact.layout.getStatus(), "compact");
    compact.layout.disable();
    assert.equal(compact.layout.getStatus(), "unavailable", "disable後");
  });
}
