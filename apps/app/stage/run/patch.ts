/**
 * 舊手機（iPhone 的 iOS 15.3 以前、安卓的 Chrome 96 以前）沒有的幾個功能，補好再跑別的程式：
 * App 和換頁程式到處都在用，少一個就整片空白。只補真的有用到的；手機本來就有的不動。
 */
type Test = (x: unknown, i: number, all: unknown) => unknown;
type List = { length: number; [i: number]: unknown };

export function patch(list: object = Array.prototype, text: object = String.prototype, objects: object = Object): void {
  const give = (o: object, name: string, value: unknown) => name in o || Object.defineProperty(o, name, { value, writable: true, configurable: true });
  const at = function (this: List, n: number) {
    return this[n < 0 ? this.length + n : n];
  };
  const last = (all: List, test: Test, self: unknown): number => {
    for (let i = all.length; i--; ) if (test.call(self, all[i], i, all)) return i;
    return -1;
  };
  give(list, "at", at);
  give(text, "at", at);
  give(list, "findLastIndex", function (this: List, test: Test, self: unknown) {
    return last(this, test, self);
  });
  give(list, "findLast", function (this: List, test: Test, self: unknown) {
    return this[last(this, test, self)];
  });
  give(objects, "hasOwn", (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k));
}
