namespace GeminiContentCssTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const fs = require("node:fs");
  const Gemini = UiChanger.Gemini;

  // content.cssの全規則を常に効かせてよい条件。これがないと、OFFのときやcompactのときにも見た目が変わる。
  const REQUIRED_PREFIX = 'html[data-uic-gemini-enabled="true"][data-uic-gemini-layout="wide"]';

  // content.cssの規則のselectorを、コメントを除いて順に返す。
  function readSelectors(): string[] {
    const css = fs.readFileSync("src/sites/gemini/content.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    return css
      .split("}")
      .map((block) => block.split("{")[0]?.trim() ?? "")
      .filter((selector) => selector !== "");
  }

  // 括弧の外にある","の数を返す。規則ごとにprefixを1つだけ持つことを確かめるために使う。
  function countTopLevelCommas(selector: string): number {
    let depth = 0;
    let commas = 0;
    for (const character of selector) {
      if (character === "(") depth++;
      if (character === ")") depth--;
      if (character === "," && depth === 0) commas++;
    }
    return commas;
  }

  // 正規表現に一致した1番目のグループをすべて集める。
  function collect(text: string, pattern: RegExp): Set<string> {
    const found = new Set<string>();
    for (const match of text.matchAll(pattern)) {
      if (match[1] !== undefined) found.add(match[1]);
    }
    return found;
  }

  test("every rule is scoped to the enabled and wide attributes on html", () => {
    const selectors = readSelectors();
    assert.ok(selectors.length > 0);
    for (const selector of selectors) {
      assert.ok(selector.startsWith(REQUIRED_PREFIX), selector);
      assert.equal(countTopLevelCommas(selector), 0, selector);
    }
  });

  test("the CSS uses exactly the roles defined in layout-markers.ts", () => {
    const roles = collect(readSelectors().join("\n"), /\[data-uic-gemini~="([a-z-]+)"\]/g);
    assert.deepEqual([...roles].sort(), [...Gemini.LAYOUT_ROLES].sort());
  });

  test("the CSS uses exactly the variables and root attributes defined in layout-markers.ts", () => {
    const css = fs.readFileSync("src/sites/gemini/content.css", "utf8");
    assert.deepEqual([...collect(css, /var\((--[a-z-]+)\)/g)].sort(), Object.values(Gemini.CSS_VARIABLES).sort());
    const rootAttributes = collect(readSelectors().join("\n"), /\[(data-uic-gemini-[a-z]+)=/g);
    assert.deepEqual([...rootAttributes].sort(), Object.values(Gemini.ROOT_ATTRIBUTES).sort());
  });

  test("the CSS does not select by Gemini class names", () => {
    // Geminiのselectorはgemini-selectors.tsだけに置く。属性値の中身を除いた上で、class selectorがないことを確かめる。
    for (const selector of readSelectors()) {
      const withoutValues = selector.replace(/"[^"]*"/g, '""');
      assert.equal(/\.[a-zA-Z_-]/.test(withoutValues), false, selector);
    }
  });
}
