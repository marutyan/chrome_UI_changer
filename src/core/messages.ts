namespace UiChanger {
  // popupからcontent scriptへ状態を問い合わせるメッセージのtype。他の拡張や将来のメッセージと区別できる名前にする。
  export const STATUS_REQUEST_TYPE = "uiChanger/getStatus";

  // popupが現在タブへ送る状態問い合わせ。
  export interface StatusRequest {
    readonly type: typeof STATUS_REQUEST_TYPE;
  }

  // content scriptが状態問い合わせへ返す応答。enabledは保存済みの設定、statusはサイト実装の現在の状態。
  export interface StatusResponse {
    readonly siteId: SiteId;
    readonly enabled: boolean;
    readonly status: LayoutStatus;
  }

  // LayoutStatusの全値。応答の検証で使う。
  const LAYOUT_STATUSES: readonly LayoutStatus[] = ["applied", "compact", "unavailable"];

  // 状態問い合わせのメッセージを作る。popupが送る値の形をここで固定する。
  export function createStatusRequest(): StatusRequest {
    return { type: STATUS_REQUEST_TYPE };
  }

  // 受け取ったメッセージが状態問い合わせかを判定する。content scriptは他のメッセージに応答しない。
  export function isStatusRequest(message: unknown): message is StatusRequest {
    return (
      typeof message === "object" &&
      message !== null &&
      (message as { type?: unknown }).type === STATUS_REQUEST_TYPE
    );
  }

  // content scriptの応答を検証し、形が正しいときだけStatusResponseとして返す。popupは不正な応答を「対象外」と同じに扱う。
  export function parseStatusResponse(value: unknown): StatusResponse | null {
    if (typeof value !== "object" || value === null) {
      return null;
    }
    const candidate = value as { siteId?: unknown; enabled?: unknown; status?: unknown };
    if (
      !isSiteId(candidate.siteId) ||
      typeof candidate.enabled !== "boolean" ||
      !LAYOUT_STATUSES.some((status) => status === candidate.status)
    ) {
      return null;
    }
    return {
      siteId: candidate.siteId,
      enabled: candidate.enabled,
      status: candidate.status as LayoutStatus,
    };
  }
}
