namespace ProjectStructureTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const fs = require("node:fs");

  // テストで読むmanifestの形。検査する項目だけを型にする。
  interface Manifest {
    manifest_version?: unknown;
    permissions?: unknown;
    host_permissions?: unknown;
    optional_permissions?: unknown;
    background?: unknown;
    icons?: Record<string, string>;
    action?: { default_popup?: unknown; default_icon?: Record<string, string> };
    content_scripts?: Array<{ matches?: unknown; js?: unknown; css?: unknown; run_at?: unknown }>;
  }

  // build済みのdist/manifest.jsonを読む。実際にChromeへ読み込ませるファイルを検査するため、static/ではなくdist/を読む。
  function readDistManifest(): Manifest {
    return JSON.parse(fs.readFileSync("dist/manifest.json", "utf8")) as Manifest;
  }

  test("manifest is MV3 with only the storage permission and no background worker", () => {
    const manifest = readDistManifest();
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, ["storage"]);
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.optional_permissions, undefined);
    assert.equal(manifest.background, undefined);
    assert.equal(manifest.action?.default_popup, "popup.html");
  });

  test("manifest has one content script entry per site that matches SITE_DEFINITIONS", () => {
    const manifest = readDistManifest();
    assert.deepEqual(
      manifest.content_scripts,
      UiChanger.SITE_DEFINITIONS.map((site) => ({
        matches: [...site.matches],
        js: [`content-${site.id}.js`],
        css: [`content-${site.id}.css`],
        run_at: "document_idle",
      })),
    );
  });

  test("manifest uses the same extension icon set for the extension and the toolbar button", () => {
    const manifest = readDistManifest();
    const expected = {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    };
    assert.deepEqual(manifest.icons, expected);
    assert.deepEqual(manifest.action?.default_icon, expected);
  });

  test("every file referenced by the manifest exists in dist", () => {
    const manifest = readDistManifest();
    const referenced = [
      "popup.html",
      "popup.js",
      "popup.css",
      // popup.htmlの見出しが読む拡張アイコンと、SITE_DEFINITIONSが指すサービスのロゴ。
      "icons/app-icon.svg",
      ...Object.values(manifest.icons ?? {}),
      ...Object.values(manifest.action?.default_icon ?? {}),
      ...UiChanger.SITE_DEFINITIONS.map((site) => site.logoPath),
    ];
    for (const entry of manifest.content_scripts ?? []) {
      referenced.push(...(entry.js as string[]), ...(entry.css as string[]));
    }
    for (const fileName of referenced) {
      assert.ok(fs.existsSync(`dist/${fileName}`), `dist/${fileName} should exist`);
    }
  });

  test("build discovers exactly the sites in SITE_DEFINITIONS", () => {
    const discovered = fs
      .readdirSync(".")
      .map((fileName) => /^tsconfig\.content\.([a-z0-9-]+)\.json$/.exec(fileName)?.[1])
      .filter((siteId): siteId is string => siteId !== undefined)
      .sort();
    assert.deepEqual(discovered, UiChanger.SITE_DEFINITIONS.map((site) => site.id).sort());
    assert.deepEqual(
      fs
        .readdirSync("src/sites")
        .filter((entry) => !entry.startsWith("."))
        .sort(),
      UiChanger.SITE_DEFINITIONS.map((site) => site.id).sort(),
    );
  });
}
