namespace UiChanger {
  // サイトのレイアウトが今どう効いているかを表す値。popupの状態表示の元になる。
  // "applied": 横長レイアウトを適用中。
  // "compact": 対象画面は見つかったが、画面が狭いため標準表示に戻している。
  // "unavailable": 対象画面を特定できず、何もしていない。
  export type LayoutStatus = "applied" | "compact" | "unavailable";

  // 各サイトのレイアウト実装が満たすinterface。ライフサイクルはこのinterfaceだけを通してサイト実装を操作する。
  // enableはOFFからONへ、disableはONからOFFへ変わるときだけ呼ばれる。disableでは付与したclass、属性、CSS変数、Observerをすべて外す。
  // getStatusはONの間だけ意味を持ち、OFFの間の値はpopupでは使わない。
  export interface SiteLayout {
    enable(): void;
    disable(): void;
    getStatus(): LayoutStatus;
  }
}
