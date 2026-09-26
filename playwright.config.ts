// E2Eの設定。npm run test:e2eがbuild後に実行し、dist/の拡張を読み込んだChromiumで tests/e2e/**/*.spec.ts を動かす。
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results",
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    headless: true,
    trace: "retain-on-failure",
  },
});
