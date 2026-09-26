// popupページ（chrome-extension://<id>/popup.html）を開いて操作するhelper。
// ここで使うUiChangerはpopup.jsがpopupページへ定義するもので、page.evaluateの中でだけ参照できる。
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";

// popupの行とフッターを操作する。行はdata-site-id、フッターは#tab-statusで探す。
export class PopupPage {
  constructor(readonly page: Page) {}

  // popupを開く。currentTabを渡すと、そのタブを前面にしてからpopupを読み込み、popupの「現在タブ」をcurrentTabにする。
  // 実際のpopupと同じくtabs.query({ active: true, currentWindow: true })で判定させ、本番コードにテスト用の分岐を入れないための手順。
  static async open(
    context: BrowserContext,
    extensionId: string,
    options: { currentTab?: Page } = {},
  ): Promise<PopupPage> {
    const page = await context.newPage();
    await options.currentTab?.bringToFront();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const popup = new PopupPage(page);
    await expect(popup.tabStatus).not.toHaveAttribute("data-state", "checking");
    if (options.currentTab !== undefined) {
      await popup.expectCurrentTabIsNotPopup();
    }
    return popup;
  }

  // サイト1行分の要素。
  siteRow(siteId: string): Locator {
    return this.page.locator(`[data-site-id="${siteId}"]`);
  }

  // サイトのON/OFFを切り替えるcheckbox。
  siteToggle(siteId: string): Locator {
    return this.siteRow(siteId).locator('input[data-field="toggle"]');
  }

  // 描画された全サイトの行。
  get siteRows(): Locator {
    return this.page.locator("#site-list [data-site-id]");
  }

  // 現在タブの状態を表示するフッター。
  get tabStatus(): Locator {
    return this.page.locator("#tab-status");
  }

  // chrome.storage.localの全内容を返す。保存形式（キー名と値）を確かめるために使う。
  async readStoredValues(): Promise<Record<string, unknown>> {
    return this.page.evaluate(() => {
      const getAll = chrome.storage.local.get as unknown as (keys: null) => Promise<Record<string, unknown>>;
      return getAll.call(chrome.storage.local, null);
    });
  }

  // 開いている全タブへ状態を問い合わせ、応答したcontent scriptの応答だけを返す。
  // popupの現在タブとは無関係に、各サイトのcontent scriptが注入され応答するかを確かめるために使う。
  async requestStatusFromAllTabs(): Promise<UiChanger.StatusResponse[]> {
    return this.page.evaluate(async () => {
      const queryAll = chrome.tabs.query as unknown as (info: object) => Promise<UiChangerTab[]>;
      const tabs = await queryAll.call(chrome.tabs, {});
      const responses = await Promise.all(
        tabs.map((tab) =>
          tab.id === undefined
            ? null
            : chrome.tabs
                .sendMessage(tab.id, UiChanger.createStatusRequest())
                .then(UiChanger.parseStatusResponse, () => null),
        ),
      );
      return responses.filter((response): response is UiChanger.StatusResponse => response !== null);
    });
  }

  // siteIdのcontent scriptが開いているタブのうち1つで状態問い合わせへ応答するまで待つ。応答すれば設定の読み込みと最初の適用が終わっている。
  // サイトのfixtureを開いた直後に使う。同じサイトのタブを1つだけ開いている前提で、2つ以上が応答すると待ち続けて失敗する。
  async waitForSiteContentScript(siteId: UiChanger.SiteId): Promise<void> {
    await expect
      .poll(async () => (await this.requestStatusFromAllTabs()).filter((response) => response.siteId === siteId).length)
      .toBe(1);
  }

  // popupの現在タブがpopup自身ではないことを確かめる。前面化に失敗したままテストが進むのを防ぐ。
  private async expectCurrentTabIsNotPopup(): Promise<void> {
    const sameTab = await this.page.evaluate(async () => {
      const getCurrent = (chrome.tabs as unknown as { getCurrent(): Promise<UiChangerTab | undefined> }).getCurrent;
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      const current = await getCurrent.call(chrome.tabs);
      return active?.id === current?.id;
    });
    expect(sameTab, "currentTab should be the active tab while the popup loads").toBe(false);
  }
}
