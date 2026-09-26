namespace UiChanger {
  // サイトのcontent scriptの合成ルート。chrome.storageの設定、ライフサイクル、popupへの状態応答を結線する。
  // 各サイトのindex.tsはこの関数へSiteIdとSiteLayoutを渡すだけにし、結線の手順をサイト間でそろえる。
  export function startSiteContentScript(siteId: SiteId, layout: SiteLayout): void {
    const store = new ChromeStorageSiteSettingsStore(chrome.storage);
    const lifecycle = new SiteLifecycle(siteId, layout, store);
    // 設定の読み込み中に問い合わせが来ても応答できるよう、先に登録する。
    listenForStatusRequests(chrome.runtime.onMessage, () => lifecycle.getSnapshot());
    void lifecycle.start();
  }
}
