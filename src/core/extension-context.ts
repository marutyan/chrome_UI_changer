namespace UiChanger {
  // 拡張との接続を確かめる間隔（ms）。拡張の再読み込み・更新はページへイベントを送らないため、タブを見たまま操作しない場合は定期的な確認でしか気付けない。
  // 利用者が再読み込み後にpopupを開くまでの数秒より短くし、確認はプロパティを1回読むだけなので2秒ごとでも負荷はない。非表示タブではChromeがtimerを間引く。
  export const EXTENSION_CONTEXT_CHECK_INTERVAL_MS = 2000;

  // 定期確認を待たずに接続を確かめるページのイベント。タブへ戻る（visibilitychange）、ウィンドウへ戻る（focus）、bfcacheから戻る（pageshow）ときに発生する。
  const EXTENSION_CONTEXT_CHECK_EVENTS = ["visibilitychange", "focus", "pageshow"] as const;

  // ExtensionContextWatcherが使うブラウザの入口。テストでは接続状態、イベント、timerを偽物へ差し替える。
  export interface ExtensionContextEnvironment {
    // 拡張との接続が生きていればtrue。
    isContextValid(): boolean;
    // visibilitychangeはdocumentから、focusとpageshowはwindowで発生し、どれもwindowで受け取れる。
    readonly events: Pick<EventTarget, "addEventListener" | "removeEventListener">;
    readonly timers: {
      setInterval(callback: () => void, delayMs: number): number;
      clearInterval(handle: number): void;
    };
  }

  // 本番用の接続確認。拡張の再読み込み・更新・削除で古いcontent scriptの文脈が無効になると、chrome.runtime.idがundefinedになる。
  function isExtensionContextValid(): boolean {
    // 無効化後にchrome.runtime自体が参照できない場合も切断とみなすため、optional chainingで読む。
    return chrome.runtime?.id !== undefined;
  }

  // 本番用の入口。content scriptのwindowとtimerを使う。
  function createBrowserContextEnvironment(): ExtensionContextEnvironment {
    return {
      isContextValid: isExtensionContextValid,
      events: window,
      timers: globalThis,
    };
  }

  // 拡張の再読み込み・更新で取り残されたcontent scriptを検出し、一度だけonInvalidatedを呼ぶ。
  // 取り残されたscriptには設定の変更通知もpopupの問い合わせも届かないため、ページのイベントと定期確認で自分から確かめる。
  export class ExtensionContextWatcher {
    // 監視中だけ持つ、登録したイベントとtimerを外す関数。
    private stopWatching: (() => void) | null = null;

    constructor(
      private readonly onInvalidated: () => void,
      private readonly environment: ExtensionContextEnvironment = createBrowserContextEnvironment(),
    ) {}

    // 監視を始める。開始済みなら何もしない。
    start(): void {
      if (this.stopWatching !== null) {
        return;
      }
      const { events, timers } = this.environment;
      const check = (): void => this.check();
      for (const type of EXTENSION_CONTEXT_CHECK_EVENTS) {
        events.addEventListener(type, check);
      }
      const handle = timers.setInterval(check, EXTENSION_CONTEXT_CHECK_INTERVAL_MS);
      this.stopWatching = () => {
        for (const type of EXTENSION_CONTEXT_CHECK_EVENTS) {
          events.removeEventListener(type, check);
        }
        timers.clearInterval(handle);
      };
    }

    // 接続を確かめ、切れていれば監視を止めてからonInvalidatedを呼ぶ。監視していなければ何もしない。
    check(): void {
      if (this.stopWatching === null || this.environment.isContextValid()) {
        return;
      }
      this.stop();
      this.onInvalidated();
    }

    // 監視を止める。停止済みでも安全に呼べる。
    stop(): void {
      this.stopWatching?.();
      this.stopWatching = null;
    }

    isActive(): boolean {
      return this.stopWatching !== null;
    }
  }
}
