namespace ChatGptTestDom {
  // nodeの単体テストでDOMの代わりに使う最小限の要素木。ChatGPTのselectorが使う単純なselectorだけを解釈する。
  // 解釈できないselector（子孫結合子や:scopeなど）は例外にし、実装が偽物で確かめられない書き方をしたら気づけるようにする。

  // 1つの単純selector（tag、#id、.class、属性）の判定関数。
  type SimpleMatcher = (element: FakeElement) => boolean;

  // selector文字列を解釈した結果をキャッシュする。同じselectorを何度も解析しないため。
  const compiledSelectors = new Map<string, SimpleMatcher[][]>();

  // selectorの一覧（カンマ区切り）を、複合selectorごとの判定関数の配列へ変換する。
  function compileSelectorList(selectorList: string): SimpleMatcher[][] {
    const cached = compiledSelectors.get(selectorList);
    if (cached !== undefined) {
      return cached;
    }
    const compiled = selectorList.split(",").map((selector) => compileCompound(selector.trim(), selectorList));
    compiledSelectors.set(selectorList, compiled);
    return compiled;
  }

  // 1つの複合selector（例: form[data-type="unified-composer"]）を単純selectorの判定関数へ分解する。
  function compileCompound(selector: string, whole: string): SimpleMatcher[] {
    const matchers: SimpleMatcher[] = [];
    let rest = selector;
    const tag = /^[a-zA-Z][\w-]*/.exec(rest);
    if (tag !== null) {
      const name = tag[0].toLowerCase();
      matchers.push((element) => element.localName === name);
      rest = rest.slice(tag[0].length);
    }
    while (rest.length > 0) {
      const id = /^#([\w-]+)/.exec(rest);
      const className = /^\.([\w-]+)/.exec(rest);
      const attribute = /^\[\s*([\w-]+)\s*(?:([\^*]?=)\s*"([^"]*)"\s*(i)?)?\s*\]/.exec(rest);
      if (id !== null) {
        const value = id[1]!;
        matchers.push((element) => element.getAttribute("id") === value);
        rest = rest.slice(id[0].length);
      } else if (className !== null) {
        const value = className[1]!;
        matchers.push((element) => element.classList.contains(value));
        rest = rest.slice(className[0].length);
      } else if (attribute !== null) {
        matchers.push(attributeMatcher(attribute[1]!, attribute[2], attribute[3], attribute[4] === "i"));
        rest = rest.slice(attribute[0].length);
      } else {
        throw new Error(`fake DOM does not support selector "${selector}" in "${whole}"`);
      }
    }
    if (matchers.length === 0) {
      throw new Error(`fake DOM does not support empty selector in "${whole}"`);
    }
    return matchers;
  }

  // 属性selector（[name]、[name="v"]、[name^="v"]、[name*="v" i]）の判定関数を作る。
  function attributeMatcher(
    name: string,
    operator: string | undefined,
    expected: string | undefined,
    ignoreCase: boolean,
  ): SimpleMatcher {
    return (element) => {
      const raw = element.getAttribute(name);
      if (raw === null) {
        return false;
      }
      if (operator === undefined || expected === undefined) {
        return true;
      }
      const actual = ignoreCase ? raw.toLowerCase() : raw;
      const target = ignoreCase ? expected.toLowerCase() : expected;
      if (operator === "=") {
        return actual === target;
      }
      if (operator === "^=") {
        return actual.startsWith(target);
      }
      return actual.includes(target);
    };
  }

  // classListの偽物。実際のDOMTokenListと同じく、操作のたびにclass属性を空白1つ区切りへ書き直す。
  export class FakeClassList implements Iterable<string> {
    constructor(private readonly owner: FakeElement) {}

    get length(): number {
      return this.tokens().length;
    }

    add(...names: string[]): void {
      const tokens = this.tokens();
      for (const name of names) {
        if (!tokens.includes(name)) {
          tokens.push(name);
        }
      }
      this.owner.setAttribute("class", tokens.join(" "));
    }

    remove(...names: string[]): void {
      if (!this.owner.hasAttribute("class")) {
        return;
      }
      this.owner.setAttribute("class", this.tokens().filter((token) => !names.includes(token)).join(" "));
    }

    contains(name: string): boolean {
      return this.tokens().includes(name);
    }

    [Symbol.iterator](): Iterator<string> {
      return this.tokens()[Symbol.iterator]();
    }

    // class属性を重複と空白を除いた並びにする。
    private tokens(): string[] {
      const value = this.owner.getAttribute("class");
      return value === null ? [] : [...new Set(value.split(/\s+/).filter((token) => token !== ""))];
    }
  }

  // inline styleの偽物。実際のCSSOMと同じく、変更のたびにstyle属性を"name: value;"の並びへ書き直す。
  export class FakeStyle {
    constructor(private readonly owner: FakeElement) {}

    get cssText(): string {
      return [...this.properties()].map(([name, value]) => `${name}: ${value};`).join(" ");
    }

    setProperty(name: string, value: string): void {
      const properties = this.properties();
      properties.set(name, value);
      this.write(properties);
    }

    removeProperty(name: string): string {
      const properties = this.properties();
      const previous = properties.get(name);
      if (previous === undefined) {
        return "";
      }
      properties.delete(name);
      this.write(properties);
      return previous;
    }

    getPropertyValue(name: string): string {
      return this.properties().get(name) ?? "";
    }

    // style属性を宣言の対応表として読む。
    private properties(): Map<string, string> {
      const properties = new Map<string, string>();
      for (const declaration of (this.owner.getAttribute("style") ?? "").split(";")) {
        const separator = declaration.indexOf(":");
        if (separator > 0) {
          properties.set(declaration.slice(0, separator).trim(), declaration.slice(separator + 1).trim());
        }
      }
      return properties;
    }

    private write(properties: Map<string, string>): void {
      this.owner.setAttribute(
        "style",
        [...properties].map(([name, value]) => `${name}: ${value};`).join(" "),
      );
    }
  }

  // 要素の偽物。属性は追加順を保ち、serializeで元のDOMとの一致を比べられるようにする。
  export class FakeElement {
    readonly localName: string;
    readonly children: FakeElement[] = [];
    parentElement: FakeElement | null = null;
    readonly classList = new FakeClassList(this);
    readonly style = new FakeStyle(this);
    // measureMainWidthの偽物が返す幅。
    clientWidth = 0;
    // documentの根になる要素だけtrue。isConnectedの判定に使う。
    isDocumentRoot = false;
    private readonly attributes = new Map<string, string>();

    constructor(tagName: string, attributes: Readonly<Record<string, string>> = {}) {
      this.localName = tagName.toLowerCase();
      for (const [name, value] of Object.entries(attributes)) {
        this.attributes.set(name, value);
      }
    }

    get isConnected(): boolean {
      let root: FakeElement = this;
      while (root.parentElement !== null) {
        root = root.parentElement;
      }
      return root.isDocumentRoot;
    }

    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }

    setAttribute(name: string, value: string): void {
      this.attributes.set(name, value);
    }

    removeAttribute(name: string): void {
      this.attributes.delete(name);
    }

    hasAttribute(name: string): boolean {
      return this.attributes.has(name);
    }

    attributeEntries(): Array<[string, string]> {
      return [...this.attributes];
    }

    // 子要素を末尾へ足す。別の親にある要素は移動する。
    append(...children: FakeElement[]): this {
      for (const child of children) {
        child.remove();
        child.parentElement = this;
        this.children.push(child);
      }
      return this;
    }

    // 親から外す。
    remove(): void {
      const parent = this.parentElement;
      if (parent === null) {
        return;
      }
      parent.children.splice(parent.children.indexOf(this), 1);
      this.parentElement = null;
    }

    // 子要素をすべて入れ替える。
    replaceChildren(...children: FakeElement[]): void {
      for (const child of [...this.children]) {
        child.remove();
      }
      this.append(...children);
    }

    contains(other: FakeElement | null): boolean {
      for (let current = other; current !== null; current = current.parentElement) {
        if (current === this) {
          return true;
        }
      }
      return false;
    }

    matches(selectorList: string): boolean {
      return compileSelectorList(selectorList).some((compound) => compound.every((matcher) => matcher(this)));
    }

    querySelector(selectorList: string): FakeElement | null {
      return this.querySelectorAll(selectorList)[0] ?? null;
    }

    // 子孫を文書順に返す。自分自身は含めない。
    querySelectorAll(selectorList: string): FakeElement[] {
      const found: FakeElement[] = [];
      const visit = (element: FakeElement): void => {
        for (const child of element.children) {
          if (child.matches(selectorList)) {
            found.push(child);
          }
          visit(child);
        }
      };
      visit(this);
      return found;
    }

    closest(selectorList: string): FakeElement | null {
      for (let current: FakeElement | null = this; current !== null; current = current.parentElement) {
        if (current.matches(selectorList)) {
          return current;
        }
      }
      return null;
    }
  }

  // documentの偽物。html要素を根にし、findConversationMainなどへParentNodeとして渡す。
  export class FakeDocument {
    readonly documentElement: FakeElement;

    constructor(documentElement: FakeElement) {
      this.documentElement = documentElement;
      documentElement.isDocumentRoot = true;
    }

    querySelector(selectorList: string): FakeElement | null {
      return this.querySelectorAll(selectorList)[0] ?? null;
    }

    querySelectorAll(selectorList: string): FakeElement[] {
      const root = this.documentElement;
      return root.matches(selectorList) ? [root, ...root.querySelectorAll(selectorList)] : root.querySelectorAll(selectorList);
    }
  }

  // 要素を作る。childrenには要素だけを渡す（テキストは判定に使わないため持たない）。
  export function h(
    tagName: string,
    attributes: Readonly<Record<string, string>> = {},
    ...children: FakeElement[]
  ): FakeElement {
    return new FakeElement(tagName, attributes).append(...children);
  }

  // 要素木を属性込みの文字列にする。OFF後に元のDOMと完全に一致するかを比べるために使う。
  export function serialize(element: FakeElement): string {
    const attributes = element
      .attributeEntries()
      .map(([name, value]) => ` ${name}="${value}"`)
      .join("");
    return `<${element.localName}${attributes}>${element.children.map(serialize).join("")}</${element.localName}>`;
  }

  // 要素木から、拡張が付けるclass、属性、CSS変数の名前を含む箇所を探して返す。撤去漏れの確認に使う。
  export function findExtensionTraces(element: FakeElement): string[] {
    return serialize(element).match(/[\w-]*uic-chatgpt[\w-]*/g) ?? [];
  }

  // 偽の要素を実装が受け取る型として渡す。
  export function asElement(element: FakeElement): HTMLElement {
    return element as unknown as HTMLElement;
  }

  // 偽のdocumentを実装が受け取る型として渡す。
  export function asDocument(fakeDocument: FakeDocument): Document {
    return fakeDocument as unknown as Document;
  }

  // ChatGPTの会話画面の要素木を作るための部品。2026年9月の実DOMと同じ属性と入れ子の順にする（display: contentsの段は省く）。
  export interface ConversationParts {
    readonly document: FakeDocument;
    readonly html: FakeElement;
    readonly main: FakeElement;
    // ターンを並べる会話列（[data-thread-user-message-navigation-content]）。
    readonly column: FakeElement;
    // ターンを直接入れる要素。SPA遷移の再現で中身を入れ替える。
    readonly turns: FakeElement;
    // 入力欄を含む下部の外枠（[data-pip-obstacle="thread-footer"]）。
    readonly composerFrame: FakeElement;
    readonly composer: FakeElement;
  }

  // 1ターン分の要素を作る。userならcontentを吹き出しの中へ、assistantなら本文の入れ物の直下へ入れる。
  // 返り値のcontentはその入れ物（userは吹き出し、assistantは[data-markdown-text-style]の要素）。
  export function createTurn(
    role: "assistant" | "user",
    index: number,
    ...content: FakeElement[]
  ): { turn: FakeElement; content: FakeElement } {
    const unitKey = `turn-${index}:0:${role}`;
    let contentElement: FakeElement;
    let unit: FakeElement;
    if (role === "user") {
      contentElement = h("div", { "data-user-message-bubble": "true", class: "max-w-(--user-chat-width)" }, ...content);
      unit = h("div", { class: "block" },
        h("h4", { class: "sr-only" }),
        h("div", { "data-chatgpt-search-unit-key": unitKey, class: "flex flex-col items-end" },
          h("div", { "data-content-search-unit-key": unitKey, class: "w-full" },
            h("div", { class: "flex w-full flex-col items-end" }, contentElement),
          ),
        ),
      );
    } else {
      contentElement = h("div", { "data-markdown-text-style": "assistant-message", dir: "auto" }, ...content);
      unit = h("div", { class: "block" },
        h("span", { hidden: "", "data-chatgpt-agent-turn-start": "" }),
        h("div", { "data-content-search-unit-key": unitKey },
          h("h4", { "data-conversation-role": "assistant", class: "sr-only" }),
          h("div", { "data-chatgpt-selection-message-id": `message-${index}`, class: "group flex min-w-0 flex-col" }, contentElement),
        ),
      );
    }
    const turn = h("div", { "data-turn-key": `turn-${index}` },
      h("div", { "data-content-search-turn-key": `turn-${index}`, class: "flex flex-col" },
        h("div", { class: "group flex flex-col" }, h("div", { class: "flex flex-col gap-3" }, unit)),
      ),
    );
    return { turn, content: contentElement };
  }

  // 会話画面の骨組みを作る。turnsへcreateTurnの結果を入れて使う。
  export function createConversationDocument(...turns: FakeElement[]): ConversationParts {
    const composer = h("form", { "data-composer-placement": "thread", "data-chatgpt-composer": "", class: "relative flex flex-col" },
      h("div", { class: "relative w-full flex-col" }, h("div", { contenteditable: "true", role: "textbox", class: "ProseMirror" })),
    );
    const composerFrame = h("div", { "data-pip-obstacle": "thread-footer", class: "mx-auto w-full max-w-(--thread-body-max-width) px-toolbar" },
      h("div", { class: "contents" }, h("div", { class: "contents" }, composer)),
    );
    const turnList = h("div", { class: "flex flex-col" }, ...turns);
    const column = h("div", { "data-thread-user-message-navigation-content": "true", class: "mx-auto w-full max-w-(--thread-body-max-width) px-toolbar" },
      h("div", { "data-chatgpt-conversation-selection-target": "true", class: "flex flex-col" }, h("div", { class: "relative shrink-0" }, turnList)),
    );
    const main = h("main", { "data-app-shell-main-surface": "browser" },
      h("div", { "data-app-shell-main-content-top-fade": "visible" },
        h("div", { "data-request-input-activity-root": "true", class: "relative h-full" },
          h("div", { role: "presentation", class: "thread-scroll-container overflow-y-auto" },
            h("div", { class: "flex flex-col overflow-x-clip" }, column),
            h("div", { "data-thread-scroll-footer": "true", class: "absolute inset-x-0 bottom-0" }, composerFrame),
          ),
        ),
      ),
    );
    const html = h("html", { lang: "ja", class: "dark" }, h("head"), h("body", {}, h("div", { id: "root" }, h("nav", { "aria-label": "Chat history" }), main)));
    return { document: new FakeDocument(html), html, main, column, turns: turnList, composerFrame, composer };
  }

  // 新規チャット画面の骨組みを作る。入力欄はdata-composer-placement="home"で、会話列も下部の外枠もない。
  export function createNewChatDocument(): { document: FakeDocument; html: FakeElement; main: FakeElement } {
    const main = h("main", { "data-app-shell-main-surface": "browser" },
      h("div", { role: "main", class: "relative flex flex-col" },
        h("h1", { class: "heading-xl" }),
        h("form", { "data-composer-placement": "home", "data-chatgpt-composer": "", class: "relative flex flex-col" },
          h("div", { contenteditable: "true", role: "textbox", class: "ProseMirror" }),
        ),
      ),
    );
    const html = h("html", { lang: "ja" }, h("body", {}, h("div", { id: "root" }, main)));
    return { document: new FakeDocument(html), html, main };
  }

  // requestAnimationFrameの偽物。予約されたcallbackを保持し、テストから1フレーム分だけ進める。
  export class FakeFrames implements UiChanger.AnimationFrameApi {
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
      for (const callback of callbacks) {
        callback();
      }
    }
  }

  // MutationWatcherの偽物。開始・停止の回数と、変更を知らせる操作を持つ。
  export class FakeMutationWatcher {
    starts = 0;
    stops = 0;
    active = false;

    constructor(private readonly onChange: () => void) {}

    start(): void {
      if (this.active) {
        return;
      }
      this.active = true;
      this.starts++;
    }

    stop(): void {
      this.active = false;
      this.stops++;
    }

    // 要素が追加・削除されたことを知らせる。停止中は実際のObserverと同じく何も届かない。
    notify(): void {
      if (this.active) {
        this.onChange();
      }
    }
  }

  // ResizeWatcherの偽物。監視中の要素と、サイズ変化を知らせる操作を持つ。
  export class FakeResizeWatcher {
    target: Element | null = null;
    observeCalls = 0;

    constructor(private readonly onResize: () => void) {}

    observe(target: Element): void {
      if (this.target !== target) {
        this.observeCalls++;
      }
      this.target = target;
    }

    disconnect(): void {
      this.target = null;
    }

    // 監視中の要素のサイズが変わったことを知らせる。監視していなければ何も届かない。
    notify(): void {
      if (this.target !== null) {
        this.onResize();
      }
    }
  }
}
