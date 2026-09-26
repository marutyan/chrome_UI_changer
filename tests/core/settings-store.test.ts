namespace SettingsStoreTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  // chrome.storageの偽物。localの値をMapで持ち、変更通知をlistenerへ直接届ける。
  class FakeStorage implements UiChangerStorageApi {
    readonly values = new Map<string, unknown>();
    readonly listeners = new Set<UiChangerStorageChangeListener>();
    getError: Error | null = null;

    readonly local: UiChangerStorageArea = {
      get: async (defaults) => {
        if (this.getError !== null) {
          throw this.getError;
        }
        const result: Record<string, unknown> = {};
        for (const [key, fallback] of Object.entries(defaults)) {
          result[key] = this.values.has(key) ? this.values.get(key) : fallback;
        }
        return result;
      },
      set: async (values) => {
        for (const [key, value] of Object.entries(values)) {
          this.values.set(key, value);
        }
      },
    };

    readonly onChanged: UiChangerStorageChangeEvent = {
      addListener: (listener) => {
        this.listeners.add(listener);
      },
      removeListener: (listener) => {
        this.listeners.delete(listener);
      },
    };

    emit(changes: Record<string, UiChangerStorageChange>, areaName: string): void {
      for (const listener of this.listeners) {
        listener(changes, areaName);
      }
    }
  }

  test("siteEnabledStorageKey separates keys per site", () => {
    assert.deepEqual(
      UiChanger.SITE_DEFINITIONS.map((site) => UiChanger.siteEnabledStorageKey(site.id)),
      ["layoutEnabled.chatgpt", "layoutEnabled.gemini", "layoutEnabled.x"],
    );
  });

  test("normalizeEnabled keeps booleans and falls back to ON", () => {
    assert.equal(UiChanger.normalizeEnabled(false), false);
    assert.equal(UiChanger.normalizeEnabled(true), true);
    for (const invalid of [undefined, null, "false", 0, {}]) {
      assert.equal(UiChanger.normalizeEnabled(invalid), true);
    }
  });

  test("ChromeStorageSiteSettingsStore loads the default, saved, and invalid values per site", async () => {
    const storage = new FakeStorage();
    const store = new UiChanger.ChromeStorageSiteSettingsStore(storage);

    assert.equal(await store.loadEnabled("chatgpt"), true);
    storage.values.set("layoutEnabled.chatgpt", false);
    assert.equal(await store.loadEnabled("chatgpt"), false);
    assert.equal(await store.loadEnabled("gemini"), true);
    storage.values.set("layoutEnabled.x", "false");
    assert.equal(await store.loadEnabled("x"), true);
  });

  test("ChromeStorageSiteSettingsStore saves under the site key only", async () => {
    const storage = new FakeStorage();
    const store = new UiChanger.ChromeStorageSiteSettingsStore(storage);

    await store.saveEnabled("gemini", false);
    assert.deepEqual([...storage.values], [["layoutEnabled.gemini", false]]);
  });

  test("ChromeStorageSiteSettingsStore passes load failures to the caller", async () => {
    const storage = new FakeStorage();
    storage.getError = new Error("Extension context invalidated.");
    const store = new UiChanger.ChromeStorageSiteSettingsStore(storage);

    await assert.rejects(store.loadEnabled("chatgpt"));
  });

  test("ChromeStorageSiteSettingsStore notifies only local changes of the subscribed site", () => {
    const storage = new FakeStorage();
    const store = new UiChanger.ChromeStorageSiteSettingsStore(storage);
    const received: boolean[] = [];
    store.subscribeEnabled("x", (enabled) => received.push(enabled));

    storage.emit({ "layoutEnabled.x": { newValue: false } }, "sync");
    storage.emit({ "layoutEnabled.chatgpt": { newValue: false } }, "local");
    storage.emit({ enabled: { newValue: false } }, "local");
    assert.deepEqual(received, []);

    storage.emit({ "layoutEnabled.x": { oldValue: true, newValue: false } }, "local");
    // キーが削除されたときは既定値のONへ戻る。
    storage.emit({ "layoutEnabled.x": { oldValue: false } }, "local");
    assert.deepEqual(received, [false, true]);
  });

  test("ChromeStorageSiteSettingsStore unsubscribe removes the storage listener", () => {
    const storage = new FakeStorage();
    const store = new UiChanger.ChromeStorageSiteSettingsStore(storage);
    const unsubscribe = store.subscribeEnabled("chatgpt", () => {});

    assert.equal(storage.listeners.size, 1);
    unsubscribe();
    assert.equal(storage.listeners.size, 0);
  });

  test("InMemorySiteSettingsStore notifies subscribers only when the value changes", async () => {
    const store = new UiChanger.InMemorySiteSettingsStore({ chatgpt: false });
    const received: boolean[] = [];
    const unsubscribe = store.subscribeEnabled("chatgpt", (enabled) => received.push(enabled));

    assert.equal(await store.loadEnabled("chatgpt"), false);
    assert.equal(await store.loadEnabled("gemini"), true);
    await store.saveEnabled("chatgpt", false);
    await store.saveEnabled("chatgpt", true);
    await store.saveEnabled("gemini", false);
    assert.deepEqual(received, [true]);

    unsubscribe();
    assert.equal(store.listenerCount("chatgpt"), 0);
    await store.saveEnabled("chatgpt", false);
    assert.deepEqual(received, [true]);
  });
}
