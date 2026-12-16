import assert from "node:assert/strict";
import { test } from "node:test";
import { GREET, INFO_THANKS, INFO_WISH, OK_PRAISE, OK_WISH, RETRY_INVITE, RETRY_WISH, politeReply, babyName } from "../src/line-phrases.ts";

test("LINE 回覆詞庫：數量夠多、沒有重複、一律正面表述（杜杜龍 2026-12-12）", () => {
  const all = { GREET, OK_PRAISE, OK_WISH, INFO_THANKS, INFO_WISH, RETRY_INVITE, RETRY_WISH };
  for (const [name, list] of Object.entries(all)) {
    assert.equal(new Set(list).size, list.length, `${name} 有重複的句子`);
    for (const t of list) assert.doesNotMatch(t, /辛苦|抱歉|不便|不好意思|麻煩|對不起|失敗|可惜|遺憾|困擾|打擾/, `${name}「${t}」不是正面表述`);
  }
  assert.ok(GREET.length >= 55, "問候語至少 55 種");
  assert.ok(OK_PRAISE.length * OK_WISH.length >= 80, "存好了的結尾至少 80 種組合");
  assert.ok(INFO_THANKS.length * INFO_WISH.length >= 30, "重複／處理中的結尾至少 30 種組合");
  assert.ok(RETRY_INVITE.length * RETRY_WISH.length >= 20, "沒存成功的結尾至少 20 種組合");
  assert.match(politeReply("王小明 白金", "✅ 照片已存進你的Line儲存櫃。"), /^王小明 白金 .+！\n\n✅ 照片已存進你的Line儲存櫃。\n\n.+/);
  assert.match(politeReply("", "⚠️ 照片沒有存成功：檔案太大"), /^⚠️ 照片沒有存成功：檔案太大\n\n.+/);
});

test("LINE 文字：聊天還是要存（杜杜龍 2026-12-12）", async () => {
  const { chatOrSave } = await import("../src/line-phrases.ts");
  for (const t of ["嗨", "謝謝", "請問怎麼用", "你好，我想問一下儲存櫃怎麼分享給團隊？", "這個要怎麼刪除"]) assert.equal(chatOrSave(t).chat, true, t);
  assert.deepEqual(chatOrSave("存：明天 10 點新竹中心"), { chat: false, text: "明天 10 點新竹中心" });
  const note = "12/15 新竹中心會議記錄\n1. 下個月講師安排\n2. 場地費用確認\n3. 新人培訓流程";
  assert.deepEqual(chatOrSave(note), { chat: false, text: note });
});

test("LINE 稱呼：去掉姓氏、不加獎銜、後面加寶貝", () => {
  assert.equal(babyName("杜建龍"), "建龍寶貝");
  assert.equal(babyName("王明"), "明寶貝");
  assert.equal(babyName("歐陽娜娜"), "娜娜寶貝");
  assert.equal(babyName("司馬光"), "光寶貝");
  assert.equal(babyName("張陳美玲"), "美玲寶貝");
  assert.equal(babyName("Grace 鍾麗淑"), "麗淑寶貝");
  assert.equal(babyName("Grace"), "Grace寶貝");
  assert.equal(babyName(""), "");
});

test("「綁定」這類字會被認出來（只回綁定連結，杜杜龍 2026-12-16）", async () => {
  const { isBindWord } = await import("../src/line.ts");
  for (const t of ["綁定", " 綁定 ", "绑定", "綁定LINE", "bind", "綁定！"]) assert.equal(isBindWord(t), true, t);
  for (const t of ["請問怎麼綁定", "綁定好了嗎", "明天開會"]) assert.equal(isBindWord(t), false, t);
});
