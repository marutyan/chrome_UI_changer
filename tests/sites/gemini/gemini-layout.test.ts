namespace GeminiLayoutTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { el, rolesOf, required, findExtensionMarks, buildConversationDocument } = GeminiFakeDom;
  const Gemini = UiChanger.Gemini;

  // requestAnimationFrameの偽物。予約を保持し、テストから1フレームずつ進める。
  class FakeFrames implements UiChanger.AnimationFrameApi {
    private nextHandle = 1;
    readonly pending = new Map<number, () => void>();

    requestAnimationFrame(callback: () => void): number {
      const handle = this.nextHandle++;
      this.pending.set(handle, callback);
      return handle;
    }

    cancelAnimationFrame(handle: number): void {
      this.pending.delete(handle);
    }

    runFrame(): void {
      const callbacks = [...this.pending.values()];
      this.pending.clear();
      for (const callback of callbacks) callback();
    }
  }

  // MutationObserverとResizeObserverの偽物。接続中のものだけを数え、テストから通知を送る。
  class FakeObservers<Callback> {
    readonly created: Array<{ callback: Callback; targets: unknown[]; connected: boolean }> = [];

    create(callback: Callback): { observe(target: unknown): void; disconnect(): void } {
      const entry = { callback, targets: [] as unknown[], connected: false };
      this.created.push(entry);
      return {
        observe: (target) => {
          entry.targets.push(target);
          entry.connected = true;
        },
        disconnect: () => {
          entry.connected = false;
        },
      };
    }

    connected(): Array<{ callback: Callback; targets: unknown[] }> {
      return this.created.filter((entry) => entry.connected);
    }
  }

  // 1つのMutationRecordの偽物。Elementの追加だけ、またはテキストだけの変更を表す。
  function mutationRecord(kind: "element" | "text"): MutationRecord {
    const nodes = [{ nodeType: kind === "element" ? 1 : 3 }] as unknown as NodeList;
    return { addedNodes: nodes, removedNodes: [] as unknown as NodeList } as unknown as MutationRecord;
  }

  // テストで操作する一式。
  interface Harness {
    page: ReturnType<typeof buildConversationDocument>;
    layout: UiChanger.Gemini.GeminiLayout;
    frames: FakeFrames;
    mutations: FakeObservers<MutationCallback>;
    resizes: FakeObservers<ResizeObserverCallback>;
    reports: unknown[];
    emitMutation(kind?: "element" | "text"): void;
    emitResize(): void;
  }

  // 1920pxの画面で、サイドバー72pxを除いた1848pxの会話の列を持つ会話画面を用意する。
  function createHarness(page = buildConversationDocument()): Harness {
    const frames = new FakeFrames();
    const mutations = new FakeObservers<MutationCallback>();
    const resizes = new FakeObservers<ResizeObserverCallback>();
    const reports: unknown[] = [];
    page.main.clientWidth = 1920;
    page.chatWindow.clientWidth = 1848;
    const inputContainer = page.composer.parentElement;
    if (inputContainer !== null) {
      inputContainer.rect = { left: 72, width: 1848 };
      inputContainer.clientWidth = 1848;
    }
    page.paragraph.rect = { left: 208, width: 1400 };

    const layout = new Gemini.GeminiLayout({
      root: page.document as unknown as ParentNode,
      styleTarget: page.document.documentElement,
      geometry: Gemini.DOCUMENT_LAYOUT_GEOMETRY,
      frames,
      mutationEnvironment: {
        createObserver: (callback) => mutations.create(callback),
        getRoot: () => page.document.body as unknown as Node,
      },
      createResizeObserver: (callback) => resizes.create(callback),
      reportError: (_message, error) => reports.push(error),
    });
    return {
      page,
      layout,
      frames,
      mutations,
      resizes,
      reports,
      emitMutation: (kind = "element") => {
        for (const observer of mutations.connected()) {
          observer.callback([mutationRecord(kind)], {} as MutationObserver);
        }
      },
      emitResize: () => {
        for (const observer of resizes.connected()) {
          observer.callback([], {} as ResizeObserver);
        }
      },
    };
  }

  test("enable tags the conversation, writes the metrics, and starts one watcher of each kind", () => {
    const { page, layout, mutations, resizes } = createHarness();
    layout.enable();

    assert.equal(layout.getStatus(), "applied");
    const html = page.document.documentElement;
    assert.equal(html.getAttribute("data-uic-gemini-enabled"), "true");
    assert.equal(html.getAttribute("data-uic-gemini-layout"), "wide");
    assert.equal(html.style.getPropertyValue("--uic-gemini-gutter"), "46.2px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-text-width"), "1400px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-canvas-width"), "1680px");
    assert.equal(html.getAttribute("data-uic-gemini-composer"), "aligned");
    assert.equal(html.style.getPropertyValue("--uic-gemini-composer-inset"), "136px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-composer-width"), "1400px");
    assert.deepEqual(rolesOf(page.paragraph), ["text-block"]);
    assert.deepEqual(rolesOf(page.codeBlock), ["wide-block"]);
    assert.deepEqual(rolesOf(page.composer), ["composer"]);

    assert.equal(mutations.connected().length, 1);
    assert.deepEqual(mutations.connected()[0]?.targets, [page.document.body]);
    assert.equal(resizes.connected().length, 1);
    assert.deepEqual(resizes.connected()[0]?.targets, [page.chatWindow]);
  });

  test("disable leaves no attribute, role, variable, style attribute, watcher, or pending frame", () => {
    const harness = createHarness();
    harness.layout.enable();
    harness.emitMutation();
    assert.equal(harness.frames.pending.size, 1);

    harness.layout.disable();
    assert.deepEqual(findExtensionMarks(harness.page.document), []);
    assert.equal(harness.mutations.connected().length, 0);
    assert.equal(harness.resizes.connected().length, 0);
    assert.equal(harness.frames.pending.size, 0);
    assert.equal(harness.layout.getStatus(), "unavailable");
  });

  test("a watcher callback delivered after disable does not schedule or write anything", () => {
    const harness = createHarness();
    harness.layout.enable();
    const staleCallback = harness.mutations.created[0]?.callback;
    harness.layout.disable();
    staleCallback?.([mutationRecord("element")], {} as MutationObserver);
    harness.resizes.created[0]?.callback([], {} as ResizeObserver);
    assert.equal(harness.frames.pending.size, 0);
    harness.frames.runFrame();
    assert.deepEqual(findExtensionMarks(harness.page.document), []);
  });

  test("rapid ON/OFF through the shared lifecycle never doubles watchers or leaves frames", async () => {
    const harness = createHarness();
    const store = new UiChanger.InMemorySiteSettingsStore({ gemini: true });
    const lifecycle = new UiChanger.SiteLifecycle("gemini", harness.layout, store, (_message, error) => {
      harness.reports.push(error);
    });
    await lifecycle.start();

    for (let index = 0; index < 25; index++) {
      const enabled = index % 2 === 1;
      await store.saveEnabled("gemini", enabled);
      harness.emitMutation();
      harness.emitResize();
      assert.equal(harness.mutations.connected().length, enabled ? 1 : 0, `toggle ${index}`);
      assert.ok(harness.resizes.connected().length <= (enabled ? 1 : 0), `toggle ${index}`);
      if (!enabled) {
        assert.equal(harness.frames.pending.size, 0, `toggle ${index}`);
        assert.deepEqual(findExtensionMarks(harness.page.document), [], `toggle ${index}`);
      }
      assert.ok(harness.frames.pending.size <= 1, `toggle ${index}`);
    }
    assert.deepEqual(harness.reports, []);
    // 最後はOFF（index 24は偶数）。
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "gemini", enabled: false, status: "unavailable" });

    await store.saveEnabled("gemini", true);
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "gemini", enabled: true, status: "applied" });
    lifecycle.stop();
    assert.deepEqual(findExtensionMarks(harness.page.document), []);
  });

  test("many mutations in one frame refresh once and tag a streamed response", () => {
    const harness = createHarness();
    harness.layout.enable();
    const streamed = el("p");
    const response = el(
      "model-response",
      {},
      el("message-content", {}, el("div", { class: "markdown" }, streamed, el("pre"))),
    );
    harness.page.scroller.append(el("div", { class: "conversation-container" }, response));
    harness.emitMutation();
    harness.emitMutation();
    harness.emitMutation();
    assert.equal(harness.frames.pending.size, 1);
    harness.frames.runFrame();
    assert.deepEqual(rolesOf(streamed), ["text-block"]);
    assert.deepEqual(rolesOf(response), ["turn", "turn-frame", "assistant-message"]);
  });

  test("text-only mutations do not schedule a refresh", () => {
    const harness = createHarness();
    harness.layout.enable();
    harness.emitMutation("text");
    assert.equal(harness.frames.pending.size, 0);
  });

  test("a re-rendered response without roles is tagged again on the next frame", () => {
    // Angularが応答の要素を作り直した場合。古い要素は外れ、新しい要素には目印がない。
    const harness = createHarness();
    harness.layout.enable();
    const markdown = harness.page.markdown;
    const fresh = el("p");
    harness.page.paragraph.remove();
    markdown.append(fresh);
    harness.emitMutation();
    harness.frames.runFrame();
    assert.deepEqual(rolesOf(fresh), ["text-block"]);
    assert.deepEqual(rolesOf(harness.page.paragraph), []);
  });

  test("resizing below 960px switches to compact and back to wide", () => {
    const harness = createHarness();
    harness.layout.enable();
    const html = harness.page.document.documentElement;

    harness.page.chatWindow.clientWidth = 959;
    harness.emitResize();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "compact");
    assert.equal(html.getAttribute("data-uic-gemini-layout"), "compact");
    assert.equal(html.hasAttribute("data-uic-gemini-composer"), false);

    harness.page.chatWindow.clientWidth = 1612;
    harness.emitResize();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(html.style.getPropertyValue("--uic-gemini-text-width"), "1289.6px");
    assert.equal(html.style.getPropertyValue("--uic-gemini-canvas-width"), "1531.4px");
  });

  test("the same width measured by resize and by mutation gives the same values", () => {
    // 移行元はResizeObserverのcontentRectとclientWidthの2種類の幅を使い、paddingがあると値が交互に変わっていた。
    const harness = createHarness();
    harness.layout.enable();
    const html = harness.page.document.documentElement;
    const writes = html.attributeWrites + html.style.writes;
    for (let index = 0; index < 5; index++) {
      harness.emitResize();
      harness.frames.runFrame();
      harness.emitMutation();
      harness.frames.runFrame();
    }
    assert.equal(html.attributeWrites + html.style.writes, writes);
  });

  test("a hidden column writes no zero-sized values and recovers when shown", () => {
    const harness = createHarness();
    harness.page.chatWindow.clientWidth = 0;
    harness.page.main.clientWidth = 0;
    harness.layout.enable();
    const html = harness.page.document.documentElement;
    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.deepEqual(html.attributeNames(), []);
    assert.deepEqual(harness.resizes.connected()[0]?.targets, [harness.page.chatWindow]);

    harness.page.chatWindow.clientWidth = 1848;
    harness.emitResize();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "applied");
  });

  test("a column without its own box is measured through the main region", () => {
    // chat-windowがdisplay: contentsなどで幅を持たない場合。
    const harness = createHarness();
    harness.page.chatWindow.clientWidth = 0;
    harness.page.main.clientWidth = 1000;
    harness.layout.enable();
    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(harness.page.document.documentElement.style.getPropertyValue("--uic-gemini-canvas-width"), "950px");
    assert.deepEqual(harness.resizes.connected()[0]?.targets, [harness.page.main]);
  });

  test("an SPA transition to a non-conversation page removes everything but keeps watching", () => {
    const harness = createHarness();
    harness.layout.enable();
    const content = required(harness.page.chatWindow.parentElement);
    harness.page.chatWindow.remove();
    content.append(el("div", { class: "gems-manager" }, el("form", {}, el("textarea"))));
    harness.emitMutation();
    harness.frames.runFrame();

    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.deepEqual(findExtensionMarks(harness.page.document), []);
    assert.equal(harness.resizes.connected().length, 0);
    assert.equal(harness.mutations.connected().length, 1);

    content.children[0]?.remove();
    content.append(harness.page.chatWindow);
    harness.emitMutation();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "applied");
    assert.deepEqual(rolesOf(harness.page.paragraph), ["text-block"]);
  });

  test("enable on a page that is not a conversation leaves the DOM untouched", () => {
    const document = new GeminiFakeDom.FakeDocument();
    document.body.append(el("main", {}, el("h1"), el("form", {}, el("textarea"))));
    const page = { ...buildConversationDocument(), document };
    const harness = createHarness(page);
    harness.layout.enable();
    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.deepEqual(findExtensionMarks(document), []);
  });

  test("calling enable twice keeps a single watcher of each kind", () => {
    const harness = createHarness();
    harness.layout.enable();
    harness.layout.enable();
    assert.equal(harness.mutations.connected().length, 1);
    assert.equal(harness.resizes.connected().length, 1);
  });

  test("an exception during a frame refresh is reported, not thrown, and the next change retries", () => {
    const harness = createHarness();
    harness.layout.enable();
    const failure = new Error("layout read failed");
    const original = harness.page.chatWindow.clientWidth;
    Object.defineProperty(harness.page.chatWindow, "clientWidth", {
      configurable: true,
      get: () => {
        throw failure;
      },
    });
    harness.emitMutation();
    harness.frames.runFrame();
    assert.deepEqual(harness.reports, [failure]);

    Object.defineProperty(harness.page.chatWindow, "clientWidth", { configurable: true, value: original, writable: true });
    harness.emitMutation();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "applied");
  });
}
