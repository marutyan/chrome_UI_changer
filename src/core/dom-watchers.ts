namespace UiChanger {
  // requestAnimationFrameの呼び出し口。テストで偽物を渡せるよう、windowを直接参照せずinterface越しに使う。
  export interface AnimationFrameApi {
    requestAnimationFrame(callback: () => void): number;
    cancelAnimationFrame(handle: number): void;
  }

  // 同じフレーム内に何度要求されても、次の描画前にcallbackを1回だけ呼ぶ。
  // DOM変更やリサイズが連続したときに再計算を間引くため、3サイト共通で使う。
  export class AnimationFrameThrottle {
    private handle: number | null = null;

    constructor(
      private readonly callback: () => void,
      private readonly frames: AnimationFrameApi = globalThis,
    ) {}

    // 次のフレームでの実行を予約する。予約済みなら何もしない。
    request(): void {
      if (this.handle !== null) {
        return;
      }
      this.handle = this.frames.requestAnimationFrame(() => {
        this.handle = null;
        this.callback();
      });
    }

    // 予約済みの実行を取り消す。disableのときに呼び、無効化後に再計算が走らないようにする。
    cancel(): void {
      if (this.handle === null) {
        return;
      }
      this.frames.cancelAnimationFrame(this.handle);
      this.handle = null;
    }

    isPending(): boolean {
      return this.handle !== null;
    }
  }

  // MutationWatcherが使うDOMの入口。テストではMutationObserverと監視対象を偽物へ差し替える。
  export interface MutationWatcherEnvironment {
    createObserver(callback: MutationCallback): Pick<MutationObserver, "observe" | "disconnect">;
    getRoot(): Node;
  }

  // 本番用の入口。bodyがまだない間に開始しても監視できるよう、bodyがなければdocumentElementを監視する。
  const DOCUMENT_MUTATION_ENVIRONMENT: MutationWatcherEnvironment = {
    createObserver: (callback) => new MutationObserver(callback),
    getRoot: () => document.body ?? document.documentElement,
  };

  // ページ全体の子要素の追加・削除を監視し、サイトが重要と判定した変更のときだけ通知する。
  // どの変更が重要かはサイトごとに違うため、判定関数isRelevantをサイト側から受け取る。
  export class MutationWatcher {
    private observer: Pick<MutationObserver, "observe" | "disconnect"> | null = null;

    constructor(
      private readonly isRelevant: (records: readonly MutationRecord[]) => boolean,
      private readonly onRelevantChange: () => void,
      private readonly environment: MutationWatcherEnvironment = DOCUMENT_MUTATION_ENVIRONMENT,
    ) {}

    // 監視を始める。開始済みなら何もしない。
    start(): void {
      if (this.observer !== null) {
        return;
      }
      this.observer = this.environment.createObserver((records) => {
        if (this.isRelevant(records)) {
          this.onRelevantChange();
        }
      });
      this.observer.observe(this.environment.getRoot(), { childList: true, subtree: true });
    }

    // 監視を止める。停止済みでも安全に呼べる。
    stop(): void {
      this.observer?.disconnect();
      this.observer = null;
    }

    isActive(): boolean {
      return this.observer !== null;
    }
  }

  // Elementの追加または削除を含むかを判定する。ChatGPTとGeminiが使い、テキストだけの変更では再計算しないようにする。
  export function hasAddedOrRemovedElement(records: readonly MutationRecord[]): boolean {
    return records.some(
      (record) => containsElement(record.addedNodes) || containsElement(record.removedNodes),
    );
  }

  // NodeListにElementが1つでも含まれるかを返す。
  function containsElement(nodes: NodeList): boolean {
    return Array.from(nodes).some((node) => node.nodeType === Node.ELEMENT_NODE);
  }

  // ResizeWatcherが使うResizeObserverの作り方。テストで偽物へ差し替える。
  export type ResizeObserverFactory = (
    callback: ResizeObserverCallback,
  ) => Pick<ResizeObserver, "observe" | "disconnect">;

  // 本番用の作り方。ブラウザのResizeObserverをそのまま使う。
  const createDocumentResizeObserver: ResizeObserverFactory = (callback) =>
    new ResizeObserver(callback);

  // 1つの要素のサイズ変化を監視する。対象がSPA遷移で差し替わったときは古い監視を外して付け替える。
  export class ResizeWatcher {
    private observer: Pick<ResizeObserver, "observe" | "disconnect"> | null = null;
    private target: Element | null = null;

    constructor(
      private readonly onResize: (entries: readonly ResizeObserverEntry[]) => void,
      private readonly createObserver: ResizeObserverFactory = createDocumentResizeObserver,
    ) {}

    // targetの監視を始める。同じ要素を監視中なら何もしない。
    observe(target: Element): void {
      if (this.target === target) {
        return;
      }
      this.disconnect();
      this.observer = this.createObserver((entries) => this.onResize(entries));
      this.observer.observe(target);
      this.target = target;
    }

    // 監視を外す。監視していなくても安全に呼べる。
    disconnect(): void {
      this.observer?.disconnect();
      this.observer = null;
      this.target = null;
    }

    observedTarget(): Element | null {
      return this.target;
    }
  }
}
