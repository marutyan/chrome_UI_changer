namespace GeminiLayoutMetricsTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { calculateLayoutMetrics, calculateComposerAlignment } = UiChanger.Gemini;

  // 移行元のテストを移植したもの。期待値は設計文書の式から手で計算したリテラルで書く。
  test("compact widths remain inside the available region", () => {
    const metrics = calculateLayoutMetrics(600);
    assert.equal(metrics.compact, true);
    assert.equal(metrics.gutterPx, 16);
    assert.equal(metrics.canvasWidthPx, 568);
  });

  test("the canvas is the column minus both gutters and never exceeds 1680px", () => {
    // 文章もコードも表も同じ幅にするため、本文幅（1200〜1400px）の上限はない。
    assert.equal(calculateLayoutMetrics(1400).canvasWidthPx, 1330);
    assert.equal(calculateLayoutMetrics(1600).canvasWidthPx, 1520);
    assert.equal(calculateLayoutMetrics(1768).canvasWidthPx, 1679.6);
    assert.equal(calculateLayoutMetrics(1800).canvasWidthPx, 1680);
    assert.equal(calculateLayoutMetrics(2200).canvasWidthPx, 1680);
  });

  test("invalid widths fail safely", () => {
    const metrics = calculateLayoutMetrics(Number.NaN);
    assert.equal(metrics.mainWidthPx, 0);
    assert.equal(metrics.canvasWidthPx, 0);
    assert.equal(metrics.compact, true);
  });

  test("zero, negative, and infinite widths are compact with zero-sized canvas", () => {
    for (const width of [0, -100, Number.POSITIVE_INFINITY]) {
      const metrics = calculateLayoutMetrics(width);
      assert.equal(metrics.compact, true, `width ${width}`);
      assert.equal(metrics.canvasWidthPx, 0, `width ${width}`);
    }
  });

  test("the compact threshold is exactly 960px", () => {
    assert.equal(calculateLayoutMetrics(959.99).compact, true);
    assert.equal(calculateLayoutMetrics(960).compact, false);
    assert.deepEqual(calculateLayoutMetrics(960), {
      mainWidthPx: 960,
      gutterPx: 24,
      canvasWidthPx: 912,
      compact: false,
    });
  });

  test("gutter follows 2.5% of the width between 16px and 48px", () => {
    assert.equal(calculateLayoutMetrics(1000).gutterPx, 25);
    assert.equal(calculateLayoutMetrics(1848).gutterPx, 46.2);
    assert.equal(calculateLayoutMetrics(3000).gutterPx, 48);
  });

  test("layouts measured in the E2E fixture match the documented model", () => {
    assert.deepEqual(calculateLayoutMetrics(1848), {
      mainWidthPx: 1848,
      gutterPx: 46.2,
      canvasWidthPx: 1680,
      compact: false,
    });
    assert.deepEqual(calculateLayoutMetrics(1612), {
      mainWidthPx: 1612,
      gutterPx: 40.3,
      canvasWidthPx: 1531.4,
      compact: false,
    });
  });

  test("composer alignment copies the content root's left edge and width", () => {
    assert.deepEqual(
      calculateComposerAlignment({ contentLeftPx: 156, contentWidthPx: 1680, containerLeftPx: 72, containerWidthPx: 1848 }),
      { insetPx: 84, widthPx: 1680 },
    );
  });

  test("composer alignment never leaves the container", () => {
    // 本文の親が基準の箱より左にある場合は左端へ付け、親の幅を超える分は削る。
    assert.deepEqual(
      calculateComposerAlignment({ contentLeftPx: 50, contentWidthPx: 1000, containerLeftPx: 100, containerWidthPx: 800 }),
      { insetPx: 0, widthPx: 800 },
    );
    assert.deepEqual(
      calculateComposerAlignment({ contentLeftPx: 700, contentWidthPx: 400, containerLeftPx: 100, containerWidthPx: 800 }),
      { insetPx: 600, widthPx: 200 },
    );
  });

  test("composer alignment rejects hidden or invalid measurements", () => {
    assert.equal(
      calculateComposerAlignment({ contentLeftPx: 0, contentWidthPx: 0, containerLeftPx: 0, containerWidthPx: 800 }),
      null,
    );
    assert.equal(
      calculateComposerAlignment({ contentLeftPx: 10, contentWidthPx: 100, containerLeftPx: 0, containerWidthPx: 0 }),
      null,
    );
    assert.equal(
      calculateComposerAlignment({ contentLeftPx: Number.NaN, contentWidthPx: 100, containerLeftPx: 0, containerWidthPx: 800 }),
      null,
    );
    assert.equal(
      calculateComposerAlignment({ contentLeftPx: 900, contentWidthPx: 100, containerLeftPx: 0, containerWidthPx: 800 }),
      null,
    );
  });
}
