namespace UiChanger.ChatGpt {
  // ChatGptLayoutが使う部品。本番ではcreateDocumentDependenciesの実物を使い、単体テストでは偽物へ差し替える。
  export interface ChatGptLayoutDependencies {
    // 会話画面のmainを探す。見つからなければnull。
    readonly findMain: () => HTMLElement | null;
    // mainの幅（px）を測る。
    readonly measureMainWidth: (main: HTMLElement) => number;
    readonly tagger: Pick<ClassTagger, "apply" | "clear">;
    readonly style: Pick<LayoutStyleWriter, "apply" | "clear">;
    readonly frames: AnimationFrameApi;
    // 要素の追加・削除を知らせる監視を作る。
    readonly createMutationWatcher: (onChange: () => void) => Pick<MutationWatcher, "start" | "stop">;
    // mainのサイズ変化を知らせる監視を作る。
    readonly createResizeWatcher: (onResize: () => void) => Pick<ResizeWatcher, "observe" | "disconnect">;
  }

  // 実際のdocumentを使う部品一式を作る。content scriptの入口から使う。
  export function createDocumentDependencies(doc: Document = document): ChatGptLayoutDependencies {
    return {
      findMain: () => findConversationMain(doc),
      // clientWidthはpaddingを含みscrollbarを含まない。再計算とリサイズで同じ測り方を使い、値が交互に変わらないようにする。
      measureMainWidth: (main) => main.clientWidth,
      tagger: new ClassTagger(),
      style: new LayoutStyleWriter(doc.documentElement),
      frames: globalThis,
      createMutationWatcher: (onChange) => new MutationWatcher(hasAddedOrRemovedElement, onChange),
      createResizeWatcher: (onResize) => new ResizeWatcher(() => onResize()),
    };
  }

  // ChatGPTのSiteLayout実装。会話画面の検出、印の付与、寸法の書き込み、DOMとサイズの監視を結線する。
  // 各処理は部品へ任せ、このクラスはいつ再計算し、いつ撤去するかだけを決める。
  export class ChatGptLayout implements SiteLayout {
    private active = false;
    private status: LayoutStatus = "unavailable";
    // 最後の再計算で見つけたmain。リサイズ時の寸法の測定に使う。
    private main: HTMLElement | null = null;
    private readonly refreshThrottle: AnimationFrameThrottle;
    private readonly mutationWatcher: Pick<MutationWatcher, "start" | "stop">;
    private readonly resizeWatcher: Pick<ResizeWatcher, "observe" | "disconnect">;

    constructor(private readonly deps: ChatGptLayoutDependencies = createDocumentDependencies()) {
      this.refreshThrottle = new AnimationFrameThrottle(() => this.refresh(), deps.frames);
      // SPA遷移や回答の追加は要素の追加・削除として届く。連続する変更は1フレームに1回の再計算へまとめる。
      this.mutationWatcher = deps.createMutationWatcher(() => this.refreshThrottle.request());
      // サイドバー開閉とウィンドウ幅の変更はmainのサイズ変化として届く。寸法だけを同じフレーム内で更新する。
      this.resizeWatcher = deps.createResizeWatcher(() => this.updateMetrics());
    }

    enable(): void {
      this.active = true;
      this.mutationWatcher.start();
      this.refresh();
    }

    // 監視を止め、予約済みの再計算を取り消し、付けた印と属性をすべて外す。
    disable(): void {
      this.active = false;
      this.mutationWatcher.stop();
      this.refreshThrottle.cancel();
      this.detach();
    }

    getStatus(): LayoutStatus {
      return this.status;
    }

    // 会話画面を探し直し、印と寸法を反映する。会話画面でなくなった場合は何も残さない。
    private refresh(): void {
      if (!this.active) {
        return;
      }
      const main = this.deps.findMain();
      if (main === null) {
        this.detach();
        return;
      }
      this.main = main;
      this.resizeWatcher.observe(main);
      this.deps.tagger.apply(planLayoutTags(main));
      this.updateMetrics();
    }

    // 現在のmainの幅から寸法とcompact判定を書き込む。
    private updateMetrics(): void {
      if (!this.active || this.main === null) {
        return;
      }
      // 切り離されたmainの幅は0になり、一時的にcompactへ切り替わってしまう。測らずに探し直しを予約する。
      if (!this.main.isConnected) {
        this.refreshThrottle.request();
        return;
      }
      const metrics = calculateLayoutMetrics(this.deps.measureMainWidth(this.main));
      this.deps.style.apply(metrics);
      this.status = metrics.compact ? "compact" : "applied";
    }

    // サイズ監視を外し、印、属性、CSS変数を撤去する。
    private detach(): void {
      this.resizeWatcher.disconnect();
      this.deps.tagger.clear();
      this.deps.style.clear();
      this.main = null;
      this.status = "unavailable";
    }
  }
}
