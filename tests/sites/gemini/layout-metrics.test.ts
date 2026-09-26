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
    assert.equal(metrics.textWidthPx, 568);
  });

  test("text width grows from 1200px to the 1400px cap", () => {
    assert.equal(calculateLayoutMetrics(1400).textWidthPx, 1200);
    assert.equal(calculateLayoutMetrics(1600).textWidthPx, 1280);
    assert.equal(calculateLayoutMetrics(1750).textWidthPx, 1400);
    assert.equal(calculateLayoutMetrics(2200).textWidthPx, 1400);
  });

  test("canvas width never exceeds 1680px", () => {
    assert.equal(calculateLayoutMetrics(1800).canvasWidthPx, 1680);
    assert.equal(calculateLayoutMetrics(2200).canvasWidthPx, 1680);
  });

  test("invalid widths fail safely", () => {
    const metrics = calculateLayoutMetrics(Number.NaN);
    assert.equal(metrics.mainWidthPx, 0);
    assert.equal(metrics.canvasWidthPx, 0);
    assert.equal(metrics.textWidthPx, 0);
    assert.equal(metrics.compact, true);
  });

  test("zero, negative, and infinite widths are compact with zero-sized canvas", () => {
    for (const width of [0, -100, Number.POSITIVE_INFINITY]) {
      const metrics = calculateLayoutMetrics(width);
      assert.equal(metrics.compact, true, `width ${width}`);
      assert.equal(metrics.canvasWidthPx, 0, `width ${width}`);
      assert.equal(metrics.textWidthPx, 0, `width ${width}`);
    }
  });

  test("the compact threshold is exactly 960px", () => {
    assert.equal(calculateLayoutMetrics(959.99).compact, true);
    assert.equal(calculateLayoutMetrics(960).compact, false);
    assert.deepEqual(calculateLayoutMetrics(960), {
      mainWidthPx: 960,
      gutterPx: 24,
      textWidthPx: 912,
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
      textWidthPx: 1400,
      canvasWidthPx: 1680,
      compact: false,
    });
    assert.deepEqual(calculateLayoutMetrics(1612), {
      mainWidthPx: 1612,
      gutterPx: 40.3,
      textWidthPx: 1289.6,
      canvasWidthPx: 1531.4,
      compact: false,
    });
  });

  test("composer alignment copies the text block's left edge and width", () => {
    assert.deepEqual(
      calculateComposerAlignment({ textLeftPx: 208, textWidthPx: 1400, containerLeftPx: 72, containerWidthPx: 1848 }),
      { insetPx: 136, widthPx: 1400 },
    );
  });

  test("composer alignment never leaves the container", () => {
    // 本文が親より左にある場合は左端へ付け、親の幅を超える分は削る。
    assert.deepEqual(
      calculateComposerAlignment({ textLeftPx: 50, textWidthPx: 1000, containerLeftPx: 100, containerWidthPx: 800 }),
      { insetPx: 0, widthPx: 800 },
    );
    assert.deepEqual(
      calculateComposerAlignment({ textLeftPx: 700, textWidthPx: 400, containerLeftPx: 100, containerWidthPx: 800 }),
      { insetPx: 600, widthPx: 200 },
    );
  });

  test("composer alignment rejects hidden or invalid measurements", () => {
    assert.equal(
      calculateComposerAlignment({ textLeftPx: 0, textWidthPx: 0, containerLeftPx: 0, containerWidthPx: 800 }),
      null,
    );
    assert.equal(
      calculateComposerAlignment({ textLeftPx: 10, textWidthPx: 100, containerLeftPx: 0, containerWidthPx: 0 }),
      null,
    );
    assert.equal(
      calculateComposerAlignment({ textLeftPx: Number.NaN, textWidthPx: 100, containerLeftPx: 0, containerWidthPx: 800 }),
      null,
    );
    assert.equal(
      calculateComposerAlignment({ textLeftPx: 900, textWidthPx: 100, containerLeftPx: 0, containerWidthPx: 800 }),
      null,
    );
  });
}
