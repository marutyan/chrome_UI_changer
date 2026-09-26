namespace MessagesTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  test("createStatusRequest produces a message that isStatusRequest accepts", () => {
    assert.equal(UiChanger.isStatusRequest(UiChanger.createStatusRequest()), true);
  });

  test("isStatusRequest rejects other messages", () => {
    assert.equal(UiChanger.isStatusRequest(undefined), false);
    assert.equal(UiChanger.isStatusRequest(null), false);
    assert.equal(UiChanger.isStatusRequest("uiChanger/getStatus"), false);
    assert.equal(UiChanger.isStatusRequest({ type: "other" }), false);
  });

  test("parseStatusResponse keeps valid responses", () => {
    assert.deepEqual(
      UiChanger.parseStatusResponse({ siteId: "x", enabled: true, status: "compact", extra: 1 }),
      { siteId: "x", enabled: true, status: "compact" },
    );
  });

  test("parseStatusResponse returns null for malformed responses", () => {
    assert.equal(UiChanger.parseStatusResponse(undefined), null);
    assert.equal(UiChanger.parseStatusResponse({ siteId: "other", enabled: true, status: "applied" }), null);
    assert.equal(UiChanger.parseStatusResponse({ siteId: "x", enabled: "true", status: "applied" }), null);
    assert.equal(UiChanger.parseStatusResponse({ siteId: "x", enabled: true, status: "wide" }), null);
  });

  // chrome.runtime.onMessageの偽物。登録されたlistenerを保持し、メッセージを直接届ける。
  class FakeMessageEvent implements UiChangerMessageEvent {
    readonly listeners = new Set<UiChangerMessageListener>();
    addListener(listener: UiChangerMessageListener): void {
      this.listeners.add(listener);
    }
    removeListener(listener: UiChangerMessageListener): void {
      this.listeners.delete(listener);
    }
    dispatch(message: unknown): { result: boolean | undefined; responses: unknown[] }[] {
      return [...this.listeners].map((listener) => {
        const responses: unknown[] = [];
        const result = listener(message, {}, (response) => responses.push(response));
        return { result, responses };
      });
    }
  }

  test("listenForStatusRequests answers status requests synchronously with the snapshot", () => {
    const event = new FakeMessageEvent();
    const snapshot: UiChanger.StatusResponse = { siteId: "gemini", enabled: true, status: "applied" };
    UiChanger.listenForStatusRequests(event, () => snapshot);

    assert.deepEqual(event.dispatch(UiChanger.createStatusRequest()), [
      { result: false, responses: [snapshot] },
    ]);
  });

  test("listenForStatusRequests ignores other messages and can be removed", () => {
    const event = new FakeMessageEvent();
    const unsubscribe = UiChanger.listenForStatusRequests(event, () => ({
      siteId: "x",
      enabled: false,
      status: "unavailable",
    }));

    assert.deepEqual(event.dispatch({ type: "other" }), [{ result: undefined, responses: [] }]);
    unsubscribe();
    assert.equal(event.listeners.size, 0);
  });
}
