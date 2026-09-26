namespace UiChanger.Popup {
  // 切り替え後、content scriptへ設定が届くまで状態を問い合わせ直す回数と間隔。
  // storageの変更通知は保存の完了より遅れて届くため、合計約1秒だけ待つ。
  const REFLECT_RETRY_COUNT = 10;
  const REFLECT_RETRY_INTERVAL_MS = 100;

  // 現在のウィンドウで選択中のタブへ状態を問い合わせる。応答がないタブ、不正な応答はnullにする。
  // tabs.queryとtabs.sendMessageはtabs権限なしで使え、URLを読まずに対象サイトかを判定できる。
  async function queryCurrentTabStatus(): Promise<StatusResponse | null> {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) {
      return null;
    }
    try {
      return parseStatusResponse(await chrome.tabs.sendMessage(tab.id, createStatusRequest()));
    } catch {
      // content scriptがないタブではsendMessageが「受信側がない」エラーでrejectする。これを対象外の合図として扱う。
      return null;
    }
  }

  // 切り替えた設定が現在タブへ反映されるまで問い合わせ、最後に得た状態を返す。
  async function waitForToggleReflected(
    siteId: SiteId,
    enabled: boolean,
  ): Promise<StatusResponse | null> {
    let response = await queryCurrentTabStatus();
    for (let attempt = 1; attempt < REFLECT_RETRY_COUNT; attempt++) {
      if (isToggleReflected(response, siteId, enabled)) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, REFLECT_RETRY_INTERVAL_MS));
      response = await queryCurrentTabStatus();
    }
    return response;
  }

  // popupの入口。行を描画し、保存済みの設定を読み、切り替えを保存し、現在タブの状態をフッターへ出す。
  async function initializePopup(): Promise<void> {
    const elements = findPopupElements(document);
    if (elements === null) {
      throw new Error("popup.html is missing #site-list, #site-row-template, or #tab-status.");
    }
    const store = new ChromeStorageSiteSettingsStore(chrome.storage);
    const toggles = renderSiteRows(elements, SITE_DEFINITIONS);
    renderTabStatus(elements, CHECKING_TAB_STATUS);

    // 問い合わせごとに進める番号。素早く切り替えたとき、先に始めた問い合わせの古い結果で表示を上書きしないために使う。
    let latestStatusRequest = 0;
    const showTabStatus = async (request: () => Promise<StatusResponse | null>): Promise<void> => {
      const requestNumber = ++latestStatusRequest;
      const response = await request();
      if (requestNumber === latestStatusRequest) {
        renderTabStatus(elements, describeTabStatus(response));
      }
    };

    await Promise.all(
      [...toggles].map(async ([siteId, toggle]) => {
        toggle.checked = await store.loadEnabled(siteId);
        // 保存値を読み込む前に操作されて既定値で上書きしないよう、読み込み後に操作を許可する。
        toggle.disabled = false;
        toggle.addEventListener("change", async () => {
          const enabled = toggle.checked;
          await store.saveEnabled(siteId, enabled);
          await showTabStatus(() => waitForToggleReflected(siteId, enabled));
        });
      }),
    );

    await showTabStatus(queryCurrentTabStatus);
  }

  void initializePopup();
}
