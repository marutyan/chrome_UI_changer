namespace PopupStatusTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  test("describeTabStatus maps each content script state to the footer text", () => {
    const cases: Array<[UiChanger.StatusResponse | null, UiChanger.Popup.TabStatusView]> = [
      [
        { siteId: "chatgpt", enabled: true, status: "applied" },
        { state: "active", message: "This tab: Active", currentSiteId: "chatgpt" },
      ],
      [
        { siteId: "x", enabled: false, status: "unavailable" },
        { state: "standard", message: "This tab: Standard layout", currentSiteId: "x" },
      ],
      [
        { siteId: "gemini", enabled: true, status: "compact" },
        {
          state: "compact",
          message: "This tab: Standard layout (window too narrow)",
          currentSiteId: "gemini",
        },
      ],
      [
        { siteId: "x", enabled: true, status: "unavailable" },
        { state: "unavailable", message: "This tab: Page not supported", currentSiteId: "x" },
      ],
      [null, { state: "unsupported", message: "This tab is not a supported site", currentSiteId: null }],
    ];
    for (const [response, expected] of cases) {
      assert.deepEqual(UiChanger.Popup.describeTabStatus(response), expected);
    }
  });

  test("an OFF setting shows the standard layout regardless of the layout status", () => {
    assert.equal(
      UiChanger.Popup.describeTabStatus({ siteId: "chatgpt", enabled: false, status: "applied" }).state,
      "standard",
    );
  });

  test("isToggleReflected waits only for the toggled site in the current tab", () => {
    const stale: UiChanger.StatusResponse = { siteId: "chatgpt", enabled: true, status: "applied" };
    assert.equal(UiChanger.Popup.isToggleReflected(stale, "chatgpt", false), false);
    assert.equal(UiChanger.Popup.isToggleReflected(stale, "chatgpt", true), true);
    assert.equal(UiChanger.Popup.isToggleReflected(stale, "x", false), true);
    assert.equal(UiChanger.Popup.isToggleReflected(null, "chatgpt", false), true);
  });
}
