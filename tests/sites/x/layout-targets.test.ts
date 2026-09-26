// 探索（findLayoutRoots、planTags、findTimelineContainer、findWrappersBetween）とDOM変更の判定（isStructuralMutation、PageChangeClassifier）の単体テスト。
// 移行元tests/selectors.test.tsを移植し、移行元の不具合の再発防止を足す。
namespace XLayoutTargetsTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, buildXHome, buildTweet, mutation, textMutation } = XTestDom;
  const X = UiChanger.X;

  // テストでは偽物の要素をElementとして渡す。
  const asRoot = (element: XTestDom.FakeElement) => element as unknown as ParentNode;
  const asElement = (element: XTestDom.FakeElement) => element as unknown as Element;

  // 計画のうち指定classの対象を偽物の要素として返す。
  function planned(plan: UiChanger.X.TagPlan, className: UiChanger.X.XClassName): unknown[] {
    return [...(plan.get(className) ?? [])];
  }

  test("findLayoutRoots: main[role=main]内の主カラム、サイドバー、左ナビを見つける", () => {
    const page = buildXHome();
    const roots = X.findLayoutRoots(asRoot(page.html));
    assert.ok(roots !== null);
    assert.equal(roots?.mainRegion, page.main);
    assert.equal(roots?.primaryColumn, page.primaryColumn);
    assert.equal(roots?.sidebarColumn, page.sidebarColumn);
    assert.equal(roots?.header, page.header);
  });

  test("findLayoutRoots: mainがなければ主カラムの親をmainRegionにする", () => {
    const root = el("div");
    const wrapper = root.append(el("div"));
    const primary = wrapper.append(el("div", { "data-testid": "primaryColumn" }));
    const roots = X.findLayoutRoots(asRoot(root));
    assert.equal(roots?.mainRegion, wrapper);
    assert.equal(roots?.primaryColumn, primary);
    assert.equal(roots?.sidebarColumn, null);
    assert.equal(roots?.header, null);
  });

  test("findLayoutRoots: 主カラムがない画面（ログイン、読み込み中、ツイートだけのmain）はnullを返す", () => {
    // 移行元は主カラムがなくてもmainを返し、ログイン画面のmainにもwideのCSSを当てていた。
    const loading = el("html");
    loading.append(el("body")).append(el("main", { role: "main" })).append(el("div", { role: "progressbar" }));
    assert.equal(X.findLayoutRoots(asRoot(loading)), null);

    const tweetsOnly = el("html");
    tweetsOnly.append(el("main", { role: "main" })).append(el("article", { "data-testid": "tweet" }));
    assert.equal(X.findLayoutRoots(asRoot(tweetsOnly)), null);

    assert.equal(X.findLayoutRoots(asRoot(el("div"))), null);
  });

  test("findLayoutRoots: main外のサイドバーも実測用に見つける", () => {
    const root = el("div");
    const main = root.append(el("main", { role: "main" }));
    main.append(el("div")).append(el("div", { "data-testid": "primaryColumn" }));
    const outside = root.append(el("div", { "data-testid": "sidebarColumn" }));
    assert.equal(X.findLayoutRoots(asRoot(root))?.sidebarColumn, outside);
  });

  test("planTags: 行、包み要素、主カラム、サイドバー、タイムライン、ツイート、本文、記事へclassを割り当てる", () => {
    const page = buildXHome(1);
    const article = page.timelineList.append(el("article", { "data-testid": "article" }));
    const paragraph = article.append(el("p"));
    const block = article.append(el("div"));
    const roots = X.findLayoutRoots(asRoot(page.html))!;
    const plan = X.planTags(roots, "/home");
    const tweet = page.timelineList.querySelector('article[data-testid="tweet"]')!;

    assert.deepEqual(planned(plan, "uic-x-app-row"), [page.appRow]);
    assert.deepEqual(planned(plan, "uic-x-main-wrapper"), [page.innerWrapper, page.middleWrapper, page.outerWrapper]);
    assert.deepEqual(planned(plan, "uic-x-main-row"), [page.innerWrapper]);
    assert.deepEqual(planned(plan, "uic-x-primary-column"), [page.primaryColumn]);
    assert.deepEqual(planned(plan, "uic-x-sidebar-column"), [page.sidebarColumn]);
    // セルと区画から主カラムまでの祖先にも付け、Xが途中の枠へ付ける最大幅600pxを外せるようにする。
    assert.deepEqual(planned(plan, "uic-x-timeline-wrapper"), [
      page.timelineList,
      page.timeline,
      page.timelineFrame,
      page.primaryContent,
    ]);
    assert.deepEqual(planned(plan, "uic-x-tweet"), [tweet]);
    assert.deepEqual(planned(plan, "uic-x-tweet-text"), [tweet.querySelector('div[data-testid="tweetText"]')]);
    assert.deepEqual(planned(plan, "uic-x-article"), [article]);
    assert.deepEqual(planned(plan, "uic-x-article-content"), [paragraph, block]);
    assert.deepEqual(planned(plan, "uic-x-status-detail"), []);
  });

  test("planTags: ツイート詳細（/status/）の間だけ主カラムへstatus-detailを割り当てる", () => {
    const page = buildXHome();
    const roots = X.findLayoutRoots(asRoot(page.html))!;
    assert.deepEqual(planned(X.planTags(roots, "/someone/status/123"), "uic-x-status-detail"), [page.primaryColumn]);
    assert.deepEqual(planned(X.planTags(roots, "/someone/status/123/photo/1"), "uic-x-status-detail"), [
      page.primaryColumn,
    ]);
    assert.deepEqual(planned(X.planTags(roots, "/home"), "uic-x-status-detail"), []);
    assert.deepEqual(planned(X.planTags(roots, "/someone"), "uic-x-status-detail"), []);
  });

  test("planTags: 写真・引用・アバターなどツイート内部の要素には何も割り当てない", () => {
    const page = buildXHome(0);
    const tweet = buildTweet("quote");
    page.timelineList.append(tweet.cell);
    const plan = X.planTags(X.findLayoutRoots(asRoot(page.html))!, "/home");
    const plannedElements = new Set([...plan.values()].flat());
    assert.equal(plannedElements.has(asElement(tweet.tweet)), true);
    assert.equal(plannedElements.has(asElement(tweet.tweetText)), true);
    for (const internal of tweet.internals) {
      assert.equal(plannedElements.has(asElement(internal)), false, `${internal.getAttribute("data-testid")}`);
    }
  });

  test("planTags: 左ナビとmainがbody直下にあるときは、bodyを行として扱わない", () => {
    const html = el("html");
    const body = html.append(el("body"));
    body.append(el("header", { role: "banner" }));
    body.append(el("main", { role: "main" })).append(el("div")).append(el("div", { "data-testid": "primaryColumn" }));
    const plan = X.planTags(X.findLayoutRoots(asRoot(html))!, "/home");
    assert.deepEqual(planned(plan, "uic-x-app-row"), []);
  });

  test("findWrappersBetween: 主カラムがmain直下なら主カラム自身を包み要素にしない", () => {
    // 移行元はこの場合にmainの最初の子（主カラム自身）を包み要素にし、wideで主カラムを横並びのflexにしていた。
    const main = el("main", { role: "main" });
    const primary = main.append(el("div", { "data-testid": "primaryColumn" }));
    main.append(el("div", { "data-testid": "sidebarColumn" }));
    assert.deepEqual(X.findWrappersBetween(asElement(main), asElement(primary)), []);
  });

  test("findWrappersBetween: 主カラムからmainまでの包み要素を内側から返す", () => {
    const main = el("main");
    const outer = main.append(el("div"));
    const inner = outer.append(el("div"));
    const primary = inner.append(el("div", { "data-testid": "primaryColumn" }));
    assert.deepEqual(X.findWrappersBetween(asElement(main), asElement(primary)), [inner, outer]);
  });

  test("planTags: 主カラムがmain直下なら、行（main-row）も包み要素も割り当てない", () => {
    const html = el("html");
    const main = html.append(el("main", { role: "main" }));
    main.append(el("div", { "data-testid": "primaryColumn" }));
    main.append(el("div", { "data-testid": "sidebarColumn" }));
    const plan = X.planTags(X.findLayoutRoots(asRoot(html))!, "/home");
    assert.deepEqual(planned(plan, "uic-x-main-wrapper"), []);
    assert.deepEqual(planned(plan, "uic-x-main-row"), []);
  });

  test("findTimelineContainer: sectionより外側にaria-label付きのdivがあっても、sectionを選ぶ", () => {
    // 1つのselectorで探すと文書順で外側のdivが選ばれ、sectionの親の最大幅600pxの枠が残った（2026年9月の実機）。
    const page = buildXHome(0);
    assert.equal(X.findTimelineContainer(asElement(page.primaryColumn)), page.timeline);
  });

  test("planTags: sectionがなくaria-label付きのdivだけが候補でも、セルの祖先から内側の最大幅の枠を拾う", () => {
    const html = el("html");
    const primary = html.append(el("main", { role: "main" })).append(el("div")).append(el("div", { "data-testid": "primaryColumn" }));
    const labeled = primary.append(el("div", { "aria-label": "Timeline: Search timeline" }));
    const frame = labeled.append(el("div", { class: "r-1ye8kvj" }));
    const list = frame.append(el("div"));
    list.append(buildTweet("search").cell);
    const plan = X.planTags(X.findLayoutRoots(asRoot(html))!, "/search");
    assert.deepEqual(planned(plan, "uic-x-timeline-wrapper"), [list, frame, labeled]);
  });

  test("planTags: タイムラインの区画もセルもない画面では、タイムラインの枠を割り当てない", () => {
    const html = el("html");
    const primary = html.append(el("main", { role: "main" })).append(el("div")).append(el("div", { "data-testid": "primaryColumn" }));
    primary.append(el("div")).append(el("div", { role: "tablist" }));
    const plan = X.planTags(X.findLayoutRoots(asRoot(html))!, "/settings/account");
    assert.deepEqual(planned(plan, "uic-x-timeline-wrapper"), []);
  });

  test("planTags: タイムラインの区画が主カラム直下なら（ツイート詳細の実DOM）、区画だけに割り当てる", () => {
    const html = el("html");
    const primary = html.append(el("main", { role: "main" })).append(el("div")).append(el("div", { "data-testid": "primaryColumn" }));
    const timeline = primary.append(el("section", { role: "region" }));
    const plan = X.planTags(X.findLayoutRoots(asRoot(html))!, "/someone/status/1");
    assert.deepEqual(planned(plan, "uic-x-timeline-wrapper"), [timeline]);
  });

  test("isStructuralMutation: 主要な要素の追加・削除を、タグ名によらず検出する", () => {
    const significant = [
      el("section", { "data-testid": "primaryColumn" }),
      el("aside", { "data-testid": "sidebarColumn" }),
      el("li", { "data-testid": "cellInnerDiv" }),
      el("main"),
      el("div", { role: "main" }),
    ];
    for (const element of significant) {
      assert.equal(X.isStructuralMutation([mutation([element])]), true, element.tagName);
      assert.equal(X.isStructuralMutation([mutation([], [element])]), true, element.tagName);
    }
    assert.equal(X.isStructuralMutation([mutation([el("span", { "data-testid": "other" })])]), false);
    assert.equal(X.isStructuralMutation([textMutation()]), false);
    assert.equal(X.isStructuralMutation([]), false);
  });

  test("isStructuralMutation: 主カラムを子孫に含む部分木の追加を検出する（初回描画・SPA遷移）", () => {
    // 移行元は追加された要素自身しか見ず、アプリ全体がまとめて描画されたときに再タグ付けしなかった。
    const appRoot = el("div");
    appRoot.append(el("div")).append(el("div", { "data-testid": "primaryColumn" }));
    assert.equal(X.isStructuralMutation([mutation([appRoot])]), true);

    const removedPage = el("div");
    removedPage.append(el("div", { "data-testid": "sidebarColumn" }));
    assert.equal(X.isStructuralMutation([textMutation(), mutation([], [removedPage])]), true);
  });

  test("PageChangeClassifier: URLの変化をnavigation、主要な要素の変更をstructureと判定する", () => {
    const location = { href: "https://x.com/home" };
    const classifier = new X.PageChangeClassifier(() => location.href);

    assert.equal(classifier.classify([textMutation()]), null);
    assert.equal(classifier.classify([mutation([el("li", { "data-testid": "cellInnerDiv" })])]), "structure");

    location.href = "https://x.com/someone/status/1";
    assert.equal(classifier.classify([textMutation()]), "navigation");
    // 同じURLのままなら、次の変更はnavigationにしない。
    assert.equal(classifier.classify([textMutation()]), null);

    // resetの後は現在のURLを基準にする（disable中の遷移をenable後に遷移と誤認しない）。
    location.href = "https://x.com/explore";
    classifier.reset();
    assert.equal(classifier.classify([textMutation()]), null);
  });
}
