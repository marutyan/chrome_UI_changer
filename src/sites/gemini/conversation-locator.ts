namespace UiChanger.Gemini {
  // GeminiのDOMから会話画面の要素を探す。DOMを読むだけで書き込まない。
  // 会話画面だと確定できないページでは何も返さず、標準表示を保つ（fail closed）。

  // 会話画面の範囲。regionはメイン領域、columnはサイドバーを含まない会話の列。
  export interface ConversationRegion {
    readonly region: Element;
    readonly column: Element;
  }

  // 会話画面であることの証拠になる要素のselector。Modelメッセージ、Userメッセージ、会話コンテナ、Gemini固有の入力欄。
  const CONVERSATION_EVIDENCE_SELECTOR = [
    MESSAGE_SELECTOR,
    CONVERSATION_CONTAINER_SELECTOR,
    COMPOSER_EVIDENCE_SELECTOR,
  ].join(",");

  // 入力欄の枠を探すときに遡る祖先の段数の上限。遡りすぎて入力欄以外を含む大きな要素を枠にしないよう限る。
  const MAX_COMPOSER_FRAME_DEPTH = 5;

  // 会話画面の範囲を探す。会話の証拠がなければnullを返す。
  // <main>は設定画面などにもあるため、<main>があるだけでは会話画面とみなさない。
  export function findConversationRegion(root: ParentNode): ConversationRegion | null {
    const main = root.querySelector(MAIN_SELECTOR);
    const evidenceInMain = main?.querySelector(CONVERSATION_EVIDENCE_SELECTOR) ?? null;
    if (main !== null && evidenceInMain !== null) {
      return { region: main, column: findColumn(main, evidenceInMain) };
    }

    const evidence = root.querySelector(CONVERSATION_EVIDENCE_SELECTOR);
    if (evidence === null) {
      return null;
    }
    const region =
      evidence.closest(MAIN_SELECTOR) ??
      parentOf(evidence.closest(CONVERSATION_CONTAINER_SELECTOR)) ??
      parentOf(evidence.closest(BOTTOM_CONTAINER_SELECTOR));
    if (region === null) {
      return null;
    }
    return { region, column: findColumn(region, evidence) };
  }

  // 証拠を含むchat-windowを会話の列として返す。見つからなければregion全体を列とする。
  function findColumn(region: Element, evidence: Element): Element {
    const chatWindow = evidence.closest(CHAT_WINDOW_SELECTOR);
    return chatWindow !== null && region.contains(chatWindow) ? chatWindow : region;
  }

  // 要素の親を返す。要素がnullならnull。
  function parentOf(element: Element | null): Element | null {
    return element?.parentElement ?? null;
  }

  // scope内のメッセージを文書順に返す。別のメッセージの内側にある一致は、入れ子のターンを作らないよう除く。
  export function findMessages(scope: Element): Element[] {
    return Array.from(scope.querySelectorAll(MESSAGE_SELECTOR)).filter(
      (message) => !hasAncestorMatching(message, scope, MESSAGE_SELECTOR),
    );
  }

  // elementからboundaryの手前までの祖先にselectorへ一致する要素があればtrue。
  export function hasAncestorMatching(element: Element, boundary: Element, selector: string): boolean {
    let current = element.parentElement;
    while (current !== null && current !== boundary) {
      if (current.matches(selector)) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }

  // メッセージがModelの応答ならtrue。ModelとUserの両方に一致する要素はModelとして扱う。
  export function isAssistantMessage(message: Element): boolean {
    return message.matches(ASSISTANT_SELECTOR);
  }

  // メッセージを含む1ターン分の要素を返す。scope、会話コンテナ、chat-windowの直下に当たるか、
  // ターンらしいselectorに当たった祖先をターンとする。見つからなければメッセージ自身。
  export function findTurnElement(scope: Element, message: Element): Element {
    let current: Element = message;
    while (current !== scope) {
      const parent: Element | null = current.parentElement;
      if (parent === null) {
        break;
      }
      if (
        parent === scope ||
        parent.classList.contains(CONVERSATION_CONTAINER_CLASS) ||
        parent.matches(CHAT_WINDOW_SELECTOR)
      ) {
        return current;
      }
      if (current !== message && current.matches(TURN_CONTAINER_SELECTOR)) {
        return current;
      }
      current = parent;
    }
    return message;
  }

  // ancestorの直接の子のうちdescendantを含むものを返す。同じ要素ならその要素、含まなければnull。
  export function findDirectChildUnder(ancestor: Element, descendant: Element): Element | null {
    if (ancestor === descendant) {
      return descendant;
    }
    let current: Element | null = descendant;
    while (current !== null && current.parentElement !== ancestor) {
      current = current.parentElement;
    }
    return current;
  }

  // startから祖先へ遡り、stopExclusiveの手前までの要素を返す。stopExclusiveがstartの祖先でなければ空にする。
  // stopExclusiveに届かないまま集めた祖先を返すと、html要素まで目印が付き、無関係な祖先の幅まで変わるため。
  export function collectAncestorsUntil(start: Element | null, stopExclusive: Element): Element[] {
    const path: Element[] = [];
    let current = start;
    while (current !== null && current !== stopExclusive) {
      path.push(current);
      current = current.parentElement;
    }
    return current === stopExclusive ? path : [];
  }

  // 入力欄を探す。候補の優先順に探し、メッセージの内側にあるform等は応答の一部なので除く。
  export function findComposer(scope: Element): Element | null {
    for (const selector of COMPOSER_SELECTORS) {
      const composer = findFirstOutsideMessages(scope, selector);
      if (composer !== null) {
        return composer;
      }
    }
    for (const selector of COMPOSER_INPUT_SELECTORS) {
      const input = findFirstOutsideMessages(scope, selector);
      if (input === null) {
        continue;
      }
      const fromInput = input.closest(COMPOSER_FROM_INPUT_SELECTOR);
      if (fromInput !== null && scope.contains(fromInput) && fromInput !== scope) {
        return fromInput;
      }
      const parent = input.parentElement;
      return parent !== null && parent !== scope ? parent : input;
    }
    return null;
  }

  // scope内でselectorに一致し、メッセージの内側にない最初の要素を返す。
  function findFirstOutsideMessages(scope: Element, selector: string): Element | null {
    for (const candidate of scope.querySelectorAll(selector)) {
      if (candidate.closest(MESSAGE_SELECTOR) === null) {
        return candidate;
      }
    }
    return null;
  }

  // 入力欄の幅を決める枠を返す。画面下部の入力欄コンテナ、なければinput-containerがあればそれを使う。
  // どちらもなければ、子が1つだけの包み要素を最大5段まで遡る。子が複数ある要素まで遡ると、新規チャット画面で見出しごと狭めるため、そこで止める。
  // 実DOMでは会話の履歴が描画される前に.chat-containerの子がinput-containerだけになることがあり、遡ると履歴ごと狭めるため、input-containerで止める。
  export function findComposerFrame(scope: Element, composer: Element): Element | null {
    const start = composer.parentElement;
    if (start === null || start === scope || !scope.contains(start)) {
      return null;
    }
    for (const selector of [BOTTOM_CONTAINER_SELECTOR, INPUT_CONTAINER_SELECTOR]) {
      const container = start.closest(selector);
      if (container !== null && container !== scope && scope.contains(container)) {
        return container;
      }
    }

    let frame = start;
    for (let depth = 0; depth < MAX_COMPOSER_FRAME_DEPTH; depth++) {
      const parent = frame.parentElement;
      if (
        parent === null ||
        parent === scope ||
        parent.children.length !== 1 ||
        parent.querySelector(MESSAGE_SELECTOR) !== null
      ) {
        break;
      }
      frame = parent;
    }
    return frame;
  }

  // Userメッセージの吹き出しを返す。見つからなければnull。
  export function findUserBubble(message: Element): Element | null {
    return message.querySelector(USER_BUBBLE_SELECTOR);
  }
}
