// Xの単体テストが使う偽物のDOM、timer、Observer。nodeにはDOMがないため、X実装が使う操作だけを持つ。
namespace XTestDom {
  // classList。DOMと同じくclass属性を正とし、追加時に属性がなければ作り、削除で空になっても属性は残す。
  class FakeClassList {
    constructor(private readonly owner: FakeElement) {}

    private values(): string[] {
      return (this.owner.getAttribute("class") ?? "").split(/\s+/).filter((value) => value !== "");
    }

    get length(): number {
      return this.values().length;
    }

    add(...names: string[]): void {
      const values = this.values();
      for (const name of names) {
        if (!values.includes(name)) {
          values.push(name);
        }
      }
      this.owner.setAttribute("class", values.join(" "));
    }

    remove(...names: string[]): void {
      if (!this.owner.hasAttribute("class")) {
        return;
      }
      this.owner.setAttribute("class", this.values().filter((value) => !names.includes(value)).join(" "));
    }

    contains(name: string): boolean {
      return this.values().includes(name);
    }
  }

  // 要素の偽物。selectorはタグ名、class、属性（=、*=、^=、$=、iフラグ）、子孫結合子、カンマ区切りだけを解釈する。
  export class FakeElement {
    readonly nodeType = 1;
    readonly tagName: string;
    readonly children: FakeElement[] = [];
    readonly classList = new FakeClassList(this);
    parentElement: FakeElement | null = null;
    // 実測値の偽物。関数を入れると読むたびに計算する（CSSの状態で幅が変わる要素を表す）。
    width: number | (() => number) = 0;
    // getComputedStyle().displayの偽物。
    computedDisplay = "block";
    private readonly attributes = new Map<string, string>();

    constructor(tagName: string, attributes: Record<string, string> = {}) {
      this.tagName = tagName.toUpperCase();
      for (const [name, value] of Object.entries(attributes)) {
        this.attributes.set(name, value);
      }
    }

    get offsetWidth(): number {
      return typeof this.width === "function" ? this.width() : this.width;
    }

    get clientWidth(): number {
      return this.offsetWidth;
    }

    get firstElementChild(): FakeElement | null {
      return this.children[0] ?? null;
    }

    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }

    hasAttribute(name: string): boolean {
      return this.attributes.has(name);
    }

    setAttribute(name: string, value: string): void {
      this.attributes.set(name, value);
    }

    removeAttribute(name: string): void {
      this.attributes.delete(name);
    }

    attributeEntries(): [string, string][] {
      return [...this.attributes.entries()];
    }

    // 子を末尾へ追加し、追加した最初の子を返す（木を組み立てやすくするため）。
    append<T extends FakeElement>(...children: [T, ...FakeElement[]]): T {
      for (const child of children) {
        child.remove();
        child.parentElement = this;
        this.children.push(child);
      }
      return children[0];
    }

    remove(): void {
      const parent = this.parentElement;
      if (parent === null) {
        return;
      }
      parent.children.splice(parent.children.indexOf(this), 1);
      this.parentElement = null;
    }

    contains(candidate: FakeElement): boolean {
      return candidate === this || this.children.some((child) => child.contains(candidate));
    }

    querySelector(selector: string): FakeElement | null {
      return this.querySelectorAll(selector)[0] ?? null;
    }

    querySelectorAll(selector: string): FakeElement[] {
      const matches: FakeElement[] = [];
      const visit = (element: FakeElement): void => {
        if (element.matches(selector)) {
          matches.push(element);
        }
        element.children.forEach(visit);
      };
      this.children.forEach(visit);
      return matches;
    }

    closest(selector: string): FakeElement | null {
      let current: FakeElement | null = this;
      while (current !== null) {
        if (current.matches(selector)) {
          return current;
        }
        current = current.parentElement;
      }
      return null;
    }

    matches(selectorList: string): boolean {
      return selectorList.split(",").some((selector) => this.matchesComplex(selector.trim()));
    }

    // 子孫結合子で区切ったselectorを、右端から祖先へたどって照合する。
    private matchesComplex(selector: string): boolean {
      const parts = selector.split(/\s+/);
      if (!this.matchesCompound(parts[parts.length - 1]!)) {
        return false;
      }
      let partIndex = parts.length - 2;
      let current = this.parentElement;
      while (current !== null && partIndex >= 0) {
        if (current.matchesCompound(parts[partIndex]!)) {
          partIndex--;
        }
        current = current.parentElement;
      }
      return partIndex < 0;
    }

    private matchesCompound(compound: string): boolean {
      let remaining = compound;
      const tag = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(remaining);
      if (tag !== null) {
        if (tag[0].toUpperCase() !== this.tagName) {
          return false;
        }
        remaining = remaining.slice(tag[0].length);
      }
      while (remaining.length > 0) {
        const className = /^\.([a-zA-Z0-9_-]+)/.exec(remaining);
        if (className !== null) {
          if (!this.classList.contains(className[1]!)) {
            return false;
          }
          remaining = remaining.slice(className[0].length);
          continue;
        }
        const attribute = /^\[([a-zA-Z0-9_-]+)(?:([*^$]?=)"([^"]*)")?(\s+i)?\]/.exec(remaining);
        if (attribute === null || !this.matchesAttribute(attribute)) {
          return false;
        }
        remaining = remaining.slice(attribute[0].length);
      }
      return true;
    }

    private matchesAttribute(match: RegExpExecArray): boolean {
      const actual = this.getAttribute(match[1]!);
      if (actual === null) {
        return false;
      }
      const operator = match[2];
      if (operator === undefined) {
        return true;
      }
      const ignoreCase = match[4] !== undefined;
      const value = ignoreCase ? actual.toLowerCase() : actual;
      const expected = ignoreCase ? match[3]!.toLowerCase() : match[3]!;
      switch (operator) {
        case "=":
          return value === expected;
        case "*=":
          return value.includes(expected);
        case "^=":
          return value.startsWith(expected);
        default:
          return value.endsWith(expected);
      }
    }
  }

  // 要素を作る短縮形。
  export function el(tagName: string, attributes: Record<string, string> = {}): FakeElement {
    return new FakeElement(tagName, attributes);
  }

  // 要素木全体を、タグ名と全属性を含む文字列にする。有効化の前後でDOMが完全に戻ったかを比べるために使う。
  export function serialize(element: FakeElement): string {
    const attributes = element
      .attributeEntries()
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => ` ${name}="${value}"`)
      .join("");
    return `<${element.tagName}${attributes}>${element.children.map(serialize).join("")}</${element.tagName}>`;
  }

  // 要素木から、拡張が付けるclass（uic-x-）とhtml属性（data-uic-x-）を全部集める。空なら何も残っていない。
  export function findExtensionMarks(root: FakeElement): string[] {
    const marks: string[] = [];
    const visit = (element: FakeElement): void => {
      for (const [name, value] of element.attributeEntries()) {
        if (name.startsWith("data-uic-x-")) {
          marks.push(`${element.tagName}[${name}]`);
        }
        if (name === "class") {
          marks.push(...value.split(/\s+/).filter((token) => token.startsWith("uic-x-")).map((token) => `${element.tagName}.${token}`));
        }
      }
      element.children.forEach(visit);
    };
    visit(root);
    return marks;
  }

  // MutationRecordの偽物。
  export function mutation(added: FakeElement[], removed: FakeElement[] = []): MutationRecord {
    return { addedNodes: added, removedNodes: removed } as unknown as MutationRecord;
  }

  // テキストノードだけが追加されたMutationRecordの偽物。
  export function textMutation(): MutationRecord {
    return { addedNodes: [{ nodeType: 3 }], removedNodes: [] } as unknown as MutationRecord;
  }

  // Xのホーム画面の骨格（2026年9月の実DOM）。html > body > react-root > 行 > [header, main > 包み3段 > [主カラム, サイドバー]]。
  // 主カラムの中は 中身のdiv（aria-label="Timeline: …"） > 最大幅600pxの枠 > タイムラインの区画 > 一覧。
  export interface XPage {
    readonly html: FakeElement;
    readonly body: FakeElement;
    readonly appRow: FakeElement;
    readonly header: FakeElement;
    readonly main: FakeElement;
    readonly outerWrapper: FakeElement;
    readonly middleWrapper: FakeElement;
    // 主カラムとサイドバーを直接並べる行（主カラムの直接の親）。
    readonly innerWrapper: FakeElement;
    readonly primaryColumn: FakeElement;
    // 主カラム直下の中身（固定ヘッダー、投稿欄、タイムラインを縦に積む）。
    readonly primaryContent: FakeElement;
    // Xがmax-width: 600pxとmargin: autoを付ける、タイムラインの区画の親。
    readonly timelineFrame: FakeElement;
    readonly timeline: FakeElement;
    readonly timelineList: FakeElement;
    readonly sidebarColumn: FakeElement;
  }

  // ツイート1件分（セル > article > 行 > [アバター列, 本文列 > [名前, 本文, 写真, 引用 > [アバター, 本文]]]）。
  export interface XTweet {
    readonly cell: FakeElement;
    readonly tweet: FakeElement;
    readonly tweetText: FakeElement;
    readonly internals: readonly FakeElement[];
  }

  export function buildTweet(id: string): XTweet {
    const cell = el("div", { "data-testid": "cellInnerDiv", style: "position: absolute; width: 100%" });
    const tweet = cell.append(el("article", { role: "article", "data-testid": "tweet", class: "css-175oi2r" }));
    const row = tweet.append(el("div", { class: "css-175oi2r r-18u37iz" }));
    const avatarColumn = row.append(el("div", { class: "css-175oi2r" }));
    const avatar = avatarColumn.append(el("div", { "data-testid": `UserAvatar-Container-${id}`, style: "width: 40px; height: 40px" }));
    const contentColumn = row.append(el("div", { class: "css-175oi2r" }));
    const userName = contentColumn.append(el("div", { "data-testid": "User-Name" }));
    const tweetText = contentColumn.append(el("div", { "data-testid": "tweetText", lang: "ja" }));
    const photo = contentColumn.append(el("div", { "data-testid": "tweetPhoto", style: "width: 382.5px; height: 510px" }));
    const quote = contentColumn.append(el("div", { role: "link", tabindex: "0" }));
    const quoteAvatar = quote.append(el("div", { "data-testid": "UserAvatar-Container-quoted", style: "width: 24px; height: 24px" }));
    const quoteText = quote.append(el("div", { "data-testid": "tweetText" }));
    return {
      cell,
      tweet,
      tweetText,
      internals: [row, avatarColumn, avatar, contentColumn, userName, photo, quote, quoteAvatar, quoteText],
    };
  }

  // ホーム画面を作る。幅は2180pxの実DOMで測った値（左ナビ = ナビ列275px + 左margin 60px、サイドバー350px）にする。
  export function buildXHome(tweetCount = 2): XPage {
    const html = el("html", { lang: "ja" });
    const body = html.append(el("body"));
    const reactRoot = body.append(el("div", { id: "react-root" }));
    const appRow = reactRoot.append(el("div", { class: "css-175oi2r r-18u37iz" }));
    const header = appRow.append(el("header", { role: "banner", class: "css-175oi2r" }));
    header.width = 335;
    const main = appRow.append(el("main", { role: "main", class: "css-175oi2r" }));
    const outerWrapper = main.append(el("div", { class: "css-175oi2r" }));
    const middleWrapper = outerWrapper.append(el("div", { class: "css-175oi2r" }));
    const innerWrapper = middleWrapper.append(el("div", { class: "css-175oi2r r-18u37iz" }));
    const primaryColumn = innerWrapper.append(el("div", { "data-testid": "primaryColumn", class: "css-175oi2r" }));
    // 実際のXは主カラム直下のdivへaria-label="Timeline: …"を付ける（sectionより外側で区画の候補に一致する）。
    const primaryContent = primaryColumn.append(
      el("div", { "aria-label": "Timeline: Your Home Timeline", tabindex: "0", class: "css-175oi2r" }),
    );
    const timelineFrame = primaryContent.append(el("div", { class: "css-175oi2r r-1ye8kvj" }));
    const timeline = timelineFrame.append(el("section", { role: "region", class: "css-175oi2r" }));
    const timelineList = timeline.append(el("div", { "aria-label": "Timeline: Your Home Timeline" }));
    for (let index = 0; index < tweetCount; index++) {
      timelineList.append(buildTweet(`user${index}`).cell);
    }
    const sidebarColumn = innerWrapper.append(el("div", { "data-testid": "sidebarColumn", class: "css-175oi2r" }));
    sidebarColumn.width = 350;
    // 属性を持たない要素（class属性の作成と撤去を確かめるため）。
    body.append(el("div", { id: "layers" }));
    return {
      html,
      body,
      appRow,
      header,
      main,
      outerWrapper,
      middleWrapper,
      innerWrapper,
      primaryColumn,
      primaryContent,
      timelineFrame,
      timeline,
      timelineList,
      sidebarColumn,
    };
  }

  // requestAnimationFrameの偽物。予約を保持し、テストから1フレームずつ進める。
  export class FakeFrames implements UiChanger.AnimationFrameApi {
    private nextHandle = 1;
    private readonly pending = new Map<number, () => void>();

    requestAnimationFrame(callback: () => void): number {
      const handle = this.nextHandle++;
      this.pending.set(handle, callback);
      return handle;
    }

    cancelAnimationFrame(handle: number): void {
      this.pending.delete(handle);
    }

    get pendingCount(): number {
      return this.pending.size;
    }

    runFrame(): void {
      const callbacks = [...this.pending.values()];
      this.pending.clear();
      callbacks.forEach((callback) => callback());
    }
  }

  // setTimeoutの偽物。予約された待ち時間を記録し、テストから全部を実行する。
  export class FakeTimers implements UiChanger.X.TimerApi {
    private nextHandle = 1;
    private readonly pending = new Map<number, { callback: () => void; delayMs: number }>();

    setTimeout(callback: () => void, delayMs: number): number {
      const handle = this.nextHandle++;
      this.pending.set(handle, { callback, delayMs });
      return handle;
    }

    clearTimeout(handle: number): void {
      this.pending.delete(handle);
    }

    get pendingCount(): number {
      return this.pending.size;
    }

    pendingDelays(): number[] {
      return [...this.pending.values()].map((entry) => entry.delayMs);
    }

    runAll(): void {
      const entries = [...this.pending.values()];
      this.pending.clear();
      entries.forEach((entry) => entry.callback());
    }
  }

  // MutationObserverの偽物の1個分。
  interface FakeMutationObserver {
    readonly callback: MutationCallback;
    readonly observed: unknown[];
    disconnected: boolean;
  }

  // MutationWatcherへ渡す環境の偽物。作られたObserverを記録し、監視中のものへ変更を届ける。
  export class FakeMutationEnvironment implements UiChanger.MutationWatcherEnvironment {
    readonly observers: FakeMutationObserver[] = [];

    constructor(private readonly root: FakeElement) {}

    createObserver(callback: MutationCallback): Pick<MutationObserver, "observe" | "disconnect"> {
      const observer: FakeMutationObserver = { callback, observed: [], disconnected: false };
      this.observers.push(observer);
      return {
        observe: (target) => {
          observer.observed.push(target);
        },
        disconnect: () => {
          observer.disconnected = true;
        },
      };
    }

    getRoot(): Node {
      return this.root as unknown as Node;
    }

    // 監視を始めていて、まだ切断していないObserverの数。
    get activeCount(): number {
      return this.observers.filter((observer) => observer.observed.length > 0 && !observer.disconnected).length;
    }

    // 監視中の全Observerへ変更を届ける。
    emit(...records: MutationRecord[]): void {
      for (const observer of this.observers) {
        if (observer.observed.length > 0 && !observer.disconnected) {
          observer.callback(records, observer as unknown as MutationObserver);
        }
      }
    }
  }

  // ResizeObserverの偽物の1個分。
  interface FakeResizeObserver {
    readonly callback: ResizeObserverCallback;
    readonly observed: unknown[];
    disconnected: boolean;
  }

  // ResizeWatcherへ渡すfactoryの偽物。監視中の対象を調べ、サイズ変化を届ける。
  export class FakeResizeObservers {
    readonly observers: FakeResizeObserver[] = [];

    readonly factory: UiChanger.ResizeObserverFactory = (callback) => {
      const observer: FakeResizeObserver = { callback, observed: [], disconnected: false };
      this.observers.push(observer);
      return {
        observe: (target) => {
          observer.observed.push(target);
        },
        disconnect: () => {
          observer.disconnected = true;
        },
      };
    };

    // 監視中の対象の一覧。
    activeTargets(): unknown[] {
      return this.observers.filter((observer) => !observer.disconnected).flatMap((observer) => observer.observed);
    }

    // targetを監視しているObserverへサイズ変化を届ける。
    resize(target: FakeElement): void {
      for (const observer of this.observers) {
        if (!observer.disconnected && observer.observed.includes(target)) {
          observer.callback([], observer as unknown as ResizeObserver);
        }
      }
    }
  }

  // XLayoutと偽物の環境一式。
  export interface Harness {
    readonly page: XPage;
    readonly layout: UiChanger.X.XLayout;
    readonly frames: FakeFrames;
    readonly timers: FakeTimers;
    readonly mutations: FakeMutationEnvironment;
    readonly resizes: FakeResizeObservers;
    readonly view: { innerWidth: number; getComputedStyle(element: Element): { display: string } };
    readonly location: { href: string; pathname: string };
    // タイマーとフレームを空になるまで進める。
    settle(): void;
    // 待ち中のtimerとフレーム予約の合計。
    pendingWork(): number;
  }

  export function createHarness(page: XPage = buildXHome(), viewportWidthPx = 1920): Harness {
    const frames = new FakeFrames();
    const timers = new FakeTimers();
    const mutations = new FakeMutationEnvironment(page.body);
    const resizes = new FakeResizeObservers();
    const view = {
      innerWidth: viewportWidthPx,
      getComputedStyle: (element: Element) => ({ display: (element as unknown as FakeElement).computedDisplay }),
    };
    const location = { href: "https://x.com/home", pathname: "/home" };
    const layout = new UiChanger.X.XLayout({
      root: page.html as unknown as ParentNode,
      documentElement: page.html as unknown as Element & { clientWidth: number },
      view,
      location,
      frames,
      timers,
      mutationEnvironment: mutations,
      createResizeObserver: resizes.factory,
    });
    return {
      page,
      layout,
      frames,
      timers,
      mutations,
      resizes,
      view,
      location,
      settle: () => {
        for (let round = 0; round < 10 && timers.pendingCount + frames.pendingCount > 0; round++) {
          timers.runAll();
          frames.runFrame();
        }
      },
      pendingWork: () => timers.pendingCount + frames.pendingCount,
    };
  }
}
