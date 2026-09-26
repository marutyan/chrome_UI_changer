namespace UiChanger.X {
  // XLayoutが使うブラウザの入口。本番ではdocumentとwindowを渡し、単体テストでは偽物のDOMとtimerを渡す。
  export interface XLayoutEnvironment {
    // 要素を探す起点（本番はdocument）。
    readonly root: ParentNode;
    // 属性を付けるhtml要素。ビューポートの変化もこの要素のサイズ変化で監視する。
    readonly documentElement: Element & { readonly clientWidth: number };
    readonly view: LayoutView;
    readonly location: { readonly href: string; readonly pathname: string };
    readonly frames: AnimationFrameApi;
    readonly timers: TimerApi;
    // 省略時はdom-watchers.tsの本番用（document.bodyのMutationObserver、ResizeObserver）を使う。
    readonly mutationEnvironment?: MutationWatcherEnvironment;
    readonly createResizeObserver?: ResizeObserverFactory;
  }

  // content scriptで使う本番の入口。XLayoutを作る時点のdocumentとwindowを使う。
  function createBrowserEnvironment(): XLayoutEnvironment {
    return {
      root: document,
      documentElement: document.documentElement,
      view: window,
      location: window.location,
      frames: globalThis,
      timers: globalThis,
    };
  }

  // XのSiteLayout実装。ライフサイクル（enable/disable）と監視の結線だけを担い、
  // 探索（layout-targets）、実測（layout-measurer）、判定（layout-mode）、タグ付け（class-tagger）、
  // html属性（document-layout-state）はそれぞれの部品へ任せる。
  export class XLayout implements SiteLayout {
    private readonly tagger = new ClassTagger();
    private readonly documentState: DocumentLayoutState;
    private readonly pageChanges: PageChangeClassifier;
    // DOM変更後の再タグ付け。待ち時間のtimerとフレーム予約をまとめて持つ。
    private readonly delayedRefresh: DelayedFrameTask;
    // リサイズ後の再計測。同じフレーム内の複数のリサイズ通知を1回にまとめる。
    private readonly remeasure: AnimationFrameThrottle;
    private readonly mutationWatcher: MutationWatcher;
    private readonly viewportWatcher: ResizeWatcher;
    // 左ナビの幅の変化（Xが88px⇄275pxを切り替える）を監視する。ビューポートの変化より後に描き直される場合に追従するため。
    private readonly headerWatcher: ResizeWatcher;
    // 最後に検出したDOM変更の種類。MutationWatcherの判定関数が書き、通知の処理で待ち時間を選ぶ。
    private lastChange: PageChangeKind = "structure";
    // 現在のモード。対象画面がない（レイアウトを適用していない）間はnull。
    private mode: LayoutMode | null = null;

    constructor(private readonly environment: XLayoutEnvironment = createBrowserEnvironment()) {
      const { documentElement, location, frames, timers } = environment;
      this.documentState = new DocumentLayoutState(documentElement);
      this.pageChanges = new PageChangeClassifier(() => location.href);
      this.delayedRefresh = new DelayedFrameTask(new AnimationFrameThrottle(() => this.refresh(), frames), timers);
      this.remeasure = new AnimationFrameThrottle(() => this.remeasureFromDom(), frames);
      this.mutationWatcher = new MutationWatcher(
        (records) => this.recordPageChange(records),
        () => this.delayedRefresh.schedule(REFRESH_DELAY_MS[this.lastChange]),
        environment.mutationEnvironment,
      );
      this.viewportWatcher = new ResizeWatcher(() => this.remeasure.request(), environment.createResizeObserver);
      this.headerWatcher = new ResizeWatcher(() => this.remeasure.request(), environment.createResizeObserver);
    }

    // 対象画面があれば同期的にレイアウトを適用し（中間の描画を出さない）、DOM変更とリサイズの監視を始める。
    enable(): void {
      this.pageChanges.reset();
      this.refresh();
      this.mutationWatcher.start();
      this.viewportWatcher.observe(this.environment.documentElement);
    }

    // 監視、待ち中のtimerとフレーム予約をすべて止めてから、付けたclassと属性を外す。
    disable(): void {
      this.mutationWatcher.stop();
      this.viewportWatcher.disconnect();
      this.headerWatcher.disconnect();
      this.delayedRefresh.cancel();
      this.remeasure.cancel();
      this.detach();
    }

    getStatus(): LayoutStatus {
      switch (this.mode) {
        case null:
          return "unavailable";
        case "wide":
          return "applied";
        case "compact":
          return "compact";
      }
    }

    // MutationWatcherの判定関数。再タグ付けが必要な変更なら種類を覚えて真を返す。
    private recordPageChange(records: readonly MutationRecord[]): boolean {
      const change = this.pageChanges.classify(records);
      if (change === null) {
        return false;
      }
      this.lastChange = change;
      return true;
    }

    // 対象画面を探し直してタグ付けと表示モードを更新する。対象画面がなくなっていれば標準表示へ戻す。
    private refresh(): void {
      const roots = findLayoutRoots(this.environment.root);
      if (roots === null) {
        this.detach();
        return;
      }
      this.documentState.setEnabled();
      this.tagger.apply(planTags(roots, this.environment.location.pathname));
      if (roots.header === null) {
        this.headerWatcher.disconnect();
      } else {
        this.headerWatcher.observe(roots.header);
      }
      this.updateMode(roots);
    }

    // リサイズ後の再計測。対象画面がない間は何もしない（対象画面の出現はDOM変更の監視が拾う）。
    private remeasureFromDom(): void {
      if (this.mode === null) {
        return;
      }
      const roots = findLayoutRoots(this.environment.root);
      if (roots !== null) {
        this.updateMode(roots);
      }
    }

    // 実測してモードを判定し、変わったときだけhtml属性を書き換える。
    private updateMode(roots: LayoutRoots): void {
      const measured = measureLayout(roots, this.environment.view, this.environment.documentElement);
      const next = resolveLayoutMode(measured.viewportWidthPx, {
        currentlyWide: this.mode === "wide",
        headerWidthPx: measured.headerWidthPx,
        hasSidebar: measured.hasSidebar,
      });
      if (next !== this.mode) {
        this.mode = next;
        this.documentState.setLayoutMode(next);
      }
    }

    // 付けたclassと属性を外し、左ナビの監視をやめる。
    private detach(): void {
      this.headerWatcher.disconnect();
      this.tagger.clear();
      this.documentState.clear();
      this.mode = null;
    }
  }
}
