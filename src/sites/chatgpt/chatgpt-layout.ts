namespace UiChanger.ChatGpt {
  // 仮実装: ChatGPTのレイアウト。共通基盤のbuildとテストを通すためだけに置いており、DOMには何もしない。
  // ChatGPTの移植担当が移行元のLayoutControllerを基に置き換える。
  export class ChatGptLayout implements SiteLayout {
    enable(): void {}

    disable(): void {}

    // 対象画面を特定する処理がまだないため、常に「対象画面を特定できない」を返す。
    getStatus(): LayoutStatus {
      return "unavailable";
    }
  }
}
