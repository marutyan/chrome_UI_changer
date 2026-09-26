// dist/content-x.css（実際に注入されるCSS）の単体テスト。OFFで何も効かないこと、名前がx-dom.tsと一致すること、
// レイアウトの数値、移行元の直近の不具合（左ナビ幅、ツイート内メディア寸法、引用ツイートのアバター潰れ）の再発防止を確かめる。
namespace XContentCssTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const fs = require("node:fs");

  const ENABLED_PREFIX = 'html[data-uic-x-enabled="true"]';

  // build済みのCSSを読み、コメントを除いて返す。
  function readCss(): string {
    return fs.readFileSync("dist/content-x.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  }

  // CSSの各規則のselector（カンマ区切りを分けたもの）を集める。@mediaの中の規則も含める。
  function collectSelectors(css: string): string[] {
    const selectors: string[] = [];
    let prelude = "";
    for (const char of css) {
      if (char === "{") {
        const text = prelude.trim();
        if (!text.startsWith("@")) {
          selectors.push(...splitTopLevelCommas(text));
        }
        prelude = "";
      } else if (char === "}" || char === ";") {
        prelude = "";
      } else {
        prelude += char;
      }
    }
    return selectors;
  }

  // 括弧の外にあるカンマだけで分ける（:where(...)の中のカンマでは分けない）。
  function splitTopLevelCommas(text: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let current = "";
    for (const char of text) {
      if (char === "(") depth++;
      if (char === ")") depth--;
      if (char === "," && depth === 0) {
        parts.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
    parts.push(current.trim());
    return parts.filter((part) => part !== "");
  }

  test("すべての規則がhtml[data-uic-x-enabled=\"true\"]の下にあり、OFF（属性なし）では何も効かない", () => {
    const selectors = collectSelectors(readCss());
    assert.ok(selectors.length > 20, "selectorを読めている");
    for (const selector of selectors) {
      assert.ok(selector.startsWith(ENABLED_PREFIX), selector);
    }
  });

  test("CSSのclass名と属性名はx-dom.tsの一覧と一致する", () => {
    const css = readCss();
    const usedClasses = new Set(css.match(/\.uic-x-[a-z-]+/g)?.map((name) => name.slice(1)));
    assert.deepEqual([...usedClasses].sort(), [...UiChanger.X.ALL_CLASS_NAMES].sort());
    const usedAttributes = new Set(css.match(/data-uic-x-[a-z-]+/g));
    assert.deepEqual([...usedAttributes].sort(), Object.values(UiChanger.X.HTML_ATTRIBUTES).sort());
    assert.ok(css.includes('[data-uic-x-layout="wide"]'));
    assert.ok(css.includes('[data-uic-x-layout="compact"]'));
  });

  test("レイアウトの数値が移行元と同じ（350px、30px、右余白20px、compact 600px、記事950px、1000px以下でサイドバー非表示）", () => {
    const css = readCss();
    assert.ok(/--uic-x-sidebar-width:\s*350px/.test(css));
    assert.ok(/--uic-x-gap:\s*30px/.test(css));
    assert.equal(UiChanger.X.SIDEBAR_WIDTH_PX, 350, "判定とCSSのサイドバー幅をそろえる");
    assert.equal(UiChanger.X.GAP_PX, 30, "判定とCSSの余白をそろえる");
    assert.ok(/padding-right:\s*20px !important/.test(css));
    assert.ok(/\[data-uic-x-layout="compact"\][^{]*\{[^}]*max-width:\s*600px !important/.test(css));
    assert.ok(/max-width:\s*950px !important/.test(css));
    assert.ok(
      /@media\s*\(max-width:\s*1000px\)[^{]*\{[^}]*sidebarColumn[^}]*\{[^}]*display:\s*none !important/.test(css),
    );
  });

  test("包み要素の規則は付与済みのclassだけに当て、main直下の主カラムやサイドバーへ一致する構造selectorを使わない", () => {
    // main[role="main"] > divは、主カラムがmain直下にある構造で主カラム自身へ横並び・gap・paddingを当てていた。
    const css = readCss();
    assert.equal(css.includes('main[role="main"] > div'), false);
    assert.ok(/\[data-uic-x-layout="wide"\]\s*:where\(\.uic-x-main-row\)\s*\{[^}]*gap:/.test(css));
  });

  test("右端の余白は主カラムとサイドバーを並べる行だけに付け、包み要素全段とXのサイドバーのmarginへは残さない", () => {
    // 実際のXは包み要素が3段あり、全段にpadding-right 20pxを付けると60pxになった。サイドバーにはXのmargin-right 70pxが付く。
    const css = readCss();
    const wrapperRule = /:where\(\.uic-x-main-wrapper\)\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    assert.ok(wrapperRule.includes("width: 100% !important"), "包み要素はmainの全幅にする");
    for (const property of ["padding-right", "gap", "flex-direction", "display"]) {
      assert.equal(wrapperRule.includes(property), false, property);
    }
    const rowRule = /:where\(\.uic-x-main-row\)\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    assert.ok(/padding-right:\s*20px !important/.test(rowRule));
    assert.ok(/flex-direction:\s*row !important/.test(rowRule));
    assert.ok(
      /\[data-uic-x-layout="wide"\]\s*:where\(\s*div\[data-testid="sidebarColumn"\],\s*\.uic-x-sidebar-column\s*\)\s*\{[^}]*margin-right:\s*0 !important/.test(css),
    );
  });

  test("タイムラインの区画とその祖先（.uic-x-timeline-wrapper）の最大幅を外す", () => {
    // 実際のXはホームの区画の親へmax-width: 600pxを付け、主カラムを広げてもツイートが600pxのまま中央に残った。
    const css = readCss();
    assert.ok(/:where\(\s*\.uic-x-timeline-wrapper,[^)]*\)\s*\{[^}]*max-width:\s*100% !important/.test(css));
  });

  test("左ナビ: 伸長だけを止め、固定px幅やmargin-left: autoを与えず、幅の遷移を止める", () => {
    // 固定pxを与えるとXのナビ列（275px/88px）と食い違い、主カラムへ重なった（移行元 ef80122）。
    const css = readCss();
    assert.ok(/header\[role="banner"\]\s*\{[^}]*flex:\s*0 0 auto !important/.test(css));
    assert.equal(/header\[role="banner"\][^{]*\{[^}]*[^-]width:\s*\d+px/.test(css), false);
    assert.equal(/header\[role="banner"\][^{]*\{[^}]*margin-left:\s*auto/.test(css), false);
    assert.ok(/header\[role="banner"\] > div\s*\{[^}]*transition:\s*none !important/.test(css));
  });

  test("ツイート内部の写真・動画・カード・引用・アバター・連結線の寸法を上書きしない", () => {
    // 移行元 824e4f9（メディアのラッパー全幅化でサムネイルが幅0）と d275681（40px固定で引用の24pxアバターが0x0）。
    const css = readCss();
    for (const forbidden of [
      "tweetPhoto",
      "videoPlayer",
      "card.wrapper",
      "UserAvatar",
      "Tweet-User-Avatar",
      "504px",
      "object-fit",
      '[style*="width: 2px"]',
      "uic-x-media",
      "uic-x-tweet-content",
      "uic-x-tweet-row",
      "uic-x-avatar",
    ]) {
      assert.equal(css.includes(forbidden), false, forbidden);
    }
    // 主カラム直下のdivを一律に広げない（新着ポストのボタンや固定ヘッダーを壊す）。
    assert.equal(css.includes(".uic-x-primary-column > div"), false);
  });

  test("横スクロールとXの仮想スクロールを壊す指定を使わない", () => {
    const css = readCss();
    // overflow: hiddenはbodyをスクロールコンテナにしてXの仮想スクロールを壊すため、clipだけを使う。
    assert.equal(/overflow(-x)?\s*:\s*hidden/.test(css), false);
    assert.ok(/overflow-x:\s*clip !important/.test(css));
    // 100vwは縦スクロールバーの分だけ横にはみ出す。
    assert.equal(css.includes("100vw"), false);
    // 包み要素でspace-betweenを使うと、ズームアウト時にサイドバーが離れる。
    assert.equal(/uic-x-main-wrapper[^}]*justify-content:\s*space-between/.test(css), false);
    assert.ok(css.includes('[data-testid="pillLabel"]'), "新着ポストのボタンを押せるようにする規則");
    assert.ok(/article\[data-testid="tweet"\] div\[role="group"\]/.test(css), "アクションバーの均等配置");
  });
}
