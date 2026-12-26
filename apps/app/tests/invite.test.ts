import assert from "node:assert/strict";
import { test } from "node:test";
import type { FormView, InviteCard } from "@shared/id-api.ts";
import { cardFills, cardState, cardText, inviteText } from "@/features/account/invite/say.ts";

const NOW = Date.parse("2026-12-26T04:00:00Z");
const card = (x: Partial<InviteCard> = {}): InviteCard => ({ id: "AbC", by_id: "m", name: null, identity: "business", unit: null, rank: null, note: null, max_uses: 1, uses: 0, expires_at: "2027-01-07T04:00:00Z", created_at: "2026-12-26T00:00:00Z", ended_at: null, people: [], alive: true, ...x });

test("邀請卡的狀態：還能不能用、剩幾天、用過幾次", () => {
  assert.equal(cardState(card(), NOW), "還沒有人用・剩 12 天");
  assert.equal(cardState(card({ max_uses: 5, uses: 2 }), NOW), "2 位用過・還可以用 3 次・剩 12 天");
  assert.equal(cardState(card({ expires_at: "2026-12-26T15:00:00Z" }), NOW), "還沒有人用・今天到期");
  assert.equal(cardState(card({ uses: 1, alive: false }), NOW), "用過了");
  assert.equal(cardState(card({ max_uses: 5, uses: 5, alive: false }), NOW), "5 位都用過了");
  assert.equal(cardState(card({ alive: false, expires_at: "2026-12-20T00:00:00Z" }), NOW), "過期了");
  assert.equal(cardState(card({ alive: false, ended_at: "2026-12-25T00:00:00Z" }), NOW), "已停用");
});
test("邀請卡先填好了什麼；傳出去的字寫明是誰邀請的，網址在最後一行", () => {
  const form = { identities: [{ value: "business", label: "安麗事業經營者", required: [] }], centers: [{ id: "c1", name: "示範一中心" }], ranks: [{ code: "platinum", name: "白金" }] } as unknown as FormView;
  assert.equal(cardFills(form, card({ unit: "c1", rank: "platinum" })), "安麗事業經營者・示範一中心・白金");
  assert.equal(cardFills(form, card({ unit: "沒有這個", identity: null })), "");
  assert.match(cardText(card({ name: "王範例" }), "林示範", "https://x/join/AbC"), /^王範例，林示範 邀請你[\s\S]*\nhttps:\/\/x\/join\/AbC$/);
  assert.match(inviteText("林示範", "https://x/join/TW1"), /^林示範 邀請你加入寰宇行動大學\n[\s\S]*\nhttps:\/\/x\/join\/TW1$/);
});
