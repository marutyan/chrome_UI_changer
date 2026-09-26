// ClassTagger（classの付け外し）の単体テスト。計画から外れた要素と、disableでの撤去を確かめる。
namespace XClassTaggerTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, serialize, findExtensionMarks } = XTestDom;

  // 偽物の要素を計画へ入れる。
  function plan(entries: [UiChanger.X.XClassName, XTestDom.FakeElement[]][]): UiChanger.X.TagPlan {
    return new Map(entries.map(([className, elements]) => [className, elements as unknown as Element[]]));
  }

  test("apply: 計画した要素へ付け、次の計画から外れた要素からは外す", () => {
    const root = el("div");
    const first = root.append(el("div", { class: "css-1" }));
    const second = root.append(el("div", { class: "css-2" }));
    const tagger = new UiChanger.X.ClassTagger();

    tagger.apply(plan([["uic-x-status-detail", [first]]]));
    assert.equal(first.classList.contains("uic-x-status-detail"), true);

    // SPA遷移で/status/から離れた、または主カラムが差し替わった場合に相当する。
    tagger.apply(plan([["uic-x-status-detail", [second]]]));
    assert.equal(first.classList.contains("uic-x-status-detail"), false);
    assert.equal(second.classList.contains("uic-x-status-detail"), true);

    tagger.apply(plan([]));
    assert.deepEqual(findExtensionMarks(root), []);
    assert.equal(first.getAttribute("class"), "css-1");
    assert.equal(second.getAttribute("class"), "css-2");
  });

  test("clear: DOMから外れた要素とmainの外の要素（行）からも外す", () => {
    // 移行元はmainの内側だけを走査して外していたため、mainの外にある行のclassが残っていた。
    const html = el("html");
    const row = html.append(el("div", { class: "css-row" }));
    const main = row.append(el("main"));
    const detached = el("article", { class: "css-tweet" });
    const tagger = new UiChanger.X.ClassTagger();

    tagger.apply(
      plan([
        ["uic-x-app-row", [row]],
        ["uic-x-tweet", [detached]],
        ["uic-x-main-wrapper", [main]],
      ]),
    );
    tagger.clear();
    assert.deepEqual(findExtensionMarks(html), []);
    assert.deepEqual(findExtensionMarks(detached), []);
  });

  test("clear: 付ける前にclass属性がなかった要素はclass属性ごと消し、元のDOMと一致させる", () => {
    const root = el("div", { id: "root" });
    const bare = root.append(el("section", { role: "region" }));
    const withClass = root.append(el("div", { class: "css-175oi2r" }));
    const before = serialize(root);
    const tagger = new UiChanger.X.ClassTagger();

    tagger.apply(
      plan([
        ["uic-x-timeline-wrapper", [bare]],
        ["uic-x-primary-column", [withClass]],
        ["uic-x-status-detail", [withClass]],
      ]),
    );
    assert.equal(bare.getAttribute("class"), "uic-x-timeline-wrapper");
    tagger.clear();
    assert.equal(bare.hasAttribute("class"), false);
    assert.equal(serialize(root), before);
  });

  test("apply: 同じ計画を繰り返しても重複して付けない", () => {
    const element = el("div", { class: "css-1" });
    const tagger = new UiChanger.X.ClassTagger();
    for (let round = 0; round < 3; round++) {
      tagger.apply(plan([["uic-x-tweet", [element]]]));
    }
    assert.equal(element.getAttribute("class"), "css-1 uic-x-tweet");
  });
}
