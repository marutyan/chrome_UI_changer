namespace UiChanger {
  // 失敗を記録する関数。content scriptでは失敗を握り潰さずconsoleへ出し、テストでは記録を差し替える。
  export type ErrorReporter = (message: string, error: unknown) => void;

  // 既定の失敗記録。どの拡張の出力か分かるよう接頭辞を付ける。
  const reportToConsole: ErrorReporter = (message, error) => {
    console.error(`[UI Changer] ${message}`, error);
  };

  // 1サイト分の設定とレイアウトの結線。設定を読み、ONならenable、OFFならdisableし、設定変更を購読して再読込なしに切り替える。
  // サイト実装が多重enable/disableを気にしなくて済むよう、状態が変わるときだけサイト実装を呼ぶ。
  export class SiteLifecycle {
    // 最後に分かった保存済みの設定。読み込み前と読み込み失敗時はfalseのまま標準表示を保つ。
    private enabledSetting = false;
    // layout.enable()が成功し、まだdisableしていない間だけtrue。
    private layoutActive = false;
    private unsubscribe: Unsubscribe | null = null;
    // start/stopのたびに進める番号。stop後に届いた古い読み込み結果を捨てるために使う。
    private session = 0;

    constructor(
      private readonly siteId: SiteId,
      private readonly layout: SiteLayout,
      private readonly store: SiteSettingsStore,
      private readonly reportError: ErrorReporter = reportToConsole,
    ) {}

    // 設定の購読と初回読み込みを始める。すでに開始済みなら何もしない。
    async start(): Promise<void> {
      if (this.unsubscribe !== null) {
        return;
      }
      const session = ++this.session;
      // 読み込み中に届いた変更通知の方が新しいため、そのときは読み込み結果を使わない。
      let changedDuringLoad = false;
      this.unsubscribe = this.store.subscribeEnabled(this.siteId, (enabled) => {
        changedDuringLoad = true;
        this.applySetting(enabled);
      });

      try {
        const enabled = await this.store.loadEnabled(this.siteId);
        if (session === this.session && !changedDuringLoad) {
          this.applySetting(enabled);
        }
      } catch (error) {
        if (session === this.session) {
          this.reportError("Failed to load the setting; keeping the standard layout.", error);
        }
      }
    }

    // 購読を解除し、レイアウトを外して標準表示へ戻す。
    // 拡張との接続が切れた後はchrome APIの購読解除が失敗しうるため、失敗は記録するだけにして標準表示へ戻す処理を続ける。
    stop(): void {
      if (this.unsubscribe === null) {
        return;
      }
      const unsubscribe = this.unsubscribe;
      this.unsubscribe = null;
      this.session++;
      try {
        unsubscribe();
      } catch (error) {
        this.reportError("Failed to unsubscribe from the setting.", error);
      }
      this.applySetting(false);
    }

    // popupへ返す現在の状態。レイアウトが効いていない間はサイト実装へ問い合わせず"unavailable"とする。
    getSnapshot(): StatusResponse {
      return {
        siteId: this.siteId,
        enabled: this.enabledSetting,
        status: this.layoutActive ? this.readLayoutStatus() : "unavailable",
      };
    }

    // 設定値をレイアウトへ反映する。値が変わらない通知では何もしない。
    private applySetting(enabled: boolean): void {
      this.enabledSetting = enabled;
      if (enabled === this.layoutActive) {
        return;
      }
      if (enabled) {
        this.enableLayout();
      } else {
        this.disableLayout();
      }
    }

    // enableが途中で失敗した場合も、付与済みの変更を残さないようdisableで片付ける。
    private enableLayout(): void {
      try {
        this.layout.enable();
        this.layoutActive = true;
      } catch (error) {
        this.reportError("Failed to enable the layout; restoring the standard layout.", error);
        this.disableLayout();
      }
    }

    // disableの失敗は記録するだけにし、状態はOFFとして扱う。
    private disableLayout(): void {
      this.layoutActive = false;
      try {
        this.layout.disable();
      } catch (error) {
        this.reportError("Failed to disable the layout.", error);
      }
    }

    // サイト実装の状態を読む。読み取りに失敗したら何もしていない扱いにする。
    private readLayoutStatus(): LayoutStatus {
      try {
        return this.layout.getStatus();
      } catch (error) {
        this.reportError("Failed to read the layout status.", error);
        return "unavailable";
      }
    }
  }
}
