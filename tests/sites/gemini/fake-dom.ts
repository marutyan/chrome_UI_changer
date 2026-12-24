// Geminiの単体テストで使う最小限のDOMの偽物。nodeにはDOMがないため、実装が使うAPIとselectorだけを再現する。
// selectorは移行元テストの偽物と同じく、タグ、class、属性（=、~=、*=、存在、iフラグ）、:scope、*、子と子孫の結合子を扱う。
namespace GeminiFakeDom {
  // hasAddedOrRemovedElementがNode.ELEMENT_NODEを参照するため、nodeに無いNodeを用意する。
  // 単体テストは全サイト分が1プロセスで動く。ほかのサイトのテストへ影響しないよう、未定義のときだけ本物と同じ値を入れる。
  if ((globalThis as { Node?: unknown }).Node === undefined) {
    (globalThis as { Node?: unknown }).Node = { ELEMENT_NODE: 1 };
  }
  // 本番の寸法読み取り（DOCUMENT_LAYOUT_GEOMETRY）をそのまま試すため、paddingが0の要素として答えるgetComputedStyleを用意する。
  if ((globalThis as { getComputedStyle?: unknown }).getComputedStyle === undefined) {
    (globalThis as { getComputedStyle?: unknown }).getComputedStyle = () => ({ paddingLeft: "0px", paddingRight: "0px" });
  }

  // 1つの複合selectorと、その後ろの結合子。
  interface SelectorChainItem {
    compound: string;
    combinatorAfter: ">" | " " | null;
  }

  // 結合子で区切られたselectorを複合selectorの列へ分ける。属性値の中の空白と>は区切りとして扱わない。
  function parseSelectorChain(selector: string): SelectorChainItem[] {
    const source = selector.trim();
    const items: SelectorChainItem[] = [];
    let current = "";
    let index = 0;
    while (index < source.length) {
      const character = source.charAt(index);
      if (character === "[") {
        const close = source.indexOf("]", index);
        current += source.slice(index, close + 1);
        index = close + 1;
        continue;
      }
      if (character === ">" || /\s/.test(character)) {
        let next = index;
        while (next < source.length && /\s/.test(source.charAt(next))) next++;
        const isChild = source.charAt(next) === ">" || character === ">";
        if (source.charAt(next) === ">") next++;
        while (next < source.length && /\s/.test(source.charAt(next))) next++;
        if (current.trim().length > 0) {
          items.push({ compound: current.trim(), combinatorAfter: isChild ? ">" : " " });
        }
        current = "";
        index = next;
        continue;
      }
      current += character;
      index++;
    }
    if (current.trim().length > 0) {
      items.push({ compound: current.trim(), combinatorAfter: null });
    }
    return items;
  }

  // 1つの要素が複合selectorに一致するかを判定する。
  function matchesCompound(compound: string, element: FakeElement, scope: FakeElement): boolean {
    let rest = compound;
    if (rest.startsWith(":scope")) {
      if (element !== scope) return false;
      rest = rest.slice(":scope".length);
    }
    if (rest.startsWith("*")) {
      rest = rest.slice(1);
    }
    const tag = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(rest);
    if (tag !== null) {
      if (element.localName !== tag[0].toLowerCase()) return false;
      rest = rest.slice(tag[0].length);
    }
    while (rest.length > 0) {
      const classMatch = /^\.([a-zA-Z0-9_-]+)/.exec(rest);
      if (classMatch !== null) {
        if (!element.classList.contains(classMatch[1] ?? "")) return false;
        rest = rest.slice(classMatch[0].length);
        continue;
      }
      const attribute = /^\[([a-zA-Z0-9_-]+)(?:([~*]?=)(?:"([^"]*)"|'([^']*)'|([^\]\s]+))(\s+i)?)?\]/.exec(rest);
      if (attribute === null) {
        throw new Error(`Unsupported selector in fake DOM: ${compound}`);
      }
      const actual = element.getAttribute(attribute[1] ?? "");
      if (actual === null) return false;
      const operator = attribute[2];
      const caseInsensitive = attribute[6] !== undefined;
      const normalize = (value: string): string => (caseInsensitive ? value.toLowerCase() : value);
      const expected = normalize(attribute[3] ?? attribute[4] ?? attribute[5] ?? "");
      const value = normalize(actual);
      if (operator === "=" && value !== expected) return false;
      if (operator === "~=" && !value.split(/\s+/).includes(expected)) return false;
      if (operator === "*=" && !value.includes(expected)) return false;
      rest = rest.slice(attribute[0].length);
    }
    return true;
  }

  // 結合子で結ばれたselectorを右から左へ評価する。
  function matchesChain(chain: SelectorChainItem[], element: FakeElement, scope: FakeElement): boolean {
    const last = chain[chain.length - 1];
    if (last === undefined || !matchesCompound(last.compound, element, scope)) return false;
    if (chain.length === 1) return true;
    const previous = chain[chain.length - 2];
    const rest = chain.slice(0, -1);
    if (previous?.combinatorAfter === ">") {
      return element.parentElement !== null && matchesChain(rest, element.parentElement, scope);
    }
    for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
      if (matchesChain(rest, ancestor, scope)) return true;
    }
    return false;
  }

  // classListの偽物。class属性と同期させる。
  class FakeClassList {
    constructor(private readonly owner: FakeElement) {}

    private values(): string[] {
      return (this.owner.getAttribute("class") ?? "").split(/\s+/).filter((value) => value !== "");
    }

    contains(name: string): boolean {
      return this.values().includes(name);
    }

    add(...names: string[]): void {
      const values = this.values();
      for (const name of names) if (!values.includes(name)) values.push(name);
      this.owner.setAttribute("class", values.join(" "));
    }

    remove(...names: string[]): void {
      this.owner.setAttribute("class", this.values().filter((value) => !names.includes(value)).join(" "));
    }
  }

  // styleの偽物。CSS変数の書き込みでstyle属性が作られ、全部消しても空のstyle属性が残るブラウザの動きを再現する。
  class FakeStyle {
    private readonly properties = new Map<string, string>();
    // setPropertyとremovePropertyの呼び出し回数。
    writes = 0;

    constructor(private readonly owner: FakeElement) {}

    get length(): number {
      return this.properties.size;
    }

    setProperty(property: string, value: string): void {
      this.writes++;
      this.properties.set(property, value);
      this.sync();
    }

    removeProperty(property: string): string {
      this.writes++;
      const previous = this.properties.get(property) ?? "";
      if (this.properties.delete(property)) this.sync();
      return previous;
    }

    getPropertyValue(property: string): string {
      return this.properties.get(property) ?? "";
    }

    private sync(): void {
      const text = [...this.properties].map(([name, value]) => `${name}: ${value};`).join(" ");
      this.owner.writeAttributeSilently("style", text);
    }
  }

  // 要素の偽物。書き込み回数を数え、差分だけを書く実装をテストで確かめられるようにする。
  export class FakeElement {
    readonly nodeType = 1;
    readonly localName: string;
    readonly children: FakeElement[] = [];
    parentElement: FakeElement | null = null;
    readonly classList = new FakeClassList(this);
    readonly style = new FakeStyle(this);
    // 幅と位置の偽物。レイアウトを計算しないため、テストが直接値を入れる。
    clientWidth = 0;
    clientLeft = 0;
    rect = { left: 0, width: 0 };
    // setAttributeとremoveAttributeの呼び出し回数。
    attributeWrites = 0;
    private readonly attributes = new Map<string, string>();

    constructor(tagName: string, attributes: Record<string, string> = {}) {
      this.localName = tagName.toLowerCase();
      for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value);
    }

    get tagName(): string {
      return this.localName.toUpperCase();
    }

    get id(): string {
      return this.getAttribute("id") ?? "";
    }

    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }

    hasAttribute(name: string): boolean {
      return this.attributes.has(name);
    }

    setAttribute(name: string, value: string): void {
      this.attributeWrites++;
      this.attributes.set(name, value);
    }

    removeAttribute(name: string): void {
      this.attributeWrites++;
      this.attributes.delete(name);
    }

    // styleからの同期用。書き込み回数に数えない。
    writeAttributeSilently(name: string, value: string): void {
      this.attributes.set(name, value);
    }

    attributeNames(): string[] {
      return [...this.attributes.keys()];
    }

    // 子を末尾へ追加し、追加した子を返す。
    append(child: FakeElement): FakeElement {
      child.remove();
      child.parentElement = this;
      this.children.push(child);
      return child;
    }

    // 親から外す。
    remove(): void {
      const parent = this.parentElement;
      if (parent === null) return;
      parent.children.splice(parent.children.indexOf(this), 1);
      this.parentElement = null;
    }

    contains(candidate: FakeElement | null): boolean {
      for (let current = candidate; current !== null; current = current.parentElement) {
        if (current === this) return true;
      }
      return false;
    }

    matches(selectorList: string, scope: FakeElement = this): boolean {
      return selectorList.split(",").some((selector) => matchesChain(parseSelectorChain(selector), this, scope));
    }

    querySelectorAll(selector: string): FakeElement[] {
      return this.descendants().filter((element) => element.matches(selector, this));
    }

    querySelector(selector: string): FakeElement | null {
      return this.querySelectorAll(selector)[0] ?? null;
    }

    closest(selector: string): FakeElement | null {
      for (let current: FakeElement | null = this; current !== null; current = current.parentElement) {
        if (current.matches(selector)) return current;
      }
      return null;
    }

    getBoundingClientRect(): DOMRect {
      return { left: this.rect.left, width: this.rect.width } as DOMRect;
    }

    // 文書順の子孫（自身を含まない）。
    descendants(): FakeElement[] {
      const result: FakeElement[] = [];
      const visit = (element: FakeElement): void => {
        for (const child of element.children) {
          result.push(child);
          visit(child);
        }
      };
      visit(this);
      return result;
    }
  }

  // documentの偽物。html要素とbodyを持ち、querySelectorはhtml要素自身も対象にする。
  export class FakeDocument {
    readonly documentElement = new FakeElement("html");
    readonly body = this.documentElement.append(new FakeElement("body"));

    querySelectorAll(selector: string): FakeElement[] {
      return [this.documentElement, ...this.documentElement.descendants()].filter((element) =>
        element.matches(selector, this.documentElement),
      );
    }

    querySelector(selector: string): FakeElement | null {
      return this.querySelectorAll(selector)[0] ?? null;
    }

    // 文書内の全要素。撤去漏れの確認に使う。
    allElements(): FakeElement[] {
      return [this.documentElement, ...this.documentElement.descendants()];
    }
  }

  // 要素を組み立てるhelper。el("div", { class: "a" }, el("p"))のように木を書く。
  export function el(tagName: string, attributes: Record<string, string> = {}, ...children: FakeElement[]): FakeElement {
    const element = new FakeElement(tagName, attributes);
    for (const child of children) element.append(child);
    return element;
  }

  // テストの前提になる要素が存在することを確かめて返す。assert.okは型を絞らないため、この関数で絞る。
  export function required<T>(value: T | null | undefined, description = "value"): T {
    if (value === null || value === undefined) throw new Error(`${description} should exist`);
    return value;
  }

  // 偽物の要素を実装の引数の型へ変換する。
  export function asElement(element: FakeElement): Element {
    return element as unknown as Element;
  }

  // 偽物の要素に付いた役割の一覧を返す。付いていなければ空。
  export function rolesOf(element: FakeElement | null | undefined): string[] {
    return (element?.getAttribute(UiChanger.Gemini.ROLE_ATTRIBUTE) ?? "").split(" ").filter((role) => role !== "");
  }

  // 文書内で拡張が付けた属性（役割とhtml要素の属性）を持つ要素を「タグ名 属性名」の形で返す。空なら撤去漏れなし。
  export function findExtensionMarks(document: FakeDocument): string[] {
    const marks: string[] = [];
    for (const element of document.allElements()) {
      for (const name of element.attributeNames()) {
        if (name.startsWith("data-uic-gemini")) marks.push(`${element.localName} ${name}`);
      }
      if (element.hasAttribute("style")) marks.push(`${element.localName} style="${element.getAttribute("style")}"`);
    }
    return marks;
  }

  // 2026年9月の実際のGeminiと同じ親子関係の会話画面の木を作る。サイドバーはmainの内側、会話はchat-windowの中にある。
  // chat-windowの中は.chat-containerが会話の履歴（chat-window-content）と入力欄（input-container）を並べて持つ。
  // scrollerは.conversation-containerを並べるinfinite-scroller、inputContainerは入力欄の枠になるinput-container。
  export function buildConversationDocument(): {
    document: FakeDocument;
    main: FakeElement;
    chatWindow: FakeElement;
    scroller: FakeElement;
    conversation: FakeElement;
    userQuery: FakeElement;
    bubble: FakeElement;
    modelResponse: FakeElement;
    markdown: FakeElement;
    paragraph: FakeElement;
    codeBlock: FakeElement;
    inputContainer: FakeElement;
    composer: FakeElement;
  } {
    const document = new FakeDocument();
    const bubble = el("span", { class: "user-query-bubble-with-background" }, el("span", { class: "horizontal-container" }, el("p")));
    const userQuery = el(
      "user-query",
      {},
      el(
        "span",
        { class: "user-query-container" },
        el(
          "user-query-content",
          { class: "user-query-container" },
          el(
            "div",
            { class: "user-query-container" },
            el("div", { class: "query-content" }, el("div", { class: "query-bubble-with-status" }, bubble)),
          ),
        ),
      ),
    );
    const paragraph = el("p");
    const codeBlock = el("code-block", {}, el("div", { class: "code-block" }, el("pre")));
    const markdown = el("div", { class: "markdown markdown-main-panel" }, paragraph, codeBlock);
    const modelResponse = el(
      "model-response",
      {},
      el(
        "div",
        {},
        el(
          "response-container",
          {},
          el(
            "div",
            { class: "response-container" },
            el(
              "div",
              { class: "presented-response-container" },
              el(
                "div",
                { class: "response-container-content" },
                el(
                  "div",
                  { class: "response-content" },
                  el(
                    "model-response-content",
                    {},
                    el(
                      "structured-content-container",
                      { class: "model-response-text" },
                      el("div", { class: "container" }, el("message-content", {}, markdown)),
                    ),
                  ),
                ),
              ),
            ),
            el("div", { class: "response-container-footer" }, el("message-actions")),
          ),
        ),
      ),
    );
    const conversation = el("div", { class: "conversation-container" }, userQuery, modelResponse);
    const scroller = el("infinite-scroller", { class: "chat-history" }, conversation);
    const composer = el(
      "div",
      { class: "input-area-container" },
      el("fieldset", { class: "input-area-fieldset" }, el("input-area-v2", {}, el("div", { class: "input-area" }, el("rich-textarea")))),
    );
    const inputContainer = el("input-container", {}, composer, el("hallucination-disclaimer"));
    const chatWindow = el(
      "chat-window",
      {},
      el(
        "div",
        { class: "chat-container" },
        el("chat-window-content", {}, el("div", { class: "chat-history-scroll-container" }, scroller)),
        inputContainer,
      ),
    );
    const main = el(
      "main",
      {},
      el(
        "bard-sidenav-container",
        {},
        el("bard-sidenav", {}, el("conversations-list", {}, el("nav"))),
        el("bard-sidenav-content", {}, chatWindow),
      ),
    );
    document.body.append(main);
    return {
      document,
      main,
      chatWindow,
      scroller,
      conversation,
      userQuery,
      bubble,
      modelResponse,
      markdown,
      paragraph,
      codeBlock,
      inputContainer,
      composer,
    };
  }
}
