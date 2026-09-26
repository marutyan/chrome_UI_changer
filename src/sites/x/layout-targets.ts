namespace UiChanger.X {
  // レイアウトの骨格になる要素。findLayoutRootsが見つけ、タグ付けと実測の両方が使う。
  export interface LayoutRoots {
    // 主カラムを含むmain要素。mainがなければ主カラムの親要素。
    readonly mainRegion: Element;
    readonly primaryColumn: Element;
    readonly sidebarColumn: Element | null;
    // 左ナビ。ログイン画面などでは存在しない。
    readonly header: Element | null;
  }

  // classごとに付与する要素の一覧。ここにない要素からは、そのclassを外す。
  export type TagPlan = ReadonlyMap<XClassName, readonly Element[]>;

  // 対象画面の骨格を探す。主カラム（primaryColumn）がない画面（ログイン、DM、読み込み中など）はnullを返し、
  // レイアウトを一切適用しない。DOMを読むだけで書き込まない。
  export function findLayoutRoots(root: ParentNode): LayoutRoots | null {
    const primaryColumn = root.querySelector(SELECTORS.PRIMARY_COLUMN);
    if (primaryColumn === null) {
      return null;
    }
    const mainRegion = primaryColumn.closest(SELECTORS.MAIN) ?? primaryColumn.parentElement;
    if (mainRegion === null) {
      return null;
    }
    return {
      mainRegion,
      primaryColumn,
      sidebarColumn:
        mainRegion.querySelector(SELECTORS.SIDEBAR_COLUMN) ?? root.querySelector(SELECTORS.SIDEBAR_COLUMN),
      header: root.querySelector(SELECTORS.HEADER),
    };
  }

  // 骨格とURLのパスから、付与すべきclassと要素の組を作る。DOMを読むだけで書き込まない。
  // ツイート内部で対象にするのはツイートのルートと本文だけにし、写真・動画・カード・引用・アバターには付けない。
  export function planTags(roots: LayoutRoots, pathname: string): TagPlan {
    const { mainRegion, primaryColumn, sidebarColumn, header } = roots;
    const tweets = Array.from(mainRegion.querySelectorAll(SELECTORS.TWEET));
    const articles = Array.from(mainRegion.querySelectorAll(SELECTORS.ARTICLE));
    const appRow = header === null ? null : findAppRow(header, mainRegion);
    const mainWrappers = findWrappersBetween(mainRegion, primaryColumn);

    return new Map<XClassName, readonly Element[]>([
      [CLASS_NAMES.APP_ROW, appRow === null ? [] : [appRow]],
      [CLASS_NAMES.MAIN_WRAPPER, mainWrappers],
      // 内側から返すため、先頭が主カラムの直接の親になる。
      [CLASS_NAMES.MAIN_ROW, mainWrappers.slice(0, 1)],
      [CLASS_NAMES.PRIMARY_COLUMN, [primaryColumn]],
      [CLASS_NAMES.SIDEBAR_COLUMN, sidebarColumn === null ? [] : [sidebarColumn]],
      [CLASS_NAMES.TIMELINE_WRAPPER, findTimelineWrappers(primaryColumn)],
      [CLASS_NAMES.TWEET, tweets],
      [
        CLASS_NAMES.TWEET_TEXT,
        // ツイート内で最初の本文だけを対象にする。引用ツイートの本文は後に現れるため含まれない。
        tweets.flatMap((tweet) => tweet.querySelector(SELECTORS.TWEET_TEXT) ?? []),
      ],
      [CLASS_NAMES.ARTICLE, articles],
      [CLASS_NAMES.ARTICLE_CONTENT, articles.flatMap((article) => Array.from(article.children))],
      // ツイート詳細（/status/）の間だけ付ける。他の画面へ遷移したら外す。
      [CLASS_NAMES.STATUS_DETAIL, pathname.includes("/status/") ? [primaryColumn] : []],
    ]);
  }

  // タイムラインの区画を候補の優先順に探す。どの候補にも一致しなければnull。
  export function findTimelineContainer(primaryColumn: Element): Element | null {
    for (const selector of SELECTORS.TIMELINE_CONTAINERS) {
      const found = primaryColumn.querySelector(selector);
      if (found !== null) {
        return found;
      }
    }
    return null;
  }

  // 主カラムの中で最大幅を外す要素を、内側から順に重複なく返す。最初のセルの祖先（セル自身は含まない）と、
  // タイムラインの区画とその祖先を、主カラムの手前まで集める。Xの最大幅600pxの枠は区画の外側にも内側にもなり得るため
  // （ホームでは区画の親、候補の優先順が崩れた場合は選んだ要素の内側）、両方からたどってどちらでも外れるようにする。
  export function findTimelineWrappers(primaryColumn: Element): Element[] {
    const wrappers = new Set<Element>();
    const firstCell = primaryColumn.querySelector(SELECTORS.TIMELINE_CELL);
    if (firstCell !== null) {
      findWrappersBetween(primaryColumn, firstCell).forEach((element) => wrappers.add(element));
    }
    const timeline = findTimelineContainer(primaryColumn);
    if (timeline !== null) {
      [timeline, ...findWrappersBetween(primaryColumn, timeline)].forEach((element) => wrappers.add(element));
    }
    return [...wrappers];
  }

  // innerからouterまでの間にある中間の包み要素を、内側から順に返す（innerとouterは含まない）。
  // 主カラムからmainRegionまでの包み要素と、タイムラインから主カラムまでの祖先の両方に使う。
  // innerがouterの直下にある場合は空にする（主カラム自身を包み要素として扱わない）。
  export function findWrappersBetween(outer: Element, inner: Element): Element[] {
    const wrappers: Element[] = [];
    let current = inner.parentElement;
    while (current !== null && current !== outer) {
      wrappers.push(current);
      current = current.parentElement;
    }
    return current === outer ? wrappers : [];
  }

  // 左ナビとmainRegionを両方含む最も内側の祖先（Xの横並びの行）を返す。bodyとhtmlは対象にしない。
  function findAppRow(header: Element, mainRegion: Element): Element | null {
    let current = header.parentElement;
    while (current !== null && !isDocumentLevelElement(current)) {
      if (current.contains(mainRegion)) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  // bodyまたはhtmlか。ページ全体の要素へ横並びのCSSを当てないために使う。
  function isDocumentLevelElement(element: Element): boolean {
    const tagName = element.tagName.toLowerCase();
    return tagName === "body" || tagName === "html";
  }

  // Node.ELEMENT_NODEの値。単体テストのnode環境にはNodeがないため数値で持つ。
  const ELEMENT_NODE_TYPE = 1;

  // DOM変更の記録に、主カラム・サイドバー・セル・mainの追加または削除が含まれるかを判定する。
  // 初回描画やSPA遷移ではそれらを含む部分木がまとめて追加されるため、追加された要素自身だけでなく子孫も調べる。
  export function isStructuralMutation(records: readonly MutationRecord[]): boolean {
    return records.some(
      (record) => containsSignificantElement(record.addedNodes) || containsSignificantElement(record.removedNodes),
    );
  }

  // NodeListの中に、重要な要素そのもの、またはそれを子孫に持つ要素があるかを返す。
  function containsSignificantElement(nodes: NodeList): boolean {
    return Array.from(nodes).some((node) => {
      if (node.nodeType !== ELEMENT_NODE_TYPE) {
        return false;
      }
      const element = node as Element;
      return (
        element.matches(SELECTORS.SIGNIFICANT_MUTATION) ||
        element.querySelector(SELECTORS.SIGNIFICANT_MUTATION) !== null
      );
    });
  }
}
