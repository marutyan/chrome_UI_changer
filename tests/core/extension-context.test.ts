namespace ExtensionContextTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  // 接続状態、イベント、timerをテストから操作できるExtensionContextWatcherの入口。
  class FakeContextEnvironment implements UiChanger.ExtensionContextEnvironment {
    valid = true;
    probeCount = 0;
    readonly listeners = new Map<string, Set<() => void>>();
    readonly intervals = new Map<number, { callback: () => void; delayMs: number }>();
    private nextHandle = 1;

    isContextValid(): boolean {
      this.probeCount++;
      return this.valid;
    }

    readonly events = {
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject | null): void => {
        const set = this.listeners.get(type) ?? new Set<() => void>();
        set.add(listener as () => void);
        this.listeners.set(type, set);
      },
      removeEventListener: (type: string, listener: EventListenerOrEventListenerObject | null): void => {
        this.listeners.get(type)?.delete(listener as () => void);
      },
    };

    readonly timers = {
      setInterval: (callback: () => void, delayMs: number): number => {
        const handle = this.nextHandle++;
        this.intervals.set(handle, { callback, delayMs });
        return handle;
      },
      clearInterval: (handle: number): void => {
        this.intervals.delete(handle);
      },
    };

    // 登録されたlistenerへイベントを届ける。
    dispatch(type: string): void {
      for (const listener of [...(this.listeners.get(type) ?? [])]) {
        listener();
      }
    }

    // 登録中の定期確認を1回ずつ進める。
    tick(): void {
      for (const { callback } of [...this.intervals.values()]) {
        callback();
      }
    }

    listenerCount(): number {
      return [...this.listeners.values()].reduce((total, set) => total + set.size, 0);
    }
  }

  // 呼び出しを記録するSiteLayoutの偽物。
  class RecordingLayout implements UiChanger.SiteLayout {
    readonly calls: string[] = [];
    enable(): void {
      this.calls.push("enable");
    }
    disable(): void {
      this.calls.push("disable");
    }
    getStatus(): UiChanger.LayoutStatus {
      return "applied";
    }
  }

  test("start registers the page events and a periodic check at the documented interval", () => {
    const environment = new FakeContextEnvironment();
    const watcher = new UiChanger.ExtensionContextWatcher(() => {}, environment);

    watcher.start();
    watcher.start();
    assert.deepEqual([...environment.listeners.keys()].sort(), ["focus", "pageshow", "visibilitychange"]);
    assert.equal(environment.listenerCount(), 3);
    assert.deepEqual(
      [...environment.intervals.values()].map((interval) => interval.delayMs),
      [UiChanger.EXTENSION_CONTEXT_CHECK_INTERVAL_MS],
    );
    assert.equal(watcher.isActive(), true);
  });

  test("checks while the extension is connected do nothing", () => {
    const environment = new FakeContextEnvironment();
    let invalidations = 0;
    const watcher = new UiChanger.ExtensionContextWatcher(() => invalidations++, environment);
    watcher.start();

    environment.dispatch("visibilitychange");
    environment.dispatch("focus");
    environment.tick();
    assert.equal(environment.probeCount, 3);
    assert.equal(invalidations, 0);
    assert.equal(watcher.isActive(), true);
  });

  test("a lost connection is reported once and removes every listener and timer", () => {
    const environment = new FakeContextEnvironment();
    let invalidations = 0;
    const watcher = new UiChanger.ExtensionContextWatcher(() => invalidations++, environment);
    watcher.start();

    environment.valid = false;
    environment.dispatch("pageshow");
    assert.equal(invalidations, 1);
    assert.equal(watcher.isActive(), false);
    assert.equal(environment.listenerCount(), 0);
    assert.equal(environment.intervals.size, 0);

    // 停止後に呼ばれても、接続を確かめず通知もしない。
    const probes = environment.probeCount;
    watcher.check();
    assert.equal(environment.probeCount, probes);
    assert.equal(invalidations, 1);
  });

  test("the periodic check finds a lost connection without any page event", () => {
    const environment = new FakeContextEnvironment();
    let invalidations = 0;
    new UiChanger.ExtensionContextWatcher(() => invalidations++, environment).start();

    environment.valid = false;
    environment.tick();
    environment.tick();
    assert.equal(invalidations, 1);
  });

  test("a lost connection disables the layout through the lifecycle and later changes are ignored", async () => {
    const environment = new FakeContextEnvironment();
    const layout = new RecordingLayout();
    const store = new UiChanger.InMemorySiteSettingsStore();
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", layout, store);
    // content-bootstrap.tsと同じ結線にする。
    new UiChanger.ExtensionContextWatcher(() => lifecycle.stop(), environment).start();
    await lifecycle.start();
    assert.deepEqual(layout.calls, ["enable"]);

    environment.valid = false;
    environment.dispatch("focus");
    assert.deepEqual(layout.calls, ["enable", "disable"]);
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "chatgpt", enabled: false, status: "unavailable" });

    await store.saveEnabled("chatgpt", false);
    await store.saveEnabled("chatgpt", true);
    environment.dispatch("focus");
    environment.tick();
    assert.equal(store.listenerCount("chatgpt"), 0);
    assert.deepEqual(layout.calls, ["enable", "disable"]);
  });
}
