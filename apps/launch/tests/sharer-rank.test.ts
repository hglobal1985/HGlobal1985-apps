import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSharerRank } from "../src/central.ts";

test("清單分享者的獎銜與獎章：直接用中央回傳的 rank_label 與 rank_badge", () => {
  const full = parseSharerRank({ rank_label: "金章", rank_badge: { badge_url: "https://id.hglobal1985.com/badges/r10.png?v=1", badge: { width: 380, height: 720, art_top: 100, art_bottom: 600 } } });
  assert.deepEqual(full, { rankLabel: "金章", rankBadge: "https://id.hglobal1985.com/badges/r10.png?v=1", rankBadgeArt: { width: 380, height: 720, top: 100, bottom: 600, left: 0, right: 380, ref: 720 }, rankCode: null });
  // 該獎銜沒有圖：只有名稱
  assert.deepEqual(parseSharerRank({ rank_label: "安麗寶寶", rank_badge: null }), { rankLabel: "安麗寶寶", rankBadge: null, rankBadgeArt: null, rankCode: null });
  // 會員沒開 Amway 或獎銜未審核：全是 null → 不顯示
  assert.equal(parseSharerRank({ rank_label: null, rank_badge: null }), null);
  assert.equal(parseSharerRank({}), null);
  // 圖片網址不是 https 或圖案範圍不完整：不顯示圖，仍顯示名稱
  assert.equal(parseSharerRank({ rank_label: "金章", rank_badge: { badge_url: "http://x/y.png", badge: { width: 380, height: 720, art_top: 1, art_bottom: 2 } } })?.rankBadge, null);
  assert.equal(parseSharerRank({ rank_label: "金章", rank_badge: { badge_url: "https://x/y.png", badge: { width: 380 } } })?.rankBadge, null);
  // 也容忍放在 fields 裡
  assert.equal(parseSharerRank({ fields: { rank_label: "銀章" } })?.rankLabel, "銀章");
});

test("獎章只顯示本體＋只有自己看得到（串接指令 2026-12-09.13）：左右緣解析、獎銜代碼、換成看的人那一套", async () => {
  const { restyleRank } = await import("../src/central.ts");
  // 左右緣有給就用；不合理（右緣超過圖寬）就當整張寬
  const r = parseSharerRank({ rank_label: "鑽石", fields: { rank: "Diamond" }, rank_badge: { badge_url: "https://id.hglobal1985.com/badges/2019_A60_PHOTO/Diamond.png?v=1", badge: { width: 1033, height: 1118, art_top: 86, art_bottom: 977, art_left: 94, art_right: 918, ref_height: 1392 } } });
  assert.deepEqual(r?.rankBadgeArt, { width: 1033, height: 1118, top: 86, bottom: 977, left: 94, right: 918, ref: 1392 });
  assert.equal(r?.rankCode, "Diamond");
  const bad = parseSharerRank({ rank_label: "鑽石", rank_badge: { badge_url: "https://x/y.png", badge: { width: 100, height: 200, art_top: 0, art_bottom: 200, art_left: 10, art_right: 101 } } });
  assert.deepEqual([bad?.rankBadgeArt?.left, bad?.rankBadgeArt?.right], [0, 100]);
  // 看的人選了 2016：用獎銜代碼對照；沒有對照函式（訪客）就原樣
  const mine = { url: "https://id.hglobal1985.com/badges/2016/Diamond.png?v=1", width: 365, height: 220, top: 0, bottom: 220, left: 0, right: 365, ref: 246 };
  const f = (code: string | null | undefined, label: string) => (code === "Diamond" || label === "鑽石" ? mine : null);
  assert.equal(restyleRank(r, f)?.rankBadge, mine.url);
  assert.equal(restyleRank(r, f)?.rankBadgeArt?.width, 365);
  assert.equal(restyleRank(r, null)?.rankBadge, r?.rankBadge);
  // 看的人那一套沒有這個獎銜的圖：不顯示圖，名稱照舊
  assert.deepEqual(restyleRank(r, () => null), { ...r, rankBadge: null, rankBadgeArt: null });
});

