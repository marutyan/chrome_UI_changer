namespace UiChanger.Gemini {
  // 会話の列のどの要素へどの役割を付けるかの計画。DOMを読んで作るだけで、書き込みはDomTaggerが行う。
  export interface LayoutPlan {
    readonly roles: ReadonlyMap<Element, ReadonlySet<LayoutRole>>;
    // 本文ブロックを文書順に並べたもの。入力欄を本文の左端へ揃えるときの計測に使う。
    readonly textBlocks: readonly Element[];
    readonly composer: Element | null;
  }

  // 要素ごとの役割を集める入れ物。1つの要素が複数の役割を持つことがある（例: ターン自身がメッセージでもある）。
  class RoleCollector {
    readonly roles = new Map<Element, Set<LayoutRole>>();

    // elementへrolesを足す。
    add(element: Element, ...roles: LayoutRole[]): void {
      const current = this.roles.get(element) ?? new Set<LayoutRole>();
      for (const role of roles) {
        current.add(role);
      }
      this.roles.set(element, current);
    }

    // elementsのそれぞれへroleを足す。
    addAll(elements: Iterable<Element>, role: LayoutRole): void {
      for (const element of elements) {
        this.add(element, role);
      }
    }
  }

  // 会話の列（column）の中の全メッセージと入力欄について、役割の計画を作る。
  export function buildLayoutPlan(column: Element): LayoutPlan {
    const collector = new RoleCollector();
    const textBlocks: Element[] = [];

    for (const message of findMessages(column)) {
      const isAssistant = isAssistantMessage(message);
      planTurn(collector, column, message, isAssistant);
      if (isAssistant) {
        textBlocks.push(...planAssistantContent(collector, message));
      } else {
        planUserBubble(collector, message);
      }
    }

    const composer = findComposer(column);
    if (composer !== null) {
      planComposer(collector, column, composer);
    }

    return { roles: collector.roles, textBlocks, composer };
  }

  // ターン、キャンバス幅の枠、メッセージまでの経路、ターンから列までの祖先へ役割を付ける。
  function planTurn(collector: RoleCollector, column: Element, message: Element, isAssistant: boolean): void {
    const turn = findTurnElement(column, message);
    const frame = findDirectChildUnder(turn, message) ?? message;
    collector.add(turn, "turn");
    if (!isAssistant) {
      collector.add(turn, "user-turn");
    }
    collector.add(frame, "turn-frame");
    collector.addAll(collectAncestorsUntil(message.parentElement, frame), "width-path");
    collector.addAll(collectAncestorsUntil(turn.parentElement, column), "conversation-path");
    collector.add(message, isAssistant ? "assistant-message" : "user-message");
  }

  // Model応答の本文の親を探し、直下の子をtext/wideへ分け、wide block内のコード・表・画像へ役割を付ける。本文ブロックを返す。
  function planAssistantContent(collector: RoleCollector, message: Element): Element[] {
    const textBlocks: Element[] = [];
    for (const root of findContentRoots(message)) {
      collector.add(root, "content-root");
      for (const child of root.children) {
        if (classifyContentBlock(child) === "wide") {
          collector.add(child, "wide-block");
          planWideInner(collector, child);
        } else {
          collector.add(child, "text-block");
          textBlocks.push(child);
        }
      }
    }
    return textBlocks;
  }

  // wide blockの子孫のうち、幅と内部スクロールを調整する要素へ役割を付ける。
  function planWideInner(collector: RoleCollector, wideBlock: Element): void {
    collector.addAll(wideBlock.querySelectorAll(WIDE_INNER_SELECTOR), "wide-inner");
    collector.addAll(wideBlock.querySelectorAll(WIDE_TABLE_SELECTOR), "wide-table");
    collector.addAll(wideBlock.querySelectorAll(WIDE_SCROLLER_SELECTOR), "wide-scroller");
    collector.addAll(wideBlock.querySelectorAll(WIDE_MEDIA_SELECTOR), "wide-media");
  }

  // Userメッセージから吹き出しまでの間を全幅にし、吹き出しを右端へ寄せる役割を付ける。吹き出しがなければ何もしない。
  function planUserBubble(collector: RoleCollector, message: Element): void {
    const bubble = findUserBubble(message);
    if (bubble === null) {
      return;
    }
    collector.add(bubble, "user-bubble");
    collector.addAll(collectAncestorsUntil(bubble.parentElement, message), "user-path");
  }

  // 入力欄、その枠、枠から入力欄までの経路、入力欄の内側へ役割を付ける。
  function planComposer(collector: RoleCollector, column: Element, composer: Element): void {
    collector.add(composer, "composer");
    collector.addAll(composer.querySelectorAll(COMPOSER_INNER_SELECTOR), "composer-inner");
    const frame = findComposerFrame(column, composer);
    if (frame !== null) {
      collector.add(frame, "composer-frame");
      collector.addAll(collectAncestorsUntil(composer.parentElement, frame), "composer-path");
    }
  }
}
