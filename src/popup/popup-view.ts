namespace UiChanger.Popup {
  // popup.htmlから取り出す要素。見た目を変えるときはpopup.htmlのid、template、data-field属性を保てばpopup.tsを変えずに済む。
  export interface PopupElements {
    readonly siteList: HTMLElement;
    readonly rowTemplate: HTMLTemplateElement;
    readonly tabStatus: HTMLElement;
  }

  // popup.htmlから必要な要素を探す。1つでも欠けていればnullを返す。
  export function findPopupElements(root: Document): PopupElements | null {
    const siteList = root.getElementById("site-list");
    const rowTemplate = root.getElementById("site-row-template");
    const tabStatus = root.getElementById("tab-status");
    if (siteList === null || !(rowTemplate instanceof HTMLTemplateElement) || tabStatus === null) {
      return null;
    }
    return { siteList, rowTemplate, tabStatus };
  }

  // templateからサイトごとの行を作ってsiteListへ追加し、サイトごとのcheckboxを返す。
  // 行の内容はSITE_DEFINITIONSから作り、サイト名、ホスト表示、ロゴをHTMLへ重複して書かない。
  export function renderSiteRows(
    elements: PopupElements,
    sites: readonly SiteDefinition[],
  ): Map<SiteId, HTMLInputElement> {
    const toggles = new Map<SiteId, HTMLInputElement>();
    for (const site of sites) {
      const row = elements.rowTemplate.content.firstElementChild?.cloneNode(true);
      if (!(row instanceof HTMLElement)) {
        throw new Error("site-row-template must contain one element.");
      }
      const toggle = row.querySelector('input[data-field="toggle"]');
      if (!(toggle instanceof HTMLInputElement)) {
        throw new Error('site-row-template must contain input[data-field="toggle"].');
      }
      row.dataset.siteId = site.id;
      setFieldText(row, "name", site.displayName);
      setFieldText(row, "host", site.hostLabel);
      setFieldImage(row, "logo", site.logoPath);
      elements.siteList.append(row);
      toggles.set(site.id, toggle);
    }
    return toggles;
  }

  // フッターの文言と状態を更新し、現在タブのサイトの行にdata-current="true"を付ける。
  export function renderTabStatus(elements: PopupElements, view: TabStatusView): void {
    elements.tabStatus.textContent = view.message;
    elements.tabStatus.dataset.state = view.state;
    for (const row of elements.siteList.querySelectorAll<HTMLElement>("[data-site-id]")) {
      if (row.dataset.siteId === view.currentSiteId) {
        row.dataset.current = "true";
      } else {
        delete row.dataset.current;
      }
    }
  }

  // 行の中のdata-field画像へロゴのパスを入れる。ロゴの対応はSITE_DEFINITIONSが持ち、HTMLへサイトごとに書かない。
  function setFieldImage(row: HTMLElement, field: string, src: string): void {
    const element = row.querySelector(`img[data-field="${field}"]`);
    if (element instanceof HTMLImageElement) {
      element.src = src;
    }
  }

  // 行の中のdata-field要素へ文字を入れる。要素がないtemplateでは、その項目を表示しないだけにする。
  function setFieldText(row: HTMLElement, field: string, text: string): void {
    const element = row.querySelector(`[data-field="${field}"]`);
    if (element !== null) {
      element.textContent = text;
    }
  }
}
