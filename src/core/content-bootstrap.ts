namespace UiChanger {
  // サイトのcontent scriptの合成ルート。chrome.storageの設定、ライフサイクル、popupへの状態応答、拡張との接続確認を結線する。
  // 各サイトのindex.tsはこの関数へSiteIdとSiteLayoutを渡すだけにし、結線の手順をサイト間でそろえる。
  export function startSiteContentScript(siteId: SiteId, layout: SiteLayout): void {
    const store = new ChromeStorageSiteSettingsStore(chrome.storage);
    const lifecycle = new SiteLifecycle(siteId, layout, store);
    // 設定の読み込み中に問い合わせが来ても応答できるよう、先に登録する。
    listenForStatusRequests(chrome.runtime.onMessage, () => lifecycle.getSnapshot());
    // 拡張の再読み込み・更新で取り残されたら、設定もpopupも届かなくなるため、レイアウトを外して標準表示へ戻す。
    new ExtensionContextWatcher(() => lifecycle.stop()).start();
    void lifecycle.start();
  }
}
