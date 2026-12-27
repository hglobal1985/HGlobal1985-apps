/** 串接說明：公開讀得到、沒有鑰匙；內容改了版本一定要跟著加，不然已經接好的 App 不知道要補差異。 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { App } from "../src/apps.ts";
import { HANDOFF, handoffText } from "../src/handoff.ts";
import { as, world } from "./world.ts";

/** 現在這一版的內容。說明改了：先把 handoff.ts 的版本加上去，再把這裡換成新的兩個值。 */
const NOW = { version: "2026-12-27.5", print: "3768a406b5011548" };
const app = (kind: App["kind"]): App => ({
  id: "demo", name: "示範 App", state: "on", why: null, kind, url: "https://demo.example", icon: null, pos: 1, callback: "https://demo.example/back", origins_json: "[]", returns_json: "[]", fields_json: "[]",
  scopes_json: kind === "inside" ? '["profile.read"]' : null, purposes_json: "[]", google_json: "[]", config_json: "{}", min_version: "", ios: null, android: null, hook_url: null, hook_on: 0, hook_ver: 1, people_url: null, day_limit: 100,
  created_at: "", updated_at: "", by_id: null, origins: [], returns: [], fields: ["display_name"], purposes: [],
});
test("內容改了，版本要跟著加", () => {
  const all = [...(["inside", "outside", "login"] as const).map((k) => handoffText(app(k), "https://id.example")), handoffText(app("login"), "https://id.example", [], true)].map((x) => x.replaceAll(HANDOFF.version, "").replaceAll(HANDOFF.updated, "")).join("\n");
  const print = createHash("sha256").update(all).digest("hex").slice(0, 16);
  assert.deepEqual({ version: HANDOFF.version, print }, NOW, "串接說明的內容變了：handoff.ts 的 version 加一版，再把這個測試的 NOW 改成新的");
});
test("認人、連結、合併帳號的九條：每一種接法都寫，而且一模一樣", () => {
  const part = (k: App["kind"]) => /## 認人、連結、合併帳號[\s\S]*?參考實作：.*/.exec(handoffText(app(k), "https://id.example"))?.[0];
  const nine = part("login")!;
  assert.deepEqual([...nine.matchAll(/^(\d)\. /gm)].map((m) => m[1]), ["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  assert.match(nine, /這是你的另一個帳號，要合併成一個嗎？/);
  assert.match(nine, /10 分鐘內有效、只能用一次/);
  assert.deepEqual([part("inside"), part("outside")], [nine, nine]);
  // 會員中心自己合併：收得到通知的寫怎麼收，收不到的寫清楚收不到。
  assert.match(handoffText(app("outside"), "https://id.example"), /`merged` 的 `member` 是被併掉的編號/);
  assert.match(handoffText(app("login"), "https://id.example"), /`previous_subs`/);
  assert.doesNotMatch(handoffText(app("outside"), "https://id.example"), /previous_subs/);
  assert.match(handoffText(app("login"), "https://id.example"), /電話、信箱都不會給/, "沒有登記的網站照舊不給信箱");
  assert.match(handoffText(app("login"), "https://id.example", [], true), /openid profile email/);
  for (const k of ["inside", "outside", "login"] as const) assert.doesNotMatch(handoffText(app(k), "https://id.example"), /不可以改連過去/, "舊的那一條和第 4 條衝突，要拿掉");
});
test("公開網址：純文字、每一種接法寫的不一樣、沒有鑰匙", async () => {
  const w = await world();
  const r = await w.open("/handoff/homework");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type")!, /text\/plain/);
  const text = await r.text();
  assert.match(text, /內部連線/);
  assert.match(text, /\/v1\//, "舊接法照舊寫著");
  assert.doesNotMatch(text, /hg[os]_[\w-]{10}/);
  await (await as(w, "super")).ok("apps/save", { id: "farapp", name: "外面的 App", kind: "outside", url: "https://far.example", fields: ["display_name"], create: true });
  assert.match(await (await w.open("/handoff/farapp")).text(), /outside\(\{ url: "https:/);
  await (await as(w, "super")).ok("apps/save", { id: "farlogin", name: "只登入的網站", kind: "login", url: "https://far.example", returns: ["https://far.example/auth/back"], create: true });
  const login = await (await w.open("/handoff/farlogin")).text();
  assert.match(login, /登入後轉回：https:\/\/far\.example\/auth\/back/, "轉回網址要一字不差，說明裡就要寫");
  assert.match(login, /client_id：farlogin/);
  assert.doesNotMatch(login, /刪除會員|可以查的欄位/, "收不到的通知、查不到的資料不要寫");
  assert.equal((await w.open("/handoff/nobody")).status, 404);
});
