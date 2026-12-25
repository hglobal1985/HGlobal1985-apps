import assert from "node:assert/strict";
import { test } from "node:test";
import { HistoryGuard, MARK, POS, type Nav } from "../src/layers/history.ts";
import { LayerStack } from "../src/layers/stack.ts";

/** 假的瀏覽器：退幾頁是「等一下才發生」，和真的一樣。 */
function browser(first: { state: unknown; url: string }[] = [{ state: { id: "a" }, url: "/a" }]) {
  let list = first.map((e) => ({ ...e }));
  let at = list.length - 1;
  let jobs: { due: number; fn: () => void; off?: boolean }[] = [];
  let now = 0;
  let onPop: () => boolean = () => false;
  /** 換頁程式收到幾次「換到另一筆」，以及當時的網址。 */
  const router: string[] = [];
  const later = (fn: () => void, ms: number) => {
    const j: { due: number; fn: () => void; off?: boolean } = { due: now + ms, fn };
    jobs.push(j);
    return () => void (j.off = true);
  };
  let keyboard = false;
  const go = (n: number) =>
    void later(() => {
      const to = at + n;
      if (to < 0 || to >= list.length || to === at) return;
      at = to;
      if (!onPop()) router.push(list[at]!.url);
    }, 5);
  const nav: Nav = {
    state: () => list[at]!.state,
    push(state, url) {
      list = [...list.slice(0, at + 1), { state, url: url ?? list[at]!.url }];
      at++;
    },
    replace(state, url) {
      list[at] = { state, url: url ?? list[at]!.url };
    },
    go,
    later,
    hideKeyboard: () => {
      const was = keyboard;
      keyboard = false;
      return was;
    },
  };
  const stack = new LayerStack();
  const guard = new HistoryGuard(stack, nav);
  onPop = () => guard.onPop();
  return {
    stack,
    guard,
    router,
    /** 使用者按瀏覽器的上一頁。 */
    back: () => go(-1),
    forward: () => go(1),
    jump: (n: number) => go(n),
    openKeyboard: () => void (keyboard = true),
    /** 讓時間過去。 */
    run(ms = 1000) {
      const end = now + ms;
      for (;;) {
        const next = jobs.filter((j) => !j.off && j.due <= end).sort((a, b) => a.due - b.due)[0];
        if (!next) break;
        jobs = jobs.filter((j) => j !== next);
        now = next.due;
        next.fn();
      }
      now = end;
    },
    urls: () => list.map((e) => (e.state as Record<string, unknown>)?.[MARK] ? `(${e.url})` : e.url),
    here: () => list[at]!.url,
    marked: () => !!(list[at]!.state as Record<string, unknown>)?.[MARK],
    at: () => at,
  };
}
/** 打開一層；回傳被叫關閉幾次。shutNow＝叫了就真的關。 */
function layer(b: ReturnType<typeof browser>, opt: { asks?: boolean; stay?: boolean; wait?: number } = {}) {
  const l = { closed: 0, id: 0, shut: () => b.stack.shut(l.id) };
  l.id = b.stack.open(() => {
    l.closed++;
    if (!opt.stay) l.shut();
  }, opt.asks);
  return l;
}

test("打開面板只多放一筆，按上一頁只關面板、不換頁", () => {
  const b = browser();
  const l = layer(b);
  assert.deepEqual(b.urls(), ["/a", "(/a)"]);
  b.back();
  b.run();
  assert.equal(l.closed, 1);
  assert.equal(b.at(), 0);
  assert.deepEqual(b.router, [], "換頁程式不知道這件事");
});

test("用畫面上的關閉鈕關掉，多放的那一筆會自己退掉", () => {
  const b = browser([{ state: { id: "a" }, url: "/a" }, { state: { id: "b" }, url: "/b" }]);
  const l = layer(b);
  l.shut();
  b.run();
  assert.equal(b.here(), "/b");
  assert.equal(b.marked(), false);
  assert.deepEqual(b.router, []);
  // 下一次按上一頁就真的回到上一頁，不用多按一次。
  b.back();
  b.run();
  assert.equal(b.here(), "/a");
  assert.deepEqual(b.router, ["/a"]);
});

test("兩層面板：按一次關一層，關完才會換頁", () => {
  const b = browser([{ state: { id: "a" }, url: "/a" }, { state: { id: "b" }, url: "/b" }]);
  const low = layer(b);
  const top = layer(b);
  assert.equal(b.urls().filter((u) => u.startsWith("(")).length, 1, "開兩層也只多放一筆");
  b.back();
  b.run();
  assert.deepEqual([low.closed, top.closed], [0, 1]);
  b.back();
  b.run();
  assert.deepEqual([low.closed, top.closed], [1, 1]);
  assert.equal(b.here(), "/b");
  b.back();
  b.run();
  assert.deepEqual(b.router, ["/a"]);
});

test("關一個接著開另一個：同一筆接手，不會跳回上一頁", () => {
  const b = browser();
  const one = layer(b);
  one.shut();
  const two = layer(b);
  b.run();
  assert.equal(b.marked(), true);
  assert.deepEqual(b.urls(), ["/a", "(/a)"]);
  b.back();
  b.run();
  assert.equal(two.closed, 1);
  assert.equal(b.here(), "/a");
});

test("正在退掉那一筆的時候又開了新的面板：退完再補放", () => {
  const b = browser();
  const one = layer(b);
  one.shut();
  b.run(32); // 已經叫瀏覽器退，還沒退完
  const two = layer(b);
  b.run();
  assert.equal(b.marked(), true);
  b.back();
  b.run();
  assert.equal(two.closed, 1);
  assert.deepEqual(b.router, []);
});

test("面板裡點了就換頁：返回只要按一次", () => {
  const b = browser();
  const l = layer(b);
  l.shut();
  b.guard.onPush({ id: "x" }, "/x");
  b.run();
  assert.deepEqual(b.urls(), ["/a", "/x"]);
  b.back();
  b.run();
  assert.equal(b.here(), "/a");
  assert.deepEqual(b.router, ["/a"]);
});

test("退掉那一筆的途中換頁：排隊，等退完才放新的一頁", () => {
  const b = browser();
  const l = layer(b);
  l.shut();
  b.run(32);
  b.guard.onPush({ id: "x" }, "/x");
  b.run();
  assert.deepEqual(b.urls(), ["/a", "/x"]);
  assert.equal(b.here(), "/x");
  assert.deepEqual(b.router, []);
});

test("面板開著時改了網址參數，關掉以後網址還是新的", () => {
  const b = browser();
  const l = layer(b);
  b.guard.onReplace({ id: "a" }, "/a?tab=2");
  assert.equal(b.here(), "/a?tab=2");
  l.shut();
  b.run();
  assert.equal(b.here(), "/a?tab=2");
  assert.equal(b.marked(), false);
});

test("面板開著時改了網址參數再換頁：上一頁是改過的網址", () => {
  const b = browser();
  const l = layer(b);
  b.guard.onReplace({ id: "a" }, "/a?tab=2");
  l.shut();
  b.guard.onPush({ id: "x" }, "/x");
  b.run();
  assert.deepEqual(b.urls(), ["/a?tab=2", "/x"]);
  b.back();
  b.run();
  assert.deepEqual(b.router, ["/a?tab=2"]);
});

test("填到一半：按上一頁會問，留在原地；一直按也不會離開", () => {
  const b = browser([{ state: { id: "a" }, url: "/a" }, { state: { id: "b" }, url: "/b" }]);
  const form = layer(b, { asks: true, stay: true });
  b.back();
  b.run();
  assert.equal(form.closed, 1);
  assert.equal(b.here(), "/b");
  assert.equal(b.marked(), true, "走回多放的那一筆，下次還攔得到");
  b.back();
  b.run(3);
  b.back();
  b.run();
  assert.equal(b.here(), "/b");
  assert.deepEqual(b.router, []);
});

test("填到一半時長按上一頁、一次退好幾頁：一樣攔下來", () => {
  const b = browser([{ state: { id: "a" }, url: "/a" }, { state: { id: "b", [POS]: 1 }, url: "/b" }, { state: { id: "c", [POS]: 2 }, url: "/c" }]);
  const form = layer(b, { asks: true, stay: true });
  b.jump(-3);
  b.run();
  assert.equal(form.closed, 1);
  assert.equal(b.here(), "/c");
  assert.equal(b.marked(), true);
  assert.deepEqual(b.router, []);
});

test("只有面板開著時一次退好幾頁：面板收掉，照使用者的意思換頁", () => {
  const b = browser([{ state: { id: "a" }, url: "/a" }, { state: { id: "b", [POS]: 1 }, url: "/b" }]);
  const l = layer(b);
  b.jump(-2);
  b.run();
  assert.equal(l.closed, 1);
  assert.deepEqual(b.router, ["/a"]);
});

test("鍵盤開著時按上一頁只收鍵盤，面板還在", () => {
  const b = browser();
  const l = layer(b);
  b.openKeyboard();
  b.back();
  b.run();
  assert.equal(l.closed, 0);
  assert.equal(b.marked(), true);
  b.back();
  b.run();
  assert.equal(l.closed, 1);
});

test("畫面自己呼叫返回（工具列的返回鍵）：面板那一筆一起退掉", () => {
  const b = browser([{ state: { id: "a" }, url: "/a" }, { state: { id: "b" }, url: "/b" }]);
  const l = layer(b);
  b.guard.onGo(-1);
  l.shut();
  b.run();
  assert.equal(b.here(), "/a");
  assert.deepEqual(b.router, ["/a"]);
});

test("重新載入時停在多放的那一筆：自己退掉，換頁程式這段時間的動作不會寫錯地方", () => {
  const b = browser([{ state: { id: "a", [POS]: 0 }, url: "/a" }, { state: { id: "a", [POS]: 1, [MARK]: true }, url: "/a" }]);
  b.guard.onReplace({ id: "new" }, "/a");
  b.run();
  assert.equal(b.at(), 0);
  assert.equal(b.marked(), false);
  assert.deepEqual(b.router, []);
});

test("關掉以後按「下一頁」不會卡在空的那一筆", () => {
  const b = browser();
  layer(b);
  b.back();
  b.run();
  b.forward();
  b.run();
  assert.equal(b.at(), 0);
  assert.equal(b.marked(), false);
});

test("面板自己攔下來沒關成：過一會兒把那一筆補回來", () => {
  const b = browser();
  const l = layer(b, { stay: true });
  b.back();
  b.run();
  assert.equal(l.closed, 1);
  assert.equal(b.marked(), true);
  b.back();
  b.run();
  assert.equal(l.closed, 2);
  assert.deepEqual(b.router, []);
});

test("新的一頁一進來就開面板：上一頁先關面板再回去", () => {
  const b = browser();
  // 換頁程式比畫面慢一步：面板先登記、網址才換。
  const l = layer(b);
  b.guard.onPush({ id: "x" }, "/x");
  b.run();
  assert.equal(b.here(), "/x");
  assert.equal(b.marked(), true);
  b.back();
  b.run();
  assert.equal(l.closed, 1);
  assert.equal(b.here(), "/x");
  b.back();
  b.run();
  assert.deepEqual(b.router, ["/a"]);
});

test("位置編號：知道前面還有沒有頁面可以退", () => {
  const b = browser();
  assert.equal(b.guard.pos, 0);
  b.guard.onPush({ id: "x" }, "/x");
  assert.equal(b.guard.pos, 1);
  layer(b);
  assert.equal(b.guard.pos, 1, "多放的那一筆不算");
});
