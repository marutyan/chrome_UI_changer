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
    tagger.apply(plan([element, ["uic-chatgpt-wide-block"]]));
    const once = serialize(element);
    const writesAfterFirstApply = writes;

    tagger.apply(plan([element, ["uic-chatgpt-wide-block"]]));

    assert.equal(serialize(element), once);
    assert.equal(writes, writesAfterFirstApply);
  });

  test("apply removes classes that are no longer planned", () => {
    // ストリーミング中に段落だった要素がコードブロックを含まなくなった場合や、SPA遷移で外枠が作り直された場合に、古い印を残さない。
    // 移行元は付け足すだけだったため、使われなくなった要素に印が残り、幅が変わったままになっていた。
    const oldFrame = h("div", { "data-pip-obstacle": "thread-footer", class: "mx-auto w-full" });
    const block = h("div", {});
    const newFrame = h("div", { "data-pip-obstacle": "thread-footer" });
    const tagger = new ClassTagger();
    tagger.apply(plan([oldFrame, ["uic-chatgpt-composer-frame"]], [block, ["uic-chatgpt-wide-block"]]));

    tagger.apply(plan([newFrame, ["uic-chatgpt-composer-frame"]]));

    assert.equal(oldFrame.getAttribute("class"), "mx-auto w-full");
    assert.equal(block.hasAttribute("class"), false);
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
        [withoutClass, ["uic-chatgpt-wide-block"]],
        [irregular, ["uic-chatgpt-thread"]],
        [empty, ["uic-chatgpt-wide-block"]],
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
    tagger.apply(plan([element, ["uic-chatgpt-wide-block"]]));
    // ページが回答の完了時にclassを書き換えた状態を再現する。
    element.setAttribute("class", "relative w-full uic-chatgpt-wide-block");

    tagger.clear();

    assert.equal(element.getAttribute("class"), "relative w-full");
  });

  test("apply puts back classes that the page overwrote", () => {
    const element = h("div", { class: "relative" });
    const tagger = new ClassTagger();
    tagger.apply(plan([element, ["uic-chatgpt-wide-block"]]));
    element.setAttribute("class", "relative w-full");

    tagger.apply(plan([element, ["uic-chatgpt-wide-block"]]));

    assert.equal(element.getAttribute("class"), "relative w-full uic-chatgpt-wide-block");
  });

  test("clear also cleans elements that were removed from the document", () => {
    const detached = h("p");
    h("div", {}, detached);
    const tagger = new ClassTagger();
    tagger.apply(plan([detached, ["uic-chatgpt-wide-block"]]));
    detached.remove();

    tagger.clear();

    assert.equal(detached.hasAttribute("class"), false);
  });
}
