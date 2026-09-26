namespace UiChanger {
  // 設定が未保存または不正な値のときに使う既定値。全サイトを最初からONにする。
  export const DEFAULT_SITE_ENABLED = true;

  // 購読を解除する関数。subscribe系のAPIが返し、呼び出し側が不要になった時点で呼ぶ。
  export type Unsubscribe = () => void;

  // サイト別ON/OFF設定の読み書きと変更購読。popupとcontent scriptがchrome.storageへ直接依存しないためのinterface。
  export interface SiteSettingsStore {
    // 保存済みの値を返す。未保存や不正な値は既定値にする。読み込み自体の失敗はrejectで伝える。
    loadEnabled(siteId: SiteId): Promise<boolean>;
    saveEnabled(siteId: SiteId, enabled: boolean): Promise<void>;
    // 指定サイトの値が変わったときだけlistenerを呼ぶ。
    subscribeEnabled(siteId: SiteId, listener: (enabled: boolean) => void): Unsubscribe;
  }

  // サイトごとの保存キーを返す。キーの形式をこの関数だけに置き、サイト間で設定が混ざらないようにする。
  export function siteEnabledStorageKey(siteId: SiteId): string {
    return `layoutEnabled.${siteId}`;
  }

  // 保存値を真偽値へそろえる。読み込みと変更通知で同じ規則を使うための関数。
  export function normalizeEnabled(value: unknown): boolean {
    return typeof value === "boolean" ? value : DEFAULT_SITE_ENABLED;
  }

  // chrome.storage.localを使う本番用の実装。storage APIは引数で受け取り、テストでは偽物を渡せるようにする。
  export class ChromeStorageSiteSettingsStore implements SiteSettingsStore {
    constructor(private readonly storage: UiChangerStorageApi) {}

    async loadEnabled(siteId: SiteId): Promise<boolean> {
      const key = siteEnabledStorageKey(siteId);
      const stored = await this.storage.local.get({ [key]: DEFAULT_SITE_ENABLED });
      return normalizeEnabled(stored[key]);
    }

    async saveEnabled(siteId: SiteId, enabled: boolean): Promise<void> {
      await this.storage.local.set({ [siteEnabledStorageKey(siteId)]: enabled });
    }

    subscribeEnabled(siteId: SiteId, listener: (enabled: boolean) => void): Unsubscribe {
      const key = siteEnabledStorageKey(siteId);
      const handleChanged: UiChangerStorageChangeListener = (changes, areaName) => {
        if (areaName !== "local") {
          return;
        }
        const change = changes[key];
        if (change !== undefined) {
          // キーが削除された場合もnewValueがundefinedになり、既定値へ戻ったものとして通知する。
          listener(normalizeEnabled(change.newValue));
        }
      };
      this.storage.onChanged.addListener(handleChanged);
      return () => this.storage.onChanged.removeListener(handleChanged);
    }
  }

  // メモリ上に値を持つテスト用の実装。chrome.storageと同じく、値が実際に変わったときだけ同期的に通知する。
  export class InMemorySiteSettingsStore implements SiteSettingsStore {
    private readonly values = new Map<SiteId, boolean>();
    private readonly listeners = new Map<SiteId, Set<(enabled: boolean) => void>>();

    constructor(initialValues: Partial<Record<SiteId, boolean>> = {}) {
      for (const site of SITE_DEFINITIONS) {
        const value = initialValues[site.id];
        if (value !== undefined) {
          this.values.set(site.id, value);
        }
      }
    }

    async loadEnabled(siteId: SiteId): Promise<boolean> {
      return this.values.get(siteId) ?? DEFAULT_SITE_ENABLED;
    }

    async saveEnabled(siteId: SiteId, enabled: boolean): Promise<void> {
      // 未保存のキーへの初回保存はchrome.storageと同じく変更として通知するため、既定値で補わずに比べる。
      const previous = this.values.get(siteId);
      this.values.set(siteId, enabled);
      if (previous === enabled) {
        return;
      }
      for (const listener of [...(this.listeners.get(siteId) ?? [])]) {
        listener(enabled);
      }
    }

    subscribeEnabled(siteId: SiteId, listener: (enabled: boolean) => void): Unsubscribe {
      const siteListeners = this.listeners.get(siteId) ?? new Set<(enabled: boolean) => void>();
      siteListeners.add(listener);
      this.listeners.set(siteId, siteListeners);
      return () => {
        siteListeners.delete(listener);
      };
    }

    // 現在の購読数を返す。購読解除の漏れをテストで確かめるために使う。
    listenerCount(siteId: SiteId): number {
      return this.listeners.get(siteId)?.size ?? 0;
    }
  }
}
