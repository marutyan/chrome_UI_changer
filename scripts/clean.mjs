// build成果物と単体テストの出力を消す。
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { ROOT } from "./project.mjs";

await Promise.all([
  rm(join(ROOT, "dist"), { recursive: true, force: true }),
  rm(join(ROOT, ".test-dist"), { recursive: true, force: true }),
]);
