namespace ChatGptContentCssTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const fs = require("node:fs");
  const { LAYOUT_CLASSES, LAYOUT_CSS_VARIABLES, LAYOUT_MODE_ATTRIBUTE } = UiChanger.ChatGpt;

  // content.cssをコメントを除いて読む。npm scriptはリポジトリ直下で実行される。
  function readContentCss(): string {
    return fs.readFileSync("src/sites/chatgpt/content.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  }

  // 規則ごとのselector部分を返す。content.cssは入れ子の規則を使わない。
  function rulePreludes(css: string): string[] {
    return [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((match) => match[1]!.replace(/\s+/g, " ").trim());
  }

  // 括弧の外にあるカンマでselectorを分ける。:where()の中のカンマでは分けない。
  function splitTopLevelSelectors(prelude: string): string[] {
    const selectors: string[] = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < prelude.length; index++) {
      const character = prelude[index];
      if (character === "(") {
        depth++;
      } else if (character === ")") {
        depth--;
      } else if (character === "," && depth === 0) {
        selectors.push(prelude.slice(start, index).trim());
        start = index + 1;
      }
    }
    selectors.push(prelude.slice(start).trim());
    return selectors;
  }

  // 重複を除いて並べる。
  function uniqueSorted(values: Iterable<string>): string[] {
    return [...new Set(values)].sort();
  }

  test("every rule applies only while the html element is in wide mode", () => {
    const preludes = rulePreludes(readContentCss());
    assert.ok(preludes.length > 0);
    for (const prelude of preludes) {
      for (const selector of splitTopLevelSelectors(prelude)) {
        assert.ok(selector.startsWith('html[data-uic-chatgpt-layout="wide"] '), selector);
      }
    }
    assert.equal(LAYOUT_MODE_ATTRIBUTE, "data-uic-chatgpt-layout");
  });

  test("content.css uses exactly the class names that the tagger can add", () => {
    const cssClasses = uniqueSorted([...readContentCss().matchAll(/\.(uic-chatgpt-[\w-]+)/g)].map((match) => match[1]!));
    const expected = ["uic-chatgpt-composer-frame", "uic-chatgpt-table-frame", "uic-chatgpt-thread"];
    assert.deepEqual(cssClasses, expected);
    assert.deepEqual(uniqueSorted(Object.values(LAYOUT_CLASSES)), expected);
  });

  test("content.css reads exactly the CSS variables that the style writer sets", () => {
    const cssVariables = uniqueSorted([...readContentCss().matchAll(/var\((--uic-chatgpt-[\w-]+)\)/g)].map((match) => match[1]!));
    const expected = ["--uic-chatgpt-canvas-width"];
    assert.deepEqual(cssVariables, expected);
    assert.deepEqual(uniqueSorted(Object.values(LAYOUT_CSS_VARIABLES)), expected);
  });

  test("content.css overrides only the ChatGPT variables for the column width and the wide block limit", () => {
    // ChatGPTの幅は--thread-content-max-widthから、表や画像が列の外へはみ出す上限は--wide-block-panel-max-width-overrideから決まる。
    // ほかの変数を書き換えると、会話列以外の表示にも影響が広がる。
    const declared = uniqueSorted([...readContentCss().matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]!));
    assert.deepEqual(declared, ["--thread-content-max-width", "--wide-block-panel-max-width-override"]);
  });
}
