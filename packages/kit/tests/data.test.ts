import assert from "node:assert/strict";
import { test } from "node:test";
import { api, wireApi } from "../src/data/client.ts";
import { BROKEN_MSG } from "../../shared/src/errors.ts";
import { broken, errorFrom, errorText, RequestError } from "../src/data/errors.ts";
import { fullPath, onSite, underPath, withQuery } from "../src/data/path.ts";
import { PendingBook } from "../src/data/pending.ts";
import { QueryObserver } from "@tanstack/react-query";
import { client, mutate, peek, put, refresh, resetData, seedData } from "../src/data/query.ts";
import { sight } from "../src/data/sight.ts";

const realFetch = globalThis.fetch;
/** 假的伺服器：照順序回。 */
function serve(...answers: (Response | Error | ((url: string, init: RequestInit) => Response | Promise<Response>))[]) {
  const seen: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    const a = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (a instanceof Error) throw a;
    return typeof a === "function" ? a(url, init) : a.clone();
  }) as typeof fetch;
  return seen;
}
test.afterEach(() => void (globalThis.fetch = realFetch));
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

test("網址自動補上開頭；圖片和完整網址不動", () => {
  assert.equal(fullPath("/centers/1"), "/api/v3/centers/1");
  assert.equal(fullPath("me"), "/api/v3/me");
  assert.equal(fullPath("/api/v2/media/pub?k=a"), "/api/v2/media/pub?k=a");
  assert.equal(fullPath("https://a.tw/x"), "https://a.tw/x");
});
test("站內換頁：開頭只留一條斜線，不會變成別的網站；其他照原樣", () => {
  assert.equal(onSite("//a.tw/x"), "/a.tw/x");
  assert.equal(onSite("/\\\\/a.tw"), "/a.tw");
  for (const same of ["/", "/me?x=//1", "/course/a//b", "https://a.tw/x", "tel:119"]) assert.equal(onSite(same), same);
});
test("只重抓相關的：底下的、帶參數的算；名字剛好開頭一樣的不算", () => {
  assert.ok(underPath("/centers", "/centers"));
  assert.ok(underPath("/centers/1/news", "/centers"));
  assert.ok(underPath("/centers?q=a", "/centers"));
  assert.ok(!underPath("/centers-map", "/centers"));
  assert.ok(!underPath("/courses", "/centers"));
});
test("組網址參數：空的略過、中文會編碼", () => {
  assert.equal(withQuery("/find", { q: "自律 1", page: 2, empty: "", none: null, no: false, yes: true }), "/find?q=%E8%87%AA%E5%BE%8B%201&page=2&yes=1");
  assert.equal(withQuery("/find?a=1", { b: 2 }), "/find?a=1&b=2");
  assert.equal(withQuery("/find", {}), "/find");
});
test("伺服器給的中文原樣用；看不懂的一律說網站升級中，不給會員看英文", () => {
  assert.equal(errorFrom(400, { error: { code: "bad", message: "名字太長了" } }).message, "名字太長了");
  const e = errorFrom(500, null);
  assert.ok(e.upgrading);
  assert.match(e.message, /升級/);
});
test("程式寫錯的老實說、並記下來；只有連不上、在更新才說升級中", () => {
  const old = broken.tell;
  const told: unknown[] = [];
  broken.tell = (e) => void told.push(e);
  try {
    const bug = new TypeError("Cannot read properties of undefined (reading 'filter')");
    assert.equal(errorText(bug), BROKEN_MSG);
    assert.deepEqual(told, [bug]);
    // 程式檔下載不到、自己取消的：不是程式寫錯，不記。
    assert.match(errorText(new TypeError("Failed to fetch")), /升級|網路/);
    assert.match(errorText(new Error("Loading module http://x/s-1.js failed.")), /升級|網路/);
    assert.equal(errorText(new DOMException("The user aborted a request.", "AbortError")), "已取消");
    assert.equal(told.length, 1);
    // 伺服器說是自己的程式出錯：照它說的，不可以換成升級中的畫面。
    const boom = errorFrom(500, { error: { code: "error", message: BROKEN_MSG } });
    assert.deepEqual([boom.message, boom.upgrading], [BROKEN_MSG, false]);
    assert.ok(errorFrom(503, { error: { code: "busy", message: "忙" } }).upgrading);
  } finally {
    broken.tell = old;
  }
});
test("「先改畫面」自己出錯：照樣送出去", async () => {
  const old = broken.tell;
  let told = 0;
  broken.tell = () => void told++;
  try {
    put("/x-todos", { n: 1 });
    let sent = 0;
    const bad = (): never => {
      throw new TypeError("壞掉");
    };
    assert.equal(await mutate("/x-todos", bad, async () => ++sent), 1);
    assert.deepEqual([sent, told, peek("/x-todos")], [1, 1, { n: 1 }]);
  } finally {
    broken.tell = old;
  }
});

test("會員中心忙：照伺服器說的秒數等一下、自動再送，不用叫會員重按", async () => {
  const seen = serve(json({ error: { code: "identity_busy", message: "忙" } }, 503, { "retry-after": "0" }), json({ ok: 1 }));
  assert.deepEqual(await api("POST", "/x", { a: 1 }), { ok: 1 });
  assert.equal(seen.length, 2);
  assert.equal(seen[1]!.init.body, '{"a":1}');
});
test("沒有網路、伺服器丟回網頁：都變成看得懂的一句話", async () => {
  serve(new TypeError("Failed to fetch"));
  await assert.rejects(api("GET", "/x"), (e: RequestError) => e.status === 0 && /[\u4e00-\u9fff]/.test(e.message));
  serve(new Response("<html>", { status: 200 }));
  await assert.rejects(api("GET", "/x"), (e: RequestError) => e.upgrading);
});
test("每次都帶上登入模組給的標頭；用別人身分看畫面時修改先擋下", async () => {
  wireApi({
    headers: () => ({ "x-client-platform": "web" }),
    allow: (m) => {
      if (m !== "GET") throw new RequestError("只能看", 0, "view_only");
    },
  });
  const seen = serve(json({}));
  await api("GET", "/x");
  assert.equal((seen[0]!.init.headers as Record<string, string>)["x-client-platform"], "web");
  await assert.rejects(api("POST", "/x"), /只能看/);
  assert.equal(seen.length, 1);
  wireApi({ headers: () => ({}), allow: () => undefined });
});

test("帳本：畫面＝伺服器說的＋還在路上的改動；拿掉一個不影響別的", () => {
  const b = new PendingBook();
  const a1 = b.add("/p", (x: { n: number }) => ({ n: x.n + 1 }));
  const a2 = b.add("/p", (x: { n: number }) => ({ n: x.n + 10 }));
  assert.deepEqual(b.apply("/p", { n: 0 }), { n: 11 });
  assert.equal(b.done("/p", a1), true);
  assert.deepEqual(b.apply("/p", { n: 0 }), { n: 10 });
  assert.equal(b.done("/p", a2), false);
  assert.ok(!b.busy("/p"));
});
type Post = { liked: boolean; likes: number; name?: string };
const like = (p: Post): Post => ({ ...p, liked: true, likes: p.likes + 1 });
test("先改畫面再送出：成功留著、失敗只退這一次", async () => {
  resetData();
  put<Post>("/posts/1", { liked: false, likes: 5 });
  let ok!: () => void;
  const going = mutate<Post>("/posts/1", like, () => new Promise<void>((r) => (ok = r)));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(peek("/posts/1"), { liked: true, likes: 6 });
  ok();
  await going;
  assert.deepEqual(peek("/posts/1"), { liked: true, likes: 6 });

  const fail = mutate<Post>("/posts/1", (p) => ({ ...p, name: "改名" }), () => Promise.reject(new RequestError("不行", 400)));
  await assert.rejects(fail, /不行/);
  assert.deepEqual(peek("/posts/1"), { liked: true, likes: 6 });
});
test("兩個改動一起送，第一個失敗不會把第二個也退掉", async () => {
  resetData();
  put<Post>("/posts/2", { liked: false, likes: 1 });
  const a = mutate<Post>("/posts/2", like, () => new Promise((_, no) => setTimeout(() => no(new RequestError("不行", 400)), 20)));
  const b = mutate<Post>("/posts/2", (p) => ({ ...p, name: "好" }), () => new Promise<void>((r) => setTimeout(r, 40)));
  await assert.rejects(a);
  assert.deepEqual(peek("/posts/2"), { liked: false, likes: 1, name: "好" });
  await b;
  assert.deepEqual(peek("/posts/2"), { liked: false, likes: 1, name: "好" });
});
test("換人：舊的人的資料全部清掉；伺服器先給的可以直接放進去", async () => {
  put("/me/lists", [1]);
  resetData();
  assert.equal(peek("/me/lists"), undefined);
  seedData({ "/api/v3/home": { a: 1 }, "/courses": [2] });
  assert.deepEqual(peek("/home"), { a: 1 });
  assert.deepEqual(peek("/courses"), [2]);
  await refresh("/courses");
  assert.equal(client.getQueryCache().findAll().filter((q) => q.state.isInvalidated).length, 1);
  client.clear();
});
test("回到看過的頁：背後重新抓、抓回來一樣，都不用重畫；內容真的變了才重畫", async () => {
  let answer: object = { n: 1 };
  const opt = client.defaultQueryOptions({ queryKey: ["t", "one", "/home"], queryFn: async () => structuredClone(answer), staleTime: 0 });
  const o = new QueryObserver(client, opt);
  const eye = sight<ReturnType<typeof o.getCurrentResult>>();
  const look = () => eye.look(o.getCurrentResult(), o.options.queryHash ?? "");
  const quiet = () => new Promise((r) => setTimeout(r, 5));
  let stop = o.subscribe(() => undefined);
  const waiting = look();
  await quiet();
  const got = look();
  assert.notEqual(got, waiting);
  // 離開再回來：馬上重新抓。
  stop();
  stop = o.subscribe(() => undefined);
  assert.equal(o.getCurrentResult().isFetching, true);
  assert.equal(look(), got);
  await quiet();
  assert.equal(o.getCurrentResult().isFetching, false);
  assert.equal(look(), got);
  // 有畫面在顯示「正在更新」的，要跟著變。
  eye.busy = true;
  const before = look();
  void o.refetch();
  assert.notEqual(look(), before);
  await quiet();
  eye.busy = false;
  const now = look();
  answer = { n: 2 };
  await o.refetch();
  assert.notEqual(look(), now);
  stop();
  client.clear();
});
test("換了一份資料：就算長得一樣也要重畫，不可以停在「載入中」", () => {
  const eye = sight();
  const r = { data: null, error: null, status: "success", isFetching: false };
  const a = eye.look(r, "甲");
  assert.equal(eye.look({ ...r }, "甲"), a);
  assert.notEqual(eye.look({ ...r }, "乙"), a);
});
