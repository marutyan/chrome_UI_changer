namespace UiChanger.Gemini {
  // GeminiLayoutが使うDOMとブラウザAPIの入口。本番はcreateDocumentDependencies()、テストでは偽物を渡す。
  // 監視部品の入口を省略すると、共通基盤の本番用の既定値を使う。
  export interface GeminiLayoutDependencies {
    // 会話画面を探し、目印の撤去漏れを探す範囲。
    readonly root: ParentNode;
    // 有効状態とCSS変数を書くhtml要素。
    readonly styleTarget: StyleTarget;
    readonly geometry: LayoutGeometry;
    readonly frames: AnimationFrameApi;
    readonly mutationEnvironment?: MutationWatcherEnvironment;
    readonly createResizeObserver?: ResizeObserverFactory;
    readonly reportError: ErrorReporter;
  }

  // 本番用の依存。content scriptのdocumentとwindowを使う。
  export function createDocumentDependencies(): GeminiLayoutDependencies {
    return {
      root: document,
      styleTarget: document.documentElement,
      geometry: DOCUMENT_LAYOUT_GEOMETRY,
      frames: globalThis,
      reportError: (message, error) => console.error(`[UI Changer] ${message}`, error),
    };
  }

  // GeminiのSiteLayout実装。会話画面の検出、目印の付与、寸法の計算と書き込みを、DOM変更とリサイズのたびに1フレーム1回行う。
  // ON/OFFの判断と多重呼び出しの防止は共通のSiteLifecycleが担い、このクラスは付与と撤去の順序だけを担う。
  export class GeminiLayout implements SiteLayout {
    private readonly tagger: DomTagger;
    private readonly styleWriter: LayoutStyleWriter;
    private readonly refreshThrottle: AnimationFrameThrottle;
    private readonly mutationWatcher: MutationWatcher;
    private readonly resizeWatcher: ResizeWatcher;
    // enableからdisableまでの間だけtrue。disable後に届いた監視の通知で再び書き込まないために使う。
    private active = false;
    private status: LayoutStatus = "unavailable";

    constructor(private readonly deps: GeminiLayoutDependencies = createDocumentDependencies()) {
      this.tagger = new DomTagger(deps.root);
      this.styleWriter = new LayoutStyleWriter(deps.styleTarget);
      this.refreshThrottle = new AnimationFrameThrottle(() => this.refreshSafely(), deps.frames);
      // disableの直前に届いて遅れて実行された通知で、OFFの間に再計算を予約しないようにする。
      const requestRefresh = (): void => {
        if (this.active) {
          this.refreshThrottle.request();
        }
      };
      // 入口がundefinedなら、共通部品の既定値（本番のMutationObserverとResizeObserver）が使われる。
      this.mutationWatcher = new MutationWatcher(hasAddedOrRemovedElement, requestRefresh, deps.mutationEnvironment);
      this.resizeWatcher = new ResizeWatcher(requestRefresh, deps.createResizeObserver);
    }

    // 監視を始める。popupの状態表示がすぐ正しくなるよう、最初の適用は同期で行う。
    enable(): void {
      this.active = true;
      this.mutationWatcher.start();
      this.refresh();
    }

    // 監視と予約済みの再計算を止め、付けた目印、属性、CSS変数をすべて外す。
    disable(): void {
      this.active = false;
      this.mutationWatcher.stop();
      this.resizeWatcher.disconnect();
      this.refreshThrottle.cancel();
      this.tagger.clear();
      this.styleWriter.clear();
      this.status = "unavailable";
    }

    getStatus(): LayoutStatus {
      return this.status;
    }

    // フレームごとの再計算。例外は握り潰さず記録し、次のDOM変更で再び試す。
    private refreshSafely(): void {
      try {
        this.refresh();
      } catch (error) {
        this.deps.reportError("Failed to refresh the Gemini layout.", error);
      }
    }

    // 会話画面を探し、目印と寸法を今のDOMへ合わせる。
    private refresh(): void {
      if (!this.active) {
        return;
      }
      const found = findConversationRegion(this.deps.root);
      if (found === null) {
        this.showStandardLayout();
        return;
      }

      const plan = buildLayoutPlan(found.column);
      this.tagger.apply(plan.roles);

      const measured = this.pickMeasuredElement(found);
      if (measured === null) {
        // 列が非表示で幅を測れない。0pxのような寸法を書かず、表示されてリサイズ通知が届くのを待つ。
        this.resizeWatcher.observe(found.column);
        this.writeUnavailable();
        return;
      }
      this.resizeWatcher.observe(measured);

      const metrics = calculateLayoutMetrics(this.deps.geometry.widthOf(measured));
      this.styleWriter.writeLayout(metrics);
      // 寸法を書いた後に測ることで、新しいキャンバス幅での本文の位置へ入力欄を揃える。
      this.styleWriter.writeComposerAlignment(metrics.compact ? null : this.measureComposerAlignment(plan));
      this.status = metrics.compact ? "compact" : "applied";
    }

    // 幅を測る要素を選ぶ。会話の列が幅を持たない場合（display: contents等）はメイン領域で代える。どちらも0ならnull。
    private pickMeasuredElement(found: ConversationRegion): Element | null {
      for (const candidate of [found.column, found.region]) {
        if (this.deps.geometry.widthOf(candidate) > 0) {
          return candidate;
        }
      }
      return null;
    }

    // 入力欄を本文の親の左端と幅へ揃える値を測る。入力欄か本文の親がなければnull。
    private measureComposerAlignment(plan: LayoutPlan): ComposerAlignment | null {
      if (plan.composer === null) {
        return null;
      }
      const anchor = this.deps.geometry.readComposerAnchor(plan.composer, plan.contentRoots);
      return anchor === null ? null : calculateComposerAlignment(anchor);
    }

    // 会話画面でなくなったとき、目印と寸法を外して標準表示へ戻す。DOMの監視は続け、会話画面へ戻ったら再び適用する。
    private showStandardLayout(): void {
      this.resizeWatcher.disconnect();
      this.tagger.clear();
      this.writeUnavailable();
    }

    // 寸法と入力欄の揃えを外し、状態を「対象画面を特定できない」にする。
    private writeUnavailable(): void {
      this.styleWriter.writeLayout(null);
      this.styleWriter.writeComposerAlignment(null);
      this.status = "unavailable";
    }
  }
}
