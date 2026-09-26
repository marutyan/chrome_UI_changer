namespace SitesTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  test("SITE_DEFINITIONS lists ChatGPT, Gemini, and X in popup order", () => {
    assert.deepEqual(
      UiChanger.SITE_DEFINITIONS.map((site) => [site.id, site.displayName, site.hostLabel]),
      [
        ["chatgpt", "ChatGPT", "chatgpt.com"],
        ["gemini", "Gemini", "gemini.google.com"],
        ["x", "X", "x.com / twitter.com"],
      ],
    );
  });

  test("SITE_DEFINITIONS keeps the match patterns of the original extensions", () => {
    assert.deepEqual(
      UiChanger.SITE_DEFINITIONS.map((site) => site.matches),
      [["https://chatgpt.com/*"], ["https://gemini.google.com/*"], ["https://x.com/*", "https://twitter.com/*"]],
    );
  });

  test("isSiteId accepts only defined site ids", () => {
    assert.equal(UiChanger.isSiteId("chatgpt"), true);
    assert.equal(UiChanger.isSiteId("x"), true);
    assert.equal(UiChanger.isSiteId("twitter"), false);
    assert.equal(UiChanger.isSiteId(undefined), false);
    assert.equal(UiChanger.isSiteId({ id: "x" }), false);
  });
}
