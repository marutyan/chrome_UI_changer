namespace ChatGptLayoutTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const {
    h,
    asDocument,
    serialize,
    findExtensionTraces,
    createConversationDocument,
    createNewChatDocument,
    createTurn,
    FakeFrames,
    FakeMutationWatcher,
    FakeResizeWatcher,
  } = ChatGptTestDom;
  const { ChatGptLayout, ClassTagger, LayoutStyleWriter, findConversationMain } = UiChanger.ChatGpt;

  // ChatGptLayoutへ渡す画面。会話画面と新規チャット画面のどちらも使う。
  type LayoutPage = Pick<ChatGptTestDom.ConversationParts, "document" | "html" | "main">;

  // ChatGptLayoutと、テストから操作する偽の部品一式。
  interface Harness {
    readonly layout: UiChanger.ChatGpt.ChatGptLayout;
    readonly parts: LayoutPage;
    readonly frames: ChatGptTestDom.FakeFrames;
    readonly mutations: ChatGptTestDom.FakeMutationWatcher;
    readonly resizes: ChatGptTestDom.FakeResizeWatcher;
    // 付与前のDOM全体の文字列。OFF後の一致を比べる。
    readonly original: string;
  }

  // 会話画面の偽DOMとChatGptLayoutを結線する。mainの幅はmainWidthPx（px）にする。
  function createHarness(parts: LayoutPage, mainWidthPx = 1340): Harness {
    parts.main.clientWidth = mainWidthPx;
    const frames = new FakeFrames();
    const watchers: { mutations?: ChatGptTestDom.FakeMutationWatcher; resizes?: ChatGptTestDom.FakeResizeWatcher } = {};
    const original = serialize(parts.html);
    const layout = new ChatGptLayout({
      findMain: () => findConversationMain(asDocument(parts.document)),
      measureMainWidth: (main) => (main as unknown as ChatGptTestDom.FakeElement).clientWidth,
      tagger: new ClassTagger(),
      style: new LayoutStyleWriter(parts.html as unknown as HTMLElement),
      frames,
      createMutationWatcher: (onChange) => (watchers.mutations = new FakeMutationWatcher(onChange)),
      createResizeWatcher: (onResize) => (watchers.resizes = new FakeResizeWatcher(onResize)),
    });
    return { layout, parts, frames, mutations: watchers.mutations!, resizes: watchers.resizes!, original };
  }

  // 実画面と同じ入れ子のコードブロックを作る。
  function codeBlock(): ChatGptTestDom.FakeElement {
    return h("div", {}, h("div", { "data-markdown-copy": "", "data-theme": "dark" }, h("div", { class: "overflow-auto" }, h("code"))));
  }

  // 段落、見出し、コードブロックを持つassistantの回答と、userの発言からなる会話画面を作る。markdownは本文の入れ物。
  function createConversation(): { parts: ChatGptTestDom.ConversationParts; markdown: ChatGptTestDom.FakeElement } {
    const assistant = createTurn("assistant", 2, h("p"), h("h2"), codeBlock());
    const parts = createConversationDocument(createTurn("user", 1, h("div")).turn, assistant.turn);
    return { parts, markdown: assistant.content };
  }

  // 拡張が付けた印がDOMに1つも残っていないことを確かめる。
  function assertNoTraces(harness: Harness): void {
    assert.deepEqual(findExtensionTraces(harness.parts.html), []);
    assert.equal(serialize(harness.parts.html), harness.original);
  }

  test("enable tags the conversation, writes the metrics and starts watching", () => {
    const { parts, markdown } = createConversation();
    const harness = createHarness(parts);

    harness.layout.enable();

    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(parts.html.getAttribute("data-uic-chatgpt-layout"), "wide");
    assert.equal(parts.html.style.getPropertyValue("--uic-chatgpt-canvas-width"), "1273px");
    assert.equal(parts.html.style.getPropertyValue("--uic-chatgpt-text-width"), "1200px");
    assert.equal(parts.column.getAttribute("class"), "mx-auto w-full max-w-(--thread-body-max-width) px-toolbar uic-chatgpt-thread");
    assert.equal(parts.composerFrame.classList.contains("uic-chatgpt-composer-frame"), true);
    assert.equal(markdown.children[0]?.hasAttribute("class"), false);
    assert.equal(markdown.children[2]?.getAttribute("class"), "uic-chatgpt-wide-block");
    assert.equal(harness.mutations.active, true);
    assert.equal(harness.resizes.target, parts.main);
  });

  test("disable removes every class, attribute, inline style and watcher", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();
    harness.mutations.notify();

    harness.layout.disable();

    assertNoTraces(harness);
    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.equal(harness.mutations.active, false);
    assert.equal(harness.resizes.target, null);
    assert.equal(harness.frames.pending.size, 0);
  });

  test("rapid ON/OFF through the shared lifecycle leaves one watcher and no stale frame", async () => {
    const { parts } = createConversation();
    const harness = createHarness(parts);
    const store = new UiChanger.InMemorySiteSettingsStore();
    const errors: unknown[] = [];
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", harness.layout, store, (_message, error) => errors.push(error));
    await lifecycle.start();

    for (let index = 0; index < 50; index++) {
      await store.saveEnabled("chatgpt", index % 2 === 1);
      harness.mutations.notify();
      harness.resizes.notify();
    }
    // index 49はtrueのため、最後にOFFへ戻す。
    await store.saveEnabled("chatgpt", false);

    assert.deepEqual(errors, []);
    assert.equal(harness.mutations.active, false);
    assert.equal(harness.mutations.starts, harness.mutations.stops);
    assert.equal(harness.frames.pending.size, 0);
    harness.frames.runFrame();
    assertNoTraces(harness);

    await store.saveEnabled("chatgpt", true);
    assert.equal(harness.mutations.active, true);
    assert.equal(harness.mutations.starts, harness.mutations.stops + 1);
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "chatgpt", enabled: true, status: "applied" });
    lifecycle.stop();
    assertNoTraces(harness);
  });

  test("many DOM changes in one frame are applied once on the next frame", () => {
    const { parts, markdown } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();

    // ストリーミング中の回答へブロックが追加され続ける状態を再現する。
    const streamedParagraph = h("p");
    const streamedCode = codeBlock();
    markdown.append(streamedParagraph);
    harness.mutations.notify();
    markdown.append(streamedCode);
    harness.mutations.notify();

    assert.equal(harness.frames.pending.size, 1);
    assert.equal(streamedCode.hasAttribute("class"), false);
    harness.frames.runFrame();
    assert.equal(streamedCode.getAttribute("class"), "uic-chatgpt-wide-block");
    assert.equal(streamedParagraph.hasAttribute("class"), false);
  });

  test("a frame queued before disable does not re-apply the layout", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();
    harness.mutations.notify();

    harness.layout.disable();
    harness.frames.runFrame();
    harness.mutations.notify();
    harness.resizes.notify();

    assert.equal(harness.frames.pending.size, 0);
    assertNoTraces(harness);
  });

  test("SPA navigation to another conversation cleans the old turns and tags the new ones", () => {
    const { parts, markdown } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();
    const oldTurns = [...parts.turns.children];

    const nextCode = codeBlock();
    parts.turns.replaceChildren(createTurn("assistant", 1, h("p"), nextCode).turn);
    harness.mutations.notify();
    harness.frames.runFrame();

    for (const turn of oldTurns) {
      assert.deepEqual(findExtensionTraces(turn), []);
    }
    assert.deepEqual(findExtensionTraces(markdown), []);
    assert.equal(nextCode.getAttribute("class"), "uic-chatgpt-wide-block");
    assert.equal(parts.column.classList.contains("uic-chatgpt-thread"), true);
    assert.equal(harness.layout.getStatus(), "applied");
  });

  test("SPA navigation to a non-conversation page removes everything and comes back", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();
    const conversation = [...parts.main.children];

    parts.main.replaceChildren(h("div", { id: "gpts-page" }, h("form", { role: "search" }, h("input", { type: "search" }))));
    harness.mutations.notify();
    harness.frames.runFrame();

    assert.equal(harness.layout.getStatus(), "unavailable");
    assert.deepEqual(findExtensionTraces(parts.html), []);
    for (const element of conversation) {
      assert.deepEqual(findExtensionTraces(element), []);
    }
    assert.equal(parts.html.hasAttribute("style"), false);
    assert.equal(harness.resizes.target, null);
    assert.equal(harness.mutations.active, true);

    parts.main.replaceChildren(...conversation);
    harness.mutations.notify();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(harness.resizes.target, parts.main);
  });

  test("a replaced main element moves the resize watcher to the new main", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();
    const oldMain = parts.main;
    const body = oldMain.parentElement!;

    const newMain = h("main", { id: "main" }, ...oldMain.children);
    newMain.clientWidth = 1600;
    oldMain.remove();
    body.append(newMain);
    harness.mutations.notify();
    harness.frames.runFrame();

    assert.equal(harness.resizes.target, newMain);
    assert.deepEqual(findExtensionTraces(oldMain), []);
    assert.equal(parts.html.style.getPropertyValue("--uic-chatgpt-text-width"), "1280px");
  });

  test("resizing follows the sidebar and window width across the compact boundary", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts, 1340);
    harness.layout.enable();

    for (const [width, mode, status] of [
      [959, "compact", "compact"],
      [960, "wide", "applied"],
      [959.5, "compact", "compact"],
      [1600, "wide", "applied"],
    ] as const) {
      parts.main.clientWidth = width;
      harness.resizes.notify();
      assert.equal(parts.html.getAttribute("data-uic-chatgpt-layout"), mode, `width ${width}`);
      assert.equal(harness.layout.getStatus(), status, `width ${width}`);
    }
    assert.equal(parts.html.style.getPropertyValue("--uic-chatgpt-text-width"), "1280px");
    // サイズ変化は同じフレーム内で反映し、再計算を予約しない。
    assert.equal(harness.frames.pending.size, 0);
  });

  test("repeated notifications at the same width do not rewrite the page", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts, 960);
    harness.layout.enable();
    const settled = serialize(parts.html);

    for (let index = 0; index < 10; index++) {
      harness.resizes.notify();
      harness.mutations.notify();
      harness.frames.runFrame();
    }

    assert.equal(serialize(parts.html), settled);
  });

  test("a hidden main with zero width is compact and never writes NaN", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts, 0);

    harness.layout.enable();

    assert.equal(harness.layout.getStatus(), "compact");
    assert.equal(parts.html.getAttribute("data-uic-chatgpt-layout"), "compact");
    assert.equal(parts.html.style.getPropertyValue("--uic-chatgpt-canvas-width"), "0px");
    assert.equal(/NaN|Infinity/.test(serialize(parts.html)), false);
  });

  test("a resize reported for a detached main does not flash the compact layout", () => {
    const { parts } = createConversation();
    const harness = createHarness(parts);
    harness.layout.enable();

    parts.main.remove();
    parts.main.clientWidth = 0;
    harness.resizes.notify();

    assert.equal(parts.html.getAttribute("data-uic-chatgpt-layout"), "wide");
    assert.equal(harness.frames.pending.size, 1);
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "unavailable");
  });

  test("the new chat screen stays untouched and the first message applies the layout", () => {
    const newChat = createNewChatDocument();
    const harness = createHarness(newChat);
    harness.layout.enable();
    assert.equal(harness.layout.getStatus(), "unavailable");
    assertNoTraces(harness);

    // 最初の送信で、Reactがmainの中身を会話画面へ描き替える。
    const conversation = createConversationDocument(createTurn("user", 1, h("div")).turn);
    newChat.main.replaceChildren(...conversation.main.children);
    harness.mutations.notify();
    harness.frames.runFrame();

    assert.equal(harness.layout.getStatus(), "applied");
    assert.equal(conversation.column.classList.contains("uic-chatgpt-thread"), true);
    assert.equal(conversation.composerFrame.classList.contains("uic-chatgpt-composer-frame"), true);
  });

  test("enable on a page without a conversation leaves the DOM untouched until one appears", () => {
    const parts = createConversationDocument();
    const thread = parts.main.children[0]!;
    thread.remove();
    const harness = createHarness(parts);

    harness.layout.enable();

    assert.equal(harness.layout.getStatus(), "unavailable");
    assertNoTraces(harness);

    parts.main.append(thread);
    harness.mutations.notify();
    harness.frames.runFrame();
    assert.equal(harness.layout.getStatus(), "applied");
  });

  test("the shared lifecycle reports applied and compact from getStatus", async () => {
    const { parts } = createConversation();
    const harness = createHarness(parts, 1340);
    const lifecycle = new UiChanger.SiteLifecycle("chatgpt", harness.layout, new UiChanger.InMemorySiteSettingsStore());
    await lifecycle.start();
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "chatgpt", enabled: true, status: "applied" });

    parts.main.clientWidth = 900;
    harness.resizes.notify();
    assert.deepEqual(lifecycle.getSnapshot(), { siteId: "chatgpt", enabled: true, status: "compact" });

    lifecycle.stop();
    assertNoTraces(harness);
  });
}
