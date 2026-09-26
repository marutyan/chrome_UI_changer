namespace GeminiLayoutTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  // 仮実装に対する最小のテスト。移植担当が実装に合わせて置き換える。
  test("placeholder GeminiLayout reports unavailable through the shared lifecycle", async () => {
    const lifecycle = new UiChanger.SiteLifecycle(
      "gemini",
      new UiChanger.Gemini.GeminiLayout(),
      new UiChanger.InMemorySiteSettingsStore(),
    );
    await lifecycle.start();
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "gemini", enabled: true, status: "unavailable" });
    lifecycle.stop();
  });
}
