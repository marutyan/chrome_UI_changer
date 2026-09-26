namespace ChatGptClassTaggerTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement, serialize } = ChatGptTestDom;
  const { ClassTagger } = UiChanger.ChatGpt;

  // テスト用の付与計画を作る。
  function plan(
    ...entries: Array<[ChatGptTestDom.FakeElement, UiChanger.ChatGpt.LayoutClassName[]]>
  ): UiChanger.ChatGpt.TagPlan {
    return new Map(entries.map(([element, classes]) => [asElement(element), new Set(classes)]));
  }

  test("apply adds planned classes and keeps the page's own classes", () => {
    const element = h("div", { class: "mx-auto flex" });
    const tagger = new ClassTagger();

    tagger.apply(plan([element, ["uic-chatgpt-thread", "uic-chatgpt-composer-frame"]]));

    assert.equal(element.getAttribute("class"), "mx-auto flex uic-chatgpt-thread uic-chatgpt-composer-frame");
    assert.equal(tagger.taggedElementCount(), 1);
  });

  test("applying the same plan again does not write the class attribute", () => {
    const element = h("p");
    let writes = 0;
    const setAttribute = element.setAttribute.bind(element);
    element.setAttribute = (name: string, value: string) => {
      writes++;
      setAttribute(name, value);
    };
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-thread"]]));
    const once = serialize(element);
    const writesAfterFirstApply = writes;

    tagger.apply(plan([element, ["uic-chatgpt-thread"]]));

    assert.equal(serialize(element), once);
    assert.equal(writes, writesAfterFirstApply);
  });

  test("apply removes classes that are no longer planned", () => {
    // SPA遷移で会話列や外枠が作り直された場合に、古い要素へ印を残さない。
    // 移行元は付け足すだけだったため、使われなくなった要素に印が残り、幅が変わったままになっていた。
    const oldFrame = h("div", { "data-pip-obstacle": "thread-footer", class: "mx-auto w-full" });
    const oldColumn = h("div", {});
    const newFrame = h("div", { "data-pip-obstacle": "thread-footer" });
    const tagger = new ClassTagger();
    tagger.apply(plan([oldFrame, ["uic-chatgpt-composer-frame"]], [oldColumn, ["uic-chatgpt-thread"]]));

    tagger.apply(plan([newFrame, ["uic-chatgpt-composer-frame"]]));

    assert.equal(oldFrame.getAttribute("class"), "mx-auto w-full");
    assert.equal(oldColumn.hasAttribute("class"), false);
    assert.equal(newFrame.getAttribute("class"), "uic-chatgpt-composer-frame");
    assert.equal(tagger.taggedElementCount(), 1);
  });

  test("clear restores the exact original class attributes", () => {
    const withoutClass = h("p");
    const irregular = h("div", { class: "mx-auto flex  max-w-(--thread-content-max-width) " });
    const empty = h("div", { class: "" });
    const root = h("div", {}, withoutClass, irregular, empty);
    const before = serialize(root);
    const tagger = new ClassTagger();
    tagger.apply(
      plan(
        [withoutClass, ["uic-chatgpt-composer-frame"]],
        [irregular, ["uic-chatgpt-thread"]],
        [empty, ["uic-chatgpt-thread"]],
      ),
    );
    assert.notEqual(serialize(root), before);

    tagger.clear();

    // 移行元はclassList.removeだけだったため、class=""や空白を詰めたclass属性が残っていた。
    assert.equal(serialize(root), before);
    assert.equal(withoutClass.hasAttribute("class"), false);
    assert.equal(tagger.taggedElementCount(), 0);
  });

  test("clear keeps class changes the page made while the layout was active", () => {
    const element = h("div", { class: "relative w-full streaming" });
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-thread"]]));
    // ページが回答の完了時にclassを書き換えた状態を再現する。
    element.setAttribute("class", "relative w-full uic-chatgpt-thread");

    tagger.clear();

    assert.equal(element.getAttribute("class"), "relative w-full");
  });

  test("apply puts back classes that the page overwrote", () => {
    const element = h("div", { class: "relative" });
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-thread"]]));
    element.setAttribute("class", "relative w-full");

    tagger.apply(plan([element, ["uic-chatgpt-thread"]]));

    assert.equal(element.getAttribute("class"), "relative w-full uic-chatgpt-thread");
  });

  test("clear also cleans elements that were removed from the document", () => {
    const detached = h("p");
    h("div", {}, detached);
    const tagger = new ClassTagger();
    tagger.apply(plan([detached, ["uic-chatgpt-thread"]]));
    detached.remove();

    tagger.clear();

    assert.equal(detached.hasAttribute("class"), false);
  });
}
