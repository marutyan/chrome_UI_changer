// 拡張アイコンの元SVGから、manifestが参照するPNG（16/32/48/128px）をstatic/icons/へ書き出す。
// PNGはcommitして使い、buildでは毎回生成しない。元SVGを変えたときだけ`npm run icons`で作り直す。
// 描画にはE2Eと同じPlaywrightのChromiumを使い、新しい依存を増やさない。
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ROOT } from "./project.mjs";

const ICONS_DIR = join(ROOT, "static/icons");

// 出力するサイズと、そのサイズで使う元SVG。16pxと32pxでは通常の線幅だと矢印が潰れるため、線を太くした小サイズ用SVGを使う。
const ICON_TARGETS = [
  { size: 16, source: "app-icon-small.svg" },
  { size: 32, source: "app-icon-small.svg" },
  { size: 48, source: "app-icon.svg" },
  { size: 128, source: "app-icon.svg" },
];

// SVGを指定サイズの透明背景PNGにする。deviceScaleFactorを1に固定し、出力の画素数をsizeと一致させる。
async function renderSvgToPng(page, svgText, size) {
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svgText).toString("base64")}`;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent">` +
      `<img id="icon" src="${dataUrl}" width="${size}" height="${size}" style="display:block"></body></html>`,
  );
  const icon = page.locator("#icon");
  await icon.evaluate((image) => image.decode());
  return icon.screenshot({ omitBackground: true });
}

const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { size, source } of ICON_TARGETS) {
    const svgText = await readFile(join(ICONS_DIR, source), "utf8");
    const outPath = join(ICONS_DIR, `icon-${size}.png`);
    await writeFile(outPath, await renderSvgToPng(page, svgText, size));
    console.log(`wrote ${outPath} from ${source}`);
  }
} finally {
  await browser.close();
}
