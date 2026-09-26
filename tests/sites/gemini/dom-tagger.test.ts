namespace GeminiDomTaggerTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, asElement, rolesOf, FakeDocument, findExtensionMarks } = GeminiFakeDom;
  const Gemini = UiChanger.Gemini;

  // テスト用の計画を作る。
  function plan(
    entries: Array<[GeminiFakeDom.FakeElement, UiChanger.Gemini.LayoutRole[]]>,
  ): Map<Element, Set<UiChanger.Gemini.LayoutRole>> {
    return new Map(entries.map(([element, roles]) => [asElement(element), new Set(roles)]));
  }

  // 文書と、その中の要素2つを用意する。
  function setup(): {
    document: GeminiFakeDom.FakeDocument;
    tagger: UiChanger.Gemini.DomTagger;
    first: GeminiFakeDom.FakeElement;
    second: GeminiFakeDom.FakeElement;
  } {
    const document = new FakeDocument();
    const first = document.body.append(el("div"));
    const second = document.body.append(el("div"));
    return { document, tagger: new Gemini.DomTagger(document as unknown as ParentNode), first, second };
  }

  test("apply writes roles in the fixed order as one attribute", () => {
    const { tagger, first } = setup();
    tagger.apply(plan([[first, ["turn-frame", "turn", "assistant-message"]]]));
    assert.equal(first.getAttribute("data-uic-gemini"), "turn turn-frame assistant-message");
  });

  test("applying the same plan again does not write to the DOM", () => {
    const { tagger, first, second } = setup();
    tagger.apply(plan([[first, ["text-block"]], [second, ["wide-block"]]]));
    const writes = first.attributeWrites + second.attributeWrites;
    tagger.apply(plan([[first, ["text-block"]], [second, ["wide-block"]]]));
    assert.equal(first.attributeWrites + second.attributeWrites, writes);
  });

  test("a block that changes from text to wide is rewritten, and stale roles are removed", () => {
    const { tagger, first, second } = setup();
    tagger.apply(plan([[first, ["text-block"]], [second, ["text-block"]]]));
    tagger.apply(plan([[first, ["wide-block"]]]));
    assert.deepEqual(rolesOf(first), ["wide-block"]);
    assert.equal(second.hasAttribute("data-uic-gemini"), false);
  });

  test("clear removes roles from every element in the document, including ones it did not tag", () => {
    const { document, tagger, first } = setup();
    tagger.apply(plan([[first, ["turn"]]]));
    // 別の経路で残った目印（拡張の再読み込み前の実行など）も文書全体の走査で外す。
    const leftover = document.body.append(el("section", { "data-uic-gemini": "composer" }));
    tagger.clear();
    assert.equal(leftover.hasAttribute("data-uic-gemini"), false);
    assert.deepEqual(findExtensionMarks(document), []);
  });

  test("an element detached while tagged is cleaned even if it comes back later", () => {
    const { document, tagger, first } = setup();
    tagger.apply(plan([[first, ["turn"]]]));
    first.remove();
    tagger.clear();
    document.body.append(first);
    assert.deepEqual(findExtensionMarks(document), []);
  });

  test("an element whose role set becomes empty loses the attribute", () => {
    const { tagger, first } = setup();
    tagger.apply(plan([[first, ["turn"]]]));
    tagger.apply(plan([[first, []]]));
    assert.equal(first.hasAttribute("data-uic-gemini"), false);
  });

  test("overwriting the class attribute does not remove the roles", () => {
    // Angularがclass属性を書き換えても、役割は別の属性にあるため残る。
    const { tagger, first } = setup();
    first.setAttribute("class", "ng-star-inserted");
    tagger.apply(plan([[first, ["text-block"]]]));
    first.setAttribute("class", "rerendered");
    assert.deepEqual(rolesOf(first), ["text-block"]);
  });
}
