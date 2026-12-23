import assert from "node:assert/strict";
import { test } from "node:test";
import { rankEligibility, rankEligibilityChecked, setCentralFetch } from "../src/central.ts";

// 杜杜龍 2026-12-18：還沒綁定 LINE 的人進「Line雲端頻道」卡在「誰可以擁有」資格表、看不到「加好友」。
// 原因：會員中心一時沒回應時，資格被當成「不符合」。現在分三種：符合／不符合／問不到（null）；問不到不可以當成不符合。
const ISS = "https://id.hglobal1985.com";

test("儲存櫃資格：會員中心沒回應＝問不到（null），不是不符合；快取裡的「不符合」過期就重新問", async () => {
  let mode: "down" | "throw" | "no" | "yes" = "down";
  let asked = 0;
  setCentralFetch(async (url) => {
    if (url.replace(ISS, "").split("?")[0] !== "/v1/eligibility/check-batch") return new Response("{}", { status: 404 });
    asked++;
    if (mode === "throw") throw new Error("timeout");
    if (mode === "down") return new Response("{}", { status: 503 });
    return new Response(JSON.stringify({ results: [{ allowed: mode === "yes" }] }), { status: 200 });
  });

  // 會員中心回錯誤、或連線逾時：回 null（還不知道），而且不記進快取。
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3", 0), null);
  mode = "throw";
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3", 0), null);
  assert.equal(asked, 6, "失敗不快取，每次都重問（一瞬間出錯會自動再問，每次最多問三遍；串接指令 2026-12-23.1）");

  // 會員中心明確說不符合：false。
  mode = "no";
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3", 0), false);
  assert.equal(asked, 7);
  // 其他地方（課程、報名）照舊用快取：10 分鐘內不重問。
  assert.equal((await rankEligibility("m_new", "tok", ["Percent_3"])).get("Percent_3"), false);
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3"), false);
  assert.equal(asked, 7, "沒有要求重問時用快取");

  // 會員剛補好獎銜：儲存櫃頁每幾秒自動再問，剛問到的「不符合」15 秒內先用快取（不必每次都打擾會員中心）…
  mode = "yes";
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3", 15_000), false);
  assert.equal(asked, 7, "「不符合」還很新，先用快取");
  // …超過時間就不採用、重新問，拿到「符合」（這裡用 0 代表已經超過）。
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3", 0), true);
  assert.equal(asked, 8);
  // 「符合」照常用快取，不再打擾會員中心；之後會員中心斷線也不影響。
  mode = "down";
  assert.equal(await rankEligibilityChecked("m_new", "tok", "Percent_3", 0), true);
  assert.equal(asked, 8);

  // 不設門檻（none）不用問。
  assert.equal(await rankEligibilityChecked("m_new", "tok", "none", 0), true);
  assert.equal(asked, 8);
});
