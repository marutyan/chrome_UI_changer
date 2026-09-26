namespace DomWatchersTests {
  const test = require("node:test");
  const assert = require("node:assert/strict");

  // requestAnimationFrameの偽物。予約されたcallbackを保持し、テストから1フレーム分だけ進める。
  class FakeFrames implements UiChanger.AnimationFrameApi {
    private nextHandle = 1;
    readonly pending = new Map<number, () => void>();

    requestAnimationFrame(callback: () => void): number {
      const handle = this.nextHandle++;
      this.pending.set(handle, callback);
      return handle;
    }
    cancelAnimationFrame(handle: number): void {
      this.pending.delete(handle);
    }
    runFrame(): void {
      const callbacks = [...this.pending.values()];
      this.pending.clear();
      for (const callback of callbacks) {
        callback();
      }
    }
  }

  // MutationObserverとResizeObserverの偽物。監視中の対象と、届いた記録をcallbackへ渡す操作を持つ。
  class FakeObserver<Callback extends (records: never[], observer: never) => void> {
    readonly observed: unknown[] = [];
    disconnected = false;
    constructor(readonly callback: Callback) {}
    observe(target: unknown): void {
      this.observed.push(target);
    }
    disconnect(): void {
      this.disconnected = true;
    }
  }

  // 1つのMutationRecordの偽物。追加・削除されたnodeのnodeTypeだけを持つ。
  function mutationRecord(added: number[], removed: number[] = []): MutationRecord {
    const toNodes = (types: number[]) => types.map((nodeType) => ({ nodeType })) as unknown as NodeList;
    return { addedNodes: toNodes(added), removedNodes: toNodes(removed) } as unknown as MutationRecord;
  }

  test("AnimationFrameThrottle runs many requests in one frame once", () => {
    const frames = new FakeFrames();
    let runs = 0;
    const throttle = new UiChanger.AnimationFrameThrottle(() => runs++, frames);

    throttle.request();
    throttle.request();
    assert.equal(frames.pending.size, 1);
    assert.equal(throttle.isPending(), true);
    frames.runFrame();
    assert.equal(runs, 1);
    assert.equal(throttle.isPending(), false);

    throttle.request();
    frames.runFrame();
    assert.equal(runs, 2);
  });

  test("AnimationFrameThrottle cancel drops the pending run", () => {
    const frames = new FakeFrames();
    let runs = 0;
    const throttle = new UiChanger.AnimationFrameThrottle(() => runs++, frames);

    throttle.request();
    throttle.cancel();
    throttle.cancel();
    frames.runFrame();
    assert.equal(runs, 0);
    assert.equal(throttle.isPending(), false);
  });

  test("MutationWatcher reports only relevant changes and starts once", () => {
    const observers: FakeObserver<MutationCallback>[] = [];
    const root = { name: "body" };
    let changes = 0;
    const watcher = new UiChanger.MutationWatcher(
      (records) => records.length > 1,
      () => changes++,
      {
        createObserver: (callback) => {
          const observer = new FakeObserver(callback);
          observers.push(observer);
          return observer;
        },
        getRoot: () => root as unknown as Node,
      },
    );

    watcher.start();
    watcher.start();
    assert.equal(observers.length, 1);
    assert.deepEqual(observers[0]?.observed, [root]);

    const observer = observers[0]!;
    observer.callback([mutationRecord([1])], observer as unknown as MutationObserver);
    observer.callback([mutationRecord([1]), mutationRecord([1])], observer as unknown as MutationObserver);
    assert.equal(changes, 1);

    watcher.stop();
    watcher.stop();
    assert.equal(observer.disconnected, true);
    assert.equal(watcher.isActive(), false);
  });

  test("hasAddedOrRemovedElement ignores text-only mutations", () => {
    const originalNode = (globalThis as { Node?: unknown }).Node;
    (globalThis as { Node?: unknown }).Node = { ELEMENT_NODE: 1 };
    try {
      const TEXT_NODE = 3;
      assert.equal(UiChanger.hasAddedOrRemovedElement([mutationRecord([TEXT_NODE])]), false);
      assert.equal(UiChanger.hasAddedOrRemovedElement([mutationRecord([TEXT_NODE], [1])]), true);
      assert.equal(UiChanger.hasAddedOrRemovedElement([mutationRecord([]), mutationRecord([1])]), true);
    } finally {
      (globalThis as { Node?: unknown }).Node = originalNode;
    }
  });

  test("ResizeWatcher keeps one observer and moves it when the target changes", () => {
    const observers: FakeObserver<ResizeObserverCallback>[] = [];
    const received: number[] = [];
    const watcher = new UiChanger.ResizeWatcher(
      (entries) => received.push(entries.length),
      (callback) => {
        const observer = new FakeObserver(callback);
        observers.push(observer);
        return observer;
      },
    );
    const first = { id: "first" } as unknown as Element;
    const second = { id: "second" } as unknown as Element;

    watcher.observe(first);
    watcher.observe(first);
    assert.equal(observers.length, 1);
    watcher.observe(second);
    assert.equal(observers.length, 2);
    assert.equal(observers[0]?.disconnected, true);
    assert.equal(watcher.observedTarget(), second);

    const current = observers[1]!;
    current.callback([{} as ResizeObserverEntry], current as unknown as ResizeObserver);
    assert.deepEqual(received, [1]);

    watcher.disconnect();
    assert.equal(current.disconnected, true);
    assert.equal(watcher.observedTarget(), null);
  });
}
