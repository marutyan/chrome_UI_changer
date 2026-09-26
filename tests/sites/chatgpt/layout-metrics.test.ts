namespace ChatGptLayoutMetricsTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { calculateLayoutMetrics } = UiChanger.ChatGpt;

  test("compact widths stay inside the available region", () => {
    assert.deepEqual(calculateLayoutMetrics(600), {
      mainWidthPx: 600,
      gutterPx: 16,
      textWidthPx: 568,
      canvasWidthPx: 568,
      compact: true,
    });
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
    assert.equal(calculateLayoutMetrics(4000).canvasWidthPx, 1680);
  });

  test("gutter is 2.5% of the main width clamped to 16-48px", () => {
    assert.equal(calculateLayoutMetrics(400).gutterPx, 16);
    assert.equal(calculateLayoutMetrics(1000).gutterPx, 25);
    assert.equal(calculateLayoutMetrics(1340).gutterPx, 33.5);
    assert.equal(calculateLayoutMetrics(2000).gutterPx, 48);
  });

  test("typical sidebar-open width uses the 1200px text cap inside a 1273px canvas", () => {
    assert.deepEqual(calculateLayoutMetrics(1340), {
      mainWidthPx: 1340,
      gutterPx: 33.5,
      textWidthPx: 1200,
      canvasWidthPx: 1273,
      compact: false,
    });
  });

  test("compact boundary is exactly 960px", () => {
    assert.equal(calculateLayoutMetrics(959.99).compact, true);
    assert.deepEqual(calculateLayoutMetrics(960), {
      mainWidthPx: 960,
      gutterPx: 24,
      textWidthPx: 912,
      canvasWidthPx: 912,
      compact: false,
    });
  });

  test("fractional widths are rounded to two decimals", () => {
    assert.deepEqual(calculateLayoutMetrics(1234.567), {
      mainWidthPx: 1234.57,
      gutterPx: 30.86,
      textWidthPx: 1172.85,
      canvasWidthPx: 1172.85,
      compact: false,
    });
  });

  test("zero, negative, NaN and infinite widths fail safely as compact zero widths", () => {
    for (const width of [0, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.deepEqual(
        calculateLayoutMetrics(width),
        { mainWidthPx: 0, gutterPx: 16, textWidthPx: 0, canvasWidthPx: 0, compact: true },
        `width ${width}`,
      );
    }
  });
}
