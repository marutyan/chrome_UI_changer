namespace GeminiLayoutStyleWriterTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { FakeElement } = GeminiFakeDom;
  const Gemini = UiChanger.Gemini;

  // 寸法の例。1600pxの列で計算される値。
  const WIDE_METRICS: UiChanger.Gemini.LayoutMetrics = {
    mainWidthPx: 1600,
    gutterPx: 40,
    textWidthPx: 1280,
    canvasWidthPx: 1520,
    compact: false,
  };

  // html要素の偽物と、それへ書くwriterを用意する。
  function setup(attributes: Record<string, string> = {}): {
    html: GeminiFakeDom.FakeElement;
    writer: UiChanger.Gemini.LayoutStyleWriter;
  } {
    const html = new FakeElement("html", attributes);
    return { html, writer: new Gemini.LayoutStyleWriter(html) };
  }

  test("writeLayout sets the enabled and layout attributes and CSS variables for a wide layout", () => {
    const { html, writer } = setup();
    writer.writeLayout(WIDE_METRICS);
    assert.equal(html.getAttribute("data-uic-gemini-enabled"), "true");
    assert.equal(html.getAttribute("data-uic-gemini-layout"), "wide");
    assert.equal(html.style.getPropertyValue("--uic-gemini-gutter"), "40px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-text-width"), "1280px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-canvas-width"), "1520px");
  });

  test("writeLayout marks compact layouts", () => {
    const { html, writer } = setup();
    writer.writeLayout({ mainWidthPx: 800, gutterPx: 20, textWidthPx: 760, canvasWidthPx: 760, compact: true });
    assert.equal(html.getAttribute("data-uic-gemini-layout"), "compact");
  });

  test("unchanged metrics are not written again", () => {
    const { html, writer } = setup();
    writer.writeLayout(WIDE_METRICS);
    const attributeWrites = html.attributeWrites;
    const styleWrites = html.style.writes;
    writer.writeLayout({ ...WIDE_METRICS });
    assert.equal(html.attributeWrites, attributeWrites);
    assert.equal(html.style.writes, styleWrites);

    writer.writeLayout({ mainWidthPx: 1700, gutterPx: 42.5, textWidthPx: 1360, canvasWidthPx: 1615, compact: false });
    assert.equal(html.style.getPropertyValue("--uic-gemini-gutter"), "42.5px");
    assert.equal(html.attributeWrites, attributeWrites);
    assert.equal(html.style.writes, styleWrites + 3);
  });

  test("writeLayout(null) removes the root attributes, size variables, and the empty style attribute", () => {
    const { html, writer } = setup({ lang: "en" });
    writer.writeLayout(WIDE_METRICS);
    writer.writeLayout(null);
    assert.deepEqual(html.attributeNames(), ["lang"]);
  });

  test("composer alignment is written and removed with its attribute", () => {
    const { html, writer } = setup();
    writer.writeComposerAlignment({ insetPx: 136, widthPx: 1400 });
    assert.equal(html.getAttribute("data-uic-gemini-composer"), "aligned");
    assert.equal(html.style.getPropertyValue("--uic-gemini-composer-inset"), "136px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-composer-width"), "1400px");
    writer.writeComposerAlignment(null);
    assert.equal(html.hasAttribute("data-uic-gemini-composer"), false);
    assert.equal(html.style.length, 0);
  });

  test("regression: clear removes every attribute, variable, and the empty style attribute", () => {
    // 移行元はCSS変数を消した後に空のstyle属性をhtml要素へ残していた。
    const { html, writer } = setup({ lang: "en" });
    writer.writeLayout(WIDE_METRICS);
    writer.writeComposerAlignment({ insetPx: 10, widthPx: 100 });
    writer.clear();
    assert.deepEqual(html.attributeNames(), ["lang"]);

    // clearの後でも再び書き込める。
    writer.writeLayout(WIDE_METRICS);
    assert.equal(html.getAttribute("data-uic-gemini-layout"), "wide");
    assert.equal(html.style.getPropertyValue("--uic-gemini-canvas-width"), "1520px");
  });

  test("clear keeps a style attribute that the page had before", () => {
    const { html, writer } = setup({ style: "" });
    writer.writeLayout(WIDE_METRICS);
    writer.clear();
    assert.equal(html.getAttribute("style"), "");
  });

  test("clear keeps inline styles that the page wrote while the layout was on", () => {
    const { html, writer } = setup();
    writer.writeLayout(WIDE_METRICS);
    html.style.setProperty("color-scheme", "dark");
    writer.clear();
    assert.equal(html.style.getPropertyValue("color-scheme"), "dark");
    assert.equal(html.style.length, 1);
  });

  test("values that the page overwrote are written again on the next write", () => {
    // ページ側がhtml要素のstyleや属性を丸ごと書き換えた場合。前回と同じ値でも、DOMと比べて書き戻す。
    const { html, writer } = setup();
    writer.writeLayout(WIDE_METRICS);
    html.setAttribute("style", "");
    html.style.removeProperty("--uic-gemini-canvas-width");
    html.removeAttribute("data-uic-gemini-layout");
    writer.writeLayout(WIDE_METRICS);
    assert.equal(html.getAttribute("data-uic-gemini-layout"), "wide");
    assert.equal(html.style.getPropertyValue("--uic-gemini-canvas-width"), "1520px");
  });
}
