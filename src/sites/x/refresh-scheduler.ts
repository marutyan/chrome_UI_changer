namespace UiChanger.X {
  // 再タグ付けが必要になったDOM変更の種類。"navigation"はSPA遷移（URLの変化）、"structure"は主要な要素の追加・削除。
  export type PageChangeKind = "navigation" | "structure";

  // 変更の種類ごとに、最後の変更から再タグ付けまで待つ時間（ms）。
  // 遷移直後は早く追従し、無限スクロール中のセル追加は落ち着くまでまとめる。
  export const REFRESH_DELAY_MS: Readonly<Record<PageChangeKind, number>> = {
    navigation: 50,
    structure: 200,
  };

  // setTimeoutの呼び出し口。テストで偽物を渡せるよう、windowを直接参照せずinterface越しに使う。
  export interface TimerApi {
    setTimeout(callback: () => void, delayMs: number): number;
    clearTimeout(handle: number): void;
  }

  // MutationWatcherの判定関数の中身。URLの変化と主要な要素の追加・削除を見分ける。
  // 直前に見たURLを覚えるため状態を持つ。enableのたびにresetで現在のURLへ合わせる。
  export class PageChangeClassifier {
    private lastUrl: string;

    constructor(private readonly readUrl: () => string) {
      this.lastUrl = readUrl();
    }

    reset(): void {
      this.lastUrl = this.readUrl();
    }

    // 再タグ付けが必要な変更ならその種類を、不要ならnullを返す。URLの変化を優先する。
    classify(records: readonly MutationRecord[]): PageChangeKind | null {
      const url = this.readUrl();
      if (url !== this.lastUrl) {
        this.lastUrl = url;
        return "navigation";
      }
      return isStructuralMutation(records) ? "structure" : null;
    }
  }

  // 最後の要求から指定時間待ち、次のフレームで処理を1回だけ実行する。
  // 待ち時間のtimerとフレームの予約を両方持ち、cancelでどちらも取り消す（無効化後に処理が走らないようにする）。
  export class DelayedFrameTask {
    private timer: number | null = null;

    constructor(
      private readonly frame: AnimationFrameThrottle,
      private readonly timers: TimerApi,
    ) {}

    // 待ち中の要求があれば取り消し、delayMs後にフレームを予約し直す。
    schedule(delayMs: number): void {
      this.clearTimer();
      this.timer = this.timers.setTimeout(() => {
        this.timer = null;
        this.frame.request();
      }, delayMs);
    }

    cancel(): void {
      this.clearTimer();
      this.frame.cancel();
    }

    isPending(): boolean {
      return this.timer !== null || this.frame.isPending();
    }

    private clearTimer(): void {
      if (this.timer !== null) {
        this.timers.clearTimeout(this.timer);
        this.timer = null;
      }
    }
  }
}
