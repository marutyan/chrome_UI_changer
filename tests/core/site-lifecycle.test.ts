namespace SiteLifecycleTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  // 呼び出しを記録するSiteLayoutの偽物。失敗させたい処理はフラグで指定する。
  class RecordingLayout implements UiChanger.SiteLayout {
    readonly calls: string[] = [];
    status: UiChanger.LayoutStatus = "applied";
    failEnable = false;
    failStatus = false;

    enable(): void {
      this.calls.push("enable");
      if (this.failEnable) {
        throw new Error("enable failed");
      }
    }
    disable(): void {
      this.calls.push("disable");
    }
    getStatus(): UiChanger.LayoutStatus {
      if (this.failStatus) {
        throw new Error("status failed");
      }
      return this.status;
    }
  }

  // 読み込みの完了または失敗をテストから指示できる設定ストア。読み込み中の競合を再現するために使う。
  class DeferredLoadStore extends UiChanger.InMemorySiteSettingsStore {
    private pending: { resolve: (value: boolean) => void; reject: (error: unknown) => void } | null = null;

    override loadEnabled(): Promise<boolean> {
      return new Promise((resolve, reject) => {
        this.pending = { resolve, reject };
      });
    }
    finishLoad(value: boolean): void {
      this.pending?.resolve(value);
    }
    failLoad(error: unknown): void {
      this.pending?.reject(error);
    }
  }

  // 失敗の記録先。consoleへ出さずに内容を確かめる。
  function createErrorLog(): { messages: string[]; report: UiChanger.ErrorReporter } {
    const messages: string[] = [];
    return { messages, report: (message) => messages.push(message) };
  }

  test("start enables the layout when the saved setting is ON", async () => {
    const layout = new RecordingLayout();
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", layout, new UiChanger.InMemorySiteSettingsStore());

    await lifecycle.start();
    assert.deepEqual(layout.calls, ["enable"]);
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "chatgpt", enabled: true, status: "applied" });
  });

  test("start keeps the standard layout when the saved setting is OFF", async () => {
    const layout = new RecordingLayout();
    const store = new UiChanger.InMemorySiteSettingsStore({ gemini: false });
    const lifecycle = new UiChanger.SiteLifecycle("gemini", layout, store);

    await lifecycle.start();
    assert.deepEqual(layout.calls, []);
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "gemini", enabled: false, status: "unavailable" });
  });

  test("setting changes switch the layout without reloading and ignore repeated values", async () => {
    const layout = new RecordingLayout();
    const store = new UiChanger.InMemorySiteSettingsStore();
    const lifecycle = new UiChanger.SiteLifecycle("x", layout, store);
    await lifecycle.start();

    await store.saveEnabled("x", false);
    await store.saveEnabled("x", false);
    await store.saveEnabled("x", true);
    await store.saveEnabled("gemini", false);
    assert.deepEqual(layout.calls, ["enable", "disable", "enable"]);
    assert.equal(lifecycle.getSnapshot().enabled, true);
  });

  test("start twice subscribes and enables only once", async () => {
    const layout = new RecordingLayout();
    const store = new UiChanger.InMemorySiteSettingsStore();
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", layout, store);

    await Promise.all([lifecycle.start(), lifecycle.start()]);
    await lifecycle.start();
    assert.equal(store.listenerCount("chatgpt"), 1);
    assert.deepEqual(layout.calls, ["enable"]);
  });

  test("stop unsubscribes, disables once, and ignores later changes", async () => {
    const layout = new RecordingLayout();
    const store = new UiChanger.InMemorySiteSettingsStore();
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", layout, store);
    await lifecycle.start();

    lifecycle.stop();
    lifecycle.stop();
    await store.saveEnabled("chatgpt", false);
    await store.saveEnabled("chatgpt", true);
    assert.equal(store.listenerCount("chatgpt"), 0);
    assert.deepEqual(layout.calls, ["enable", "disable"]);
    assert.equal(lifecycle.getSnapshot().enabled, false);
  });

  test("a change received while loading wins over the older loaded value", async () => {
    const layout = new RecordingLayout();
    const store = new DeferredLoadStore();
    const lifecycle = new UiChanger.SiteLifecycle("gemini", layout, store);

    const started = lifecycle.start();
    await store.saveEnabled("gemini", false);
    await store.saveEnabled("gemini", true);
    store.finishLoad(false);
    await started;
    assert.deepEqual(layout.calls, ["enable"]);
    assert.equal(lifecycle.getSnapshot().enabled, true);
  });

  test("stop still restores the standard layout when unsubscribing fails", async () => {
    const layout = new RecordingLayout();
    const store = new UiChanger.InMemorySiteSettingsStore();
    // 拡張との接続が切れた後のchrome.storage.onChanged.removeListenerの失敗を再現する。
    store.subscribeEnabled = () => () => {
      throw new Error("Extension context invalidated.");
    };
    const errors = createErrorLog();
    const lifecycle = new UiChanger.SiteLifecycle("x", layout, store, errors.report);
    await lifecycle.start();

    lifecycle.stop();
    lifecycle.stop();
    assert.deepEqual(layout.calls, ["enable", "disable"]);
    assert.equal(errors.messages.length, 1);
    assert.equal(lifecycle.getSnapshot().enabled, false);
  });

  test("a load that finishes after stop does not enable the layout", async () => {
    const layout = new RecordingLayout();
    const store = new DeferredLoadStore();
    const lifecycle = new UiChanger.SiteLifecycle("x", layout, store);

    const started = lifecycle.start();
    lifecycle.stop();
    store.finishLoad(true);
    await started;
    assert.deepEqual(layout.calls, []);
  });

  test("a load failure keeps the standard layout, is reported, and later changes still apply", async () => {
    const layout = new RecordingLayout();
    const store = new DeferredLoadStore();
    const errors = createErrorLog();
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", layout, store, errors.report);

    const started = lifecycle.start();
    store.failLoad(new Error("Extension context invalidated."));
    await started;
    assert.deepEqual(layout.calls, []);
    assert.equal(errors.messages.length, 1);
    assert.equal(lifecycle.getSnapshot().enabled, false);

    await store.saveEnabled("chatgpt", true);
    assert.deepEqual(layout.calls, ["enable"]);
  });

  test("a failing enable is reported, cleaned up with disable, and retried on the next ON", async () => {
    const layout = new RecordingLayout();
    layout.failEnable = true;
    const store = new UiChanger.InMemorySiteSettingsStore();
    const errors = createErrorLog();
    const lifecycle = new UiChanger.SiteLifecycle("x", layout, store, errors.report);

    await lifecycle.start();
    assert.deepEqual(layout.calls, ["enable", "disable"]);
    assert.equal(errors.messages.length, 1);
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "x", enabled: true, status: "unavailable" });

    layout.failEnable = false;
    await store.saveEnabled("x", false);
    await store.saveEnabled("x", true);
    assert.deepEqual(layout.calls, ["enable", "disable", "enable"]);
    assert.equal(lifecycle.getSnapshot().status, "applied");
  });

  test("getSnapshot reports unavailable when the layout status cannot be read", async () => {
    const layout = new RecordingLayout();
    layout.failStatus = true;
    const errors = createErrorLog();
    const lifecycle = new UiChanger.SiteLifecycle(
      "gemini",
      layout,
      new UiChanger.InMemorySiteSettingsStore(),
      errors.report,
    );

    await lifecycle.start();
    assert.equal(lifecycle.getSnapshot().status, "unavailable");
    assert.equal(errors.messages.length, 1);
  });

  test("getSnapshot returns the status reported by the layout while enabled", async () => {
    const layout = new RecordingLayout();
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", layout, new UiChanger.InMemorySiteSettingsStore());
    await lifecycle.start();

    layout.status = "compact";
    assert.equal(lifecycle.getSnapshot().status, "compact");
  });
}
