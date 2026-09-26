namespace ChatGptLayoutStyleTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { h, asElement, serialize } = ChatGptTestDom;
  const { LayoutStyleWriter } = UiChanger.ChatGpt;

  // mainが1340pxのときの寸法。
  const WIDE_METRICS: UiChanger.ChatGpt.LayoutMetrics = {
    mainWidthPx: 1340,
    gutterPx: 33.5,
    textWidthPx: 1200,
    canvasWidthPx: 1273,
    compact: false,
  };

  // mainが800pxのときの寸法。
  const COMPACT_METRICS: UiChanger.ChatGpt.LayoutMetrics = {
    mainWidthPx: 800,
    gutterPx: 20,
    textWidthPx: 760,
    canvasWidthPx: 760,
    compact: true,
  };

  // setAttributeの呼び出し回数を数えるhtml要素を作る。同じ値の書き込みを抑えているかを確かめるために使う。
  function countingHtml(attributes: Record<string, string> = {}): { html: ChatGptTestDom.FakeElement; writes: () => number } {
    const html = h("html", attributes);
    let writes = 0;
    const original = html.setAttribute.bind(html);
    html.setAttribute = (name: string, value: string) => {
      writes++;
      original(name, value);
    };
    return { html, writes: () => writes };
  }

  test("apply writes the wide mode and the CSS variables", () => {
    const html = h("html");
    new LayoutStyleWriter(asElement(html)).apply(WIDE_METRICS);

    assert.equal(html.getAttribute("data-uic-chatgpt-layout"), "wide");
    assert.equal(html.style.getPropertyValue("--uic-chatgpt-gutter"), "33.5px");
    assert.equal(html.style.getPropertyValue("--uic-chatgpt-text-width"), "1200px");
    assert.equal(html.style.getPropertyValue("--uic-chatgpt-canvas-width"), "1273px");
  });

  test("apply writes the compact mode", () => {
    const html = h("html");
    new LayoutStyleWriter(asElement(html)).apply(COMPACT_METRICS);
    assert.equal(html.getAttribute("data-uic-chatgpt-layout"), "compact");
    assert.equal(html.style.getPropertyValue("--uic-chatgpt-canvas-width"), "760px");
  });

  test("apply skips writing identical metrics", () => {
    const { html, writes } = countingHtml();
    const writer = new LayoutStyleWriter(asElement(html));
    writer.apply(WIDE_METRICS);
    const afterFirst = writes();
    writer.apply({ ...WIDE_METRICS });
    assert.equal(writes(), afterFirst);
    writer.apply(COMPACT_METRICS);
    assert.ok(writes() > afterFirst);
  });

  test("clear leaves no style attribute when there was none", () => {
    // 移行元はremovePropertyだけだったため、html要素にstyle=""が残っていた。
    const html = h("html", { lang: "ja" });
    const before = serialize(html);
    const writer = new LayoutStyleWriter(asElement(html));
    writer.apply(WIDE_METRICS);

    writer.clear();

    assert.equal(serialize(html), before);
  });

  test("clear restores the page's original style attribute text", () => {
    const html = h("html", { class: "dark", style: "color-scheme:dark" });
    const before = serialize(html);
    const writer = new LayoutStyleWriter(asElement(html));
    writer.apply(WIDE_METRICS);
    writer.apply(COMPACT_METRICS);

    writer.clear();

    assert.equal(serialize(html), before);
  });

  test("clear keeps style changes the page made while the layout was active", () => {
    const html = h("html", { style: "color-scheme: dark;" });
    const writer = new LayoutStyleWriter(asElement(html));
    writer.apply(WIDE_METRICS);
    html.style.setProperty("color-scheme", "light");

    writer.clear();

    assert.equal(html.getAttribute("style"), "color-scheme: light;");
    assert.equal(html.hasAttribute("data-uic-chatgpt-layout"), false);
  });

  test("clear resets the cache so the next apply writes again", () => {
    const html = h("html");
    const writer = new LayoutStyleWriter(asElement(html));
    writer.apply(WIDE_METRICS);
    writer.clear();
    writer.clear();

    writer.apply(WIDE_METRICS);

    assert.equal(html.getAttribute("data-uic-chatgpt-layout"), "wide");
    assert.equal(html.style.getPropertyValue("--uic-chatgpt-text-width"), "1200px");
  });
}
