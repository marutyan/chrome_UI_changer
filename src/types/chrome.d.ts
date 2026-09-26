// この拡張が使うChrome拡張APIだけを型付けする宣言。
// @types/chromeを追加せず、使うAPIの範囲をこのファイルで明示するために置く。

// chrome.storageの変更通知で渡される1キー分の新旧の値。
interface UiChangerStorageChange {
  oldValue?: unknown;
  newValue?: unknown;
}

// chrome.storage.onChangedへ登録するlistenerの型。登録と解除で同じ関数を渡すために名前を付ける。
type UiChangerStorageChangeListener = (
  changes: Record<string, UiChangerStorageChange>,
  areaName: string,
) => void;

// chrome.storage.localの読み書き。getは既定値付きのobjectを渡す形だけを使う。
interface UiChangerStorageArea {
  get(defaultValues: Record<string, unknown>): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
}

// chrome.storage.onChangedの登録と解除。
interface UiChangerStorageChangeEvent {
  addListener(listener: UiChangerStorageChangeListener): void;
  removeListener(listener: UiChangerStorageChangeListener): void;
}

// chrome.storage名前空間のうち、この拡張が使う部分。
interface UiChangerStorageApi {
  local: UiChangerStorageArea;
  onChanged: UiChangerStorageChangeEvent;
}

// chrome.runtime.onMessageへ登録するlistenerの型。trueを返すと非同期応答になるが、この拡張は同期応答だけを使う。
type UiChangerMessageListener = (
  message: unknown,
  sender: unknown,
  sendResponse: (response?: unknown) => void,
) => boolean | undefined;

// chrome.runtime.onMessageの登録と解除。
interface UiChangerMessageEvent {
  addListener(listener: UiChangerMessageListener): void;
  removeListener(listener: UiChangerMessageListener): void;
}

// chrome.tabs.queryが返すタブ情報。tabs権限がないためurlやtitleは使わず、idだけを読む。
interface UiChangerTab {
  id?: number;
}

// popupだけが使うchrome.tabsのAPI。どちらもtabs権限なしで使える。
interface UiChangerTabsApi {
  query(queryInfo: { active: boolean; currentWindow: boolean }): Promise<UiChangerTab[]>;
  sendMessage(tabId: number, message: unknown): Promise<unknown>;
}

declare const chrome: {
  storage: UiChangerStorageApi;
  // idは拡張のID。拡張の再読み込み・更新で古いcontent scriptの文脈が無効になるとundefinedになる。
  runtime: { id?: string; onMessage: UiChangerMessageEvent };
  tabs: UiChangerTabsApi;
};
