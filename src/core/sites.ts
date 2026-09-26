namespace UiChanger {
  // 拡張が対象にするサイトの識別子。設定キー、content scriptのファイル名、popupの行をこの値で結び付ける。
  export type SiteId = "chatgpt" | "gemini" | "x";

  // 1サイト分の定義。popupの表示とmanifestのmatchesの正を1か所に置くために使う。
  export interface SiteDefinition {
    readonly id: SiteId;
    // popupに出すサイト名。
    readonly displayName: string;
    // popupに出す対象ホストの説明。
    readonly hostLabel: string;
    // popupの行に出すサービスのロゴ。拡張のルート（dist/）からの相対パスで、static/icons/sites/に置く。
    readonly logoPath: string;
    // manifestのcontent_scripts[].matchesと一致させるURLパターン。
    readonly matches: readonly string[];
  }

  // 全サイトの定義。並び順はpopupの行の順序になる。manifestとの一致は単体テストで確かめる。
  export const SITE_DEFINITIONS: readonly SiteDefinition[] = [
    {
      id: "chatgpt",
      displayName: "ChatGPT",
      hostLabel: "chatgpt.com",
      logoPath: "icons/sites/openai.svg",
      matches: ["https://chatgpt.com/*"],
    },
    {
      id: "gemini",
      displayName: "Gemini",
      hostLabel: "gemini.google.com",
      logoPath: "icons/sites/googlegemini.svg",
      matches: ["https://gemini.google.com/*"],
    },
    {
      id: "x",
      displayName: "X",
      hostLabel: "x.com / twitter.com",
      logoPath: "icons/sites/x.svg",
      matches: ["https://x.com/*", "https://twitter.com/*"],
    },
  ];

  // 外部から受け取った値がSiteIdかを判定する。popupが受け取った応答の検証に使う。
  export function isSiteId(value: unknown): value is SiteId {
    return SITE_DEFINITIONS.some((site) => site.id === value);
  }
}
