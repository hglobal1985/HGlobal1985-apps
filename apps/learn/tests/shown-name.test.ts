/** 還沒填本名的會員：先顯示登入帳號的名稱（杜杜龍 2026-12-27）；公開頁不說那不是本名，審核和名單要標出來，也不當真名存。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PersonPage, ReviewPage, RosterPage } from "../src/shared.ts";
import { start } from "./chat-world.ts";
import { type World, world } from "./world.ts";

const nameless = (w: Pick<World, "cards">, id: string, name: string): void => void Object.assign(w.cards.find((c) => c.id === id)!, { name, noName: true });

test("個人頁：顯示登入帳號的名稱，不多給別的；上過台的用教材上寫的名字", async () => {
  const w = await world();
  nameless(w, "consumer", "小安 LINE");
  nameless(w, "partner", "小林 LINE");
  const me = w.as("newbie");
  const plain = (await me.get<PersonPage>("/people/consumer")).body;
  assert.deepEqual([plain.who.name, "noName" in plain.who], ["小安 LINE", false]);
  const speaker = (await me.get<PersonPage>("/people/p1")).body;
  assert.deepEqual([speaker.who.name, "noName" in speaker.who], ["林示範", false]);
});

test("報名：審核、名單標出沒有本名的；用顯示的名稱找得到；報名紀錄不存這個名稱", async () => {
  const w = await world();
  nameless(w, "partner", "小林 LINE");
  for (const who of ["partner", "newbie"]) assert.equal((await w.as(who).post("/orders", { course: "c-invite" })).status, 200);
  const review = async (q = "") => (await w.as("super").get<ReviewPage>(`/orders/review${q}`)).body.items.map((r) => [r.who.name, r.who.noName]);
  assert.deepEqual((await review()).sort(), [["小林 LINE", true], ["新人範例", undefined]]);
  assert.deepEqual(await review(`?q=${encodeURIComponent("小林")}`), [["小林 LINE", true]]);
  assert.deepEqual(w.all("SELECT name FROM orders ORDER BY name"), [{ name: "" }, { name: "新人範例" }]);
  assert.equal((await w.as("super").get<RosterPage>("/courses/c-invite/roster")).body.items.find((r) => r.who.id === "partner")!.who.noName, true);
  for (const path of ["/courses/c-invite/roster.csv", "/orders/review.csv"]) assert.match(await (await w.as("super").raw(`/api/v3${path}`)).text(), /小林 LINE（未填本名）/, path);
});

test("聊天：清單和搜尋用顯示的名稱；以前抄下來的「（未填本名）」不再出現", async () => {
  const w = await start();
  nameless(w, "newbie", "小新 LINE");
  const id = await w.open("partner", "newbie");
  await w.say("partner", id, "你好");
  assert.ok(JSON.stringify(await w.list("partner")).includes("小新 LINE"));
  w.env.CHAT.raw.exec("UPDATE chat_people SET name = '（未填本名）' WHERE sub = 'newbie'");
  w.down();
  assert.ok(!JSON.stringify(await w.list("partner")).includes("未填本名"));
});
