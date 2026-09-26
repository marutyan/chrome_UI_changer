// resolveLayoutMode（表示モードの純関数）の単体テスト。移行元tests/layout-metrics.test.tsを移植し、Xの実際の幅での境界を足す。
// 期待値は実装の定数から計算せず、リテラルで書く（定数が変わったら気づけるようにする）。
namespace XLayoutModeTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const resolve = UiChanger.X.resolveLayoutMode;

  test("既定設定（サイドバーあり・ヘッダー未計測）では画面幅990pxからwideになる", () => {
    // 減算幅 = サイドバー350px + 余白30px = 380px。compactからのしきい値は利用可能幅610px。
    assert.equal(resolve(500), "compact");
    assert.equal(resolve(800), "compact");
    assert.equal(resolve(989), "compact");
    assert.equal(resolve(990), "wide");
    assert.equal(resolve(1200), "wide");
  });

  test("ヒステリシス: wideは970pxまで維持し、compactは990pxまで維持する", () => {
    assert.equal(resolve(980, { currentlyWide: true }), "wide");
    assert.equal(resolve(970, { currentlyWide: true }), "wide");
    assert.equal(resolve(969, { currentlyWide: true }), "compact");

    assert.equal(resolve(970, { currentlyWide: false }), "compact");
    assert.equal(resolve(980, { currentlyWide: false }), "compact");
    assert.equal(resolve(989, { currentlyWide: false }), "compact");
    assert.equal(resolve(990, { currentlyWide: false }), "wide");
  });

  test("サイドバーなしでは減算幅0pxでしきい値610px/590pxをそのまま使う", () => {
    assert.equal(resolve(609, { hasSidebar: false, currentlyWide: false }), "compact");
    assert.equal(resolve(610, { hasSidebar: false, currentlyWide: false }), "wide");
    assert.equal(resolve(590, { hasSidebar: false, currentlyWide: true }), "wide");
    assert.equal(resolve(589, { hasSidebar: false, currentlyWide: true }), "compact");
  });

  test("ヘッダー実測幅あり・サイドバーありでは、ヘッダー+20pxとサイドバー350px+30pxを引く", () => {
    // headerWidthPx=260 → 280px、サイドバー → 380px、合計660px。
    const options = { headerWidthPx: 260, hasSidebar: true };
    assert.equal(resolve(1269, { ...options, currentlyWide: false }), "compact");
    assert.equal(resolve(1270, { ...options, currentlyWide: false }), "wide");
    assert.equal(resolve(1250, { ...options, currentlyWide: true }), "wide");
    assert.equal(resolve(1249, { ...options, currentlyWide: true }), "compact");
  });

  test("ヘッダー実測幅あり・サイドバーなしでは、ヘッダー+20pxだけを引く", () => {
    const options = { headerWidthPx: 100, hasSidebar: false };
    assert.equal(resolve(729, { ...options, currentlyWide: false }), "compact");
    assert.equal(resolve(730, { ...options, currentlyWide: false }), "wide");
    assert.equal(resolve(710, { ...options, currentlyWide: true }), "wide");
    assert.equal(resolve(709, { ...options, currentlyWide: true }), "compact");
  });

  test("Xの実際のナビ幅（275px / 88px）での境界", () => {
    // ナビ275px（画面1265px以上）: 減算 295 + 380 = 675px。
    assert.equal(resolve(1284, { headerWidthPx: 275 }), "compact");
    assert.equal(resolve(1285, { headerWidthPx: 275 }), "wide");
    assert.equal(resolve(1265, { headerWidthPx: 275, currentlyWide: true }), "wide");
    assert.equal(resolve(1264, { headerWidthPx: 275, currentlyWide: true }), "compact");
    // ナビ88px（アイコンのみ）: 減算 108 + 380 = 488px。
    assert.equal(resolve(1097, { headerWidthPx: 88 }), "compact");
    assert.equal(resolve(1098, { headerWidthPx: 88 }), "wide");
    assert.equal(resolve(1078, { headerWidthPx: 88, currentlyWide: true }), "wide");
    assert.equal(resolve(1077, { headerWidthPx: 88, currentlyWide: true }), "compact");
    // 1000px以下ではCSSがサイドバーを隠すため、サイドバーなしとして判定される。
    assert.equal(resolve(900, { headerWidthPx: 88, hasSidebar: false }), "wide");
    assert.equal(resolve(717, { headerWidthPx: 88, hasSidebar: false }), "compact");
  });

  test("同じ入力を繰り返しても、境界付近で結果が振動しない", () => {
    // 1回目の結果を次の入力へ戻しても変わらないこと（ヒステリシスの帯の中で固定される）。
    for (let viewport = 1060; viewport <= 1110; viewport++) {
      let mode = resolve(viewport, { headerWidthPx: 88 });
      for (let round = 0; round < 3; round++) {
        const next = resolve(viewport, { headerWidthPx: 88, currentlyWide: mode === "wide" });
        assert.equal(next, mode, `viewport ${viewport}px`);
        mode = next;
      }
    }
  });

  test("不正な入力（NaN、負数、0、Infinity）はcompactへ倒す", () => {
    assert.equal(resolve(Number.NaN), "compact");
    assert.equal(resolve(Number.NaN, { currentlyWide: true }), "compact");
    assert.equal(resolve(-500), "compact");
    assert.equal(resolve(-500, { currentlyWide: true }), "compact");
    assert.equal(resolve(0), "compact");
    assert.equal(resolve(0, { currentlyWide: true }), "compact");
    assert.equal(resolve(Infinity), "compact");
    assert.equal(resolve(-Infinity), "compact");
  });

  test("不正なヘッダー幅（NaN、負数、0）は未計測として扱い、Infinityはcompactにする", () => {
    assert.equal(resolve(990, { headerWidthPx: Number.NaN }), "wide");
    assert.equal(resolve(990, { headerWidthPx: -100 }), "wide");
    assert.equal(resolve(990, { headerWidthPx: 0 }), "wide");
    assert.equal(resolve(5000, { headerWidthPx: Infinity }), "compact");
  });
}
