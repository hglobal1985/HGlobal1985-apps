import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// 杜杜龍 2026-12-24：閒置到期而 stop() 無效時一定會強制關閉；有檔案在轉時一定不會。用真的官方套件＋真的 Converter 測，只有容器和資料庫是假的。
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers") return { url: "data:text/javascript,export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}};export class WorkerEntrypoint{};export const env={}", shortCircuit: true, format: "module" };
    // 官方套件的檔案互相引用時沒寫副檔名（打包工具會自己補，Node 不會）。
    if (/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec) && ctx.parentURL?.includes("@cloudflare/containers")) return next(`${spec}.js`, ctx);
    return next(spec, ctx);
  },
});
const { Converter } = await import("../src/index.ts");

type Reply = () => Response | Promise<Response>;
/** 假容器：obeys＝收到關機訊號會不會自己結束。 */
function make(o: { obeys: boolean; reply?: Reply; stopMs?: number; keepGrace?: boolean }) {
  const log: string[] = [];
  let exit = () => {};
  const c = {
    running: true,
    signal(n: number) {
      log.push(`signal ${n}`);
      if (o.obeys) setTimeout(() => ((c.running = false), exit()), o.stopMs ?? 20);
    },
    async destroy() {
      log.push("destroy");
      c.running = false;
      exit();
    },
    start() {
      log.push("start");
      c.running = true;
    },
    monitor: () => new Promise<void>((ok) => (exit = ok)),
    getTcpPort: () => ({
      fetch: async (url: string) => {
        if (!c.running) throw Error("the container is not listening");
        if (!String(url).includes("/cover")) return new Response("ok"); // 官方套件開機時的敲門
        log.push("request");
        return (o.reply ?? (() => new Response("jpg")))();
      },
    }),
  };
  const kv = new Map<string, unknown>([["__CF_CONTAINER_STATE", { status: "healthy", lastChange: 0 }]]);
  const storage = { get: async (k: string) => kv.get(k), put: async (k: string, v: unknown) => void kv.set(k, v), kv: { get: (k: string) => kv.get(k), put: (k: string, v: unknown) => void kv.set(k, v) }, setAlarm: async () => {}, deleteAlarm: async () => {}, sync: async () => {}, sql: { exec: () => [] } };
  const ctx = { id: "test", container: c, storage, blockConcurrencyWhile: (f: () => unknown) => f(), waitUntil: () => {}, abort: () => {}, exports: { ContainerProxy: () => ({}) } };
  const conv = new Converter(ctx as never, {} as never);
  if (!o.keepGrace) conv.graceMs = 300; // 測試不用真的等 15 秒
  /** 讓閒置時間到，跑一次官方套件的定時檢查。 */
  const expire = async () => {
    await new Promise((ok) => setTimeout(ok, 0));
    (conv as unknown as { sleepAfterMs: number }).sleepAfterMs = 1;
    await conv.alarm({ isRetry: false, retryCount: 0 } as never);
  };
  const ask = () => conv.fetch(new Request("https://convert/cover?ext=ppt", { method: "POST", body: "x" }) as never);
  return { c, log, conv, expire, ask };
}
// Cloudflare 才有的兩樣東西，Node 沒有。
(globalThis as Record<string, unknown>).IdentityTransformStream ??= TransformStream;
Object.defineProperty(Response.prototype, "webSocket", { value: null });
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

test("設定值沒有被改掉：閒置 3 分鐘、給 15 秒自己結束", () => {
  const { conv } = make({ obeys: true, keepGrace: true });
  assert.equal(conv.sleepAfter, "3m");
  assert.equal(conv.graceMs, 15_000);
});

test("閒置到期、容器自己結束：不必強制關閉", async () => {
  const t = make({ obeys: true });
  await t.expire();
  assert.deepEqual(t.log, ["signal 15"]);
  assert.equal(t.c.running, false);
});

test("閒置到期、通知關機沒有用（這次的問題）：一定會強制關閉", async () => {
  const t = make({ obeys: false });
  const at = Date.now();
  await t.expire();
  assert.deepEqual(t.log, ["signal 15", "destroy"]);
  assert.ok(Date.now() - at >= 290, "先給它時間自己結束");
  assert.equal(t.c.running, false);
});

test("通知關機這一步自己出錯：照樣會強制關閉", async () => {
  const t = make({ obeys: false });
  t.c.signal = () => {
    throw Error("壞掉");
  };
  await t.expire();
  assert.deepEqual(t.log, ["destroy"]);
});

test("有檔案在轉：不通知關機、不強制關閉，轉完結果正常", async () => {
  let done!: (r: Response) => void;
  const t = make({ obeys: false, reply: () => new Promise((ok) => (done = ok)) });
  const res = t.ask();
  await wait(20);
  await Promise.race([t.expire(), wait(500)]);
  await t.conv.onActivityExpired(); // 就算時間判斷出錯、直接被叫去關機，也不會關
  assert.deepEqual(t.log, ["request"]);
  done(new Response("第一頁"));
  assert.equal(await (await res).text(), "第一頁");
  assert.equal(t.c.running, true);
  await (t.conv as unknown as { scheduleNextAlarm(): Promise<void> }).scheduleNextAlarm(); // 收掉還在等的計時器，測試才會馬上結束
});

test("結果還沒傳完（還在下載）：也算進行中，不會關", async () => {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const t = make({ obeys: false, reply: () => new Response(new ReadableStream({ start: (c) => void (ctl = c) })) });
  const res = await t.ask();
  await t.conv.onActivityExpired();
  assert.deepEqual(t.log, ["request"]);
  ctl.enqueue(new TextEncoder().encode("ab"));
  ctl.close();
  assert.equal(await res.text(), "ab");
  await wait(20);
  await t.conv.onActivityExpired(); // 傳完了：可以關
  assert.deepEqual(t.log, ["request", "signal 15", "destroy"]);
});

test("正在關機時送來新檔案：等關完、自動重新開機、轉檔成功（自己結束與強制關閉都一樣）", async () => {
  for (const obeys of [true, false]) {
    const t = make({ obeys, stopMs: 100 });
    const closing = t.expire();
    await wait(30);
    const res = await t.ask();
    await closing;
    assert.equal(await res.text(), "jpg");
    assert.deepEqual(t.log, obeys ? ["signal 15", "start", "request"] : ["signal 15", "destroy", "start", "request"]);
  }
});

test("關機後再送檔案：自動開機並轉檔成功", async () => {
  const t = make({ obeys: true });
  await t.expire();
  assert.equal(await (await t.ask()).text(), "jpg");
  assert.deepEqual(t.log, ["signal 15", "start", "request"]);
});

test("強制關閉失敗：不會整個當掉，下次閒置到期會再試", async () => {
  const t = make({ obeys: false });
  const real = t.c.destroy;
  t.c.destroy = async () => {
    t.log.push("destroy 失敗");
    throw Error("平台忙");
  };
  await t.expire();
  t.c.destroy = real;
  await t.expire();
  assert.deepEqual(t.log, ["signal 15", "destroy 失敗", "signal 15", "destroy"]);
});
