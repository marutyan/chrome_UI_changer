namespace UiChanger.Popup {
  // フッターに出す現在タブの状態の種類。popup.cssはこの値をdata-state属性から読んで見た目を切り替える。
  // "checking": 問い合わせ中。"active": 適用中。"standard": 設定がOFF。"compact": 画面が狭く標準表示。
  // "unavailable": 対象サイトだが対象画面を特定できない。"unsupported": 応答がなく対象外のタブ。
  export type TabState = "checking" | "active" | "standard" | "compact" | "unavailable" | "unsupported";

  // フッターと行の強調に必要な表示内容。DOMを触らずに判定だけを行い、単体テストできるようにする。
  export interface TabStatusView {
    readonly state: TabState;
    readonly message: string;
    // 現在タブのサイト。popupで該当する行を強調するために使う。対象外ならnull。
    readonly currentSiteId: SiteId | null;
  }

  // popupを開いた直後、応答を待っている間の表示。
  export const CHECKING_TAB_STATUS: TabStatusView = {
    state: "checking",
    message: "Checking this tab…",
    currentSiteId: null,
  };

  // content scriptの応答を表示内容へ変換する。応答がない(null)タブは対象外として扱う。
  export function describeTabStatus(response: StatusResponse | null): TabStatusView {
    if (response === null) {
      return { state: "unsupported", message: "This tab is not a supported site", currentSiteId: null };
    }
    const currentSiteId = response.siteId;
    if (!response.enabled) {
      return { state: "standard", message: "This tab: Standard layout", currentSiteId };
    }
    switch (response.status) {
      case "applied":
        return { state: "active", message: "This tab: Active", currentSiteId };
      case "compact":
        return {
          state: "compact",
          message: "This tab: Standard layout (window too narrow)",
          currentSiteId,
        };
      case "unavailable":
        return { state: "unavailable", message: "This tab: Page not supported", currentSiteId };
    }
  }

  // popupで切り替えた設定が現在タブのcontent scriptへ届いたかを判定する。
  // 別サイトのタブや対象外のタブでは待つ必要がないため、届いたものとして扱う。
  export function isToggleReflected(
    response: StatusResponse | null,
    toggledSiteId: SiteId,
    enabled: boolean,
  ): boolean {
    return response === null || response.siteId !== toggledSiteId || response.enabled === enabled;
  }
}
