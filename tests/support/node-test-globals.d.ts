// 単体テストが使うnode組み込みmoduleの最小限の型。
// 単体テストは移行元と同じくmodule: noneの1ファイルへまとめてnodeで実行するため、requireで読み込み、@types/nodeは追加しない。
// 足りないAPIが必要になったら、ここへ使う分だけ追記する。

// node:testのtest関数。
type NodeTestFunction = (name: string, fn: () => void | Promise<void>) => void;

// node:assert/strictのうち単体テストで使う関数。
interface NodeStrictAssert {
  equal(actual: unknown, expected: unknown, message?: string): void;
  notEqual(actual: unknown, expected: unknown, message?: string): void;
  deepEqual(actual: unknown, expected: unknown, message?: string): void;
  ok(value: unknown, message?: string): void;
  throws(fn: () => unknown, message?: string): void;
  rejects(promise: Promise<unknown>, message?: string): Promise<void>;
}

// node:fsのうち単体テストで使う同期関数。相対パスはnpm scriptを実行したリポジトリ直下からの位置になる。
interface NodeFileSystem {
  readFileSync(path: string, encoding: "utf8"): string;
  existsSync(path: string): boolean;
  readdirSync(path: string): string[];
}

declare function require(name: "node:test"): NodeTestFunction;
declare function require(name: "node:assert/strict"): NodeStrictAssert;
declare function require(name: "node:fs"): NodeFileSystem;
