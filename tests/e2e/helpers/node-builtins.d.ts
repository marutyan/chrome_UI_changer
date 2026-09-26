// E2Eのhelperが使うnode組み込みmoduleの最小限の型。@types/nodeを追加しないため、使う関数だけを宣言する。
// Playwrightはspecと同じくCommonJSとして読み込むため、__dirnameが使える。

declare const __dirname: string;

declare module "node:crypto" {
  interface Hash {
    update(data: string): Hash;
    digest(encoding: "hex"): string;
  }
  export function createHash(algorithm: "sha256"): Hash;
}

declare module "node:fs" {
  export function realpathSync(path: string): string;
  export function readFileSync(path: string, encoding: "utf8"): string;
}

declare module "node:path" {
  export function resolve(...paths: string[]): string;
}
