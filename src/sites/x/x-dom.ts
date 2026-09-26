namespace UiChanger.X {
  // Xの画面要素を探すselectorの単一情報源。探索、変更監視、テストはすべてここを参照する。
  // XはReact Native for Webで描画され、`css-*`や`r-*`のclass名はdeployごとに変わるため、
  // data-testidとARIA属性だけを使う（方針はdocs/sites/x.md）。
  export const SELECTORS = {
    MAIN: 'main[role="main"], main',
    HEADER: 'header[role="banner"]',
    PRIMARY_COLUMN: 'div[data-testid="primaryColumn"]',
    SIDEBAR_COLUMN: 'div[data-testid="sidebarColumn"]',
    // タイムラインの区画。画面や言語で候補が変わるため複数を並べ、主カラム内で最初に見つかったものを使う。
    TIMELINE_CONTAINER: [
      'section[role="region"]',
      'div[aria-label*="Timeline" i]',
      'div[aria-label*="タイムライン" i]',
      'div[data-testid="primaryColumn"] section',
    ].join(","),
    TWEET: 'article[data-testid="tweet"]',
    TWEET_TEXT: 'div[data-testid="tweetText"]',
    // 長文記事（X Articles、note）。A/Bテストで並行運用される候補をまとめる。
    ARTICLE: [
      'article[data-testid="article"]',
      'div[data-testid="article-container"]',
      'div[data-testid="twitter-article"]',
      'div[data-testid="articleDraft"]',
      'div[data-testid="note"]',
    ].join(","),
    // 追加・削除されたときにタグ付けと再計測をやり直す要素。無限スクロールのセル追加とSPA遷移での差し替えを拾う。
    SIGNIFICANT_MUTATION: [
      '[data-testid="primaryColumn"]',
      '[data-testid="sidebarColumn"]',
      '[data-testid="cellInnerDiv"]',
      "main",
      '[role="main"]',
    ].join(","),
  } as const;

  // X用CSS（content.css）が参照するため要素へ付けるclass名。disableではこの一覧のclassをすべて外す。
  export const CLASS_NAMES = {
    APP_ROW: "uic-x-app-row",
    // 主カラムからmainまでの包み要素すべて。wideで幅をmainいっぱいにする。
    MAIN_WRAPPER: "uic-x-main-wrapper",
    // 包み要素のうち主カラムの直接の親（主カラムとサイドバーを横に並べる行）。wideで余白とgapをここにだけ付ける。
    MAIN_ROW: "uic-x-main-row",
    PRIMARY_COLUMN: "uic-x-primary-column",
    SIDEBAR_COLUMN: "uic-x-sidebar-column",
    // タイムラインの区画と、主カラムまでのその祖先。Xが途中の要素へ付ける最大幅600pxを外すため、祖先にも付ける。
    TIMELINE_WRAPPER: "uic-x-timeline-wrapper",
    TWEET: "uic-x-tweet",
    TWEET_TEXT: "uic-x-tweet-text",
    ARTICLE: "uic-x-article",
    ARTICLE_CONTENT: "uic-x-article-content",
    STATUS_DETAIL: "uic-x-status-detail",
  } as const;

  // CLASS_NAMESの値の型。タグ付け計画のキーに使い、一覧にないclassを付けられないようにする。
  export type XClassName = (typeof CLASS_NAMES)[keyof typeof CLASS_NAMES];

  // 付与と撤去の対象となる全class名。CLASS_NAMESから導き、一覧を二重に持たない。
  export const ALL_CLASS_NAMES: readonly XClassName[] = Object.values(CLASS_NAMES);

  // html要素へ付ける属性。content.cssの全規則はENABLEDの下に置き、LAYOUTでwide/compactを切り替える。
  export const HTML_ATTRIBUTES = {
    ENABLED: "data-uic-x-enabled",
    LAYOUT: "data-uic-x-layout",
  } as const;
}
