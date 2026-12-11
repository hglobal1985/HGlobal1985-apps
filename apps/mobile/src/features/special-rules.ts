import { HQ_UNIT, TREASURE_COURSE_ID, TREASURE_TITLE } from "@/api/client";
import { isCompanyHost } from "@/features/courses/unit-filter";
import { isHqCenter } from "@/features/courses/center-list-ids";

/**
 * 【本卡特殊規則：全站唯一一份清單】（杜杜龍 2026-12-09）
 * 編輯面板第一行的亮色橫幅（`SpecialRulesBanner`）要顯示的內容都寫在這裡：這張卡和別張卡不一樣的地方、只屬於這張卡這一頁的專用規則。
 * 沒有特殊規則就回空陣列（橫幅不顯示）。之後只要某張卡（課程卡、清單卡、中心卡、系列卡…）有特殊要求，**一律加在這裡**，畫面不用改。
 * 文字給杜杜龍看：白話、一條一件事，不寫程式名稱。
 */

/** 中心卡（中心頁「編輯」面板）。 */
export function centerSpecialRules(center: string): string[] {
  if (isHqCenter(center)) {
    return [
      "分類標籤只顯示「交通方式」「EDM」「相簿」：課表、重播、附件不顯示（杜杜龍 2026-12-09）。",
      "「交通方式」是總部專屬分類標籤、固定排第一個，內容是「基本資料」填的地址和停車資訊（杜杜龍 2026-12-11）。",
      "右下角＋沒有「上傳課表」，這個面板也沒有「課表管理」。",
      "列出的卡片：指導單位是寰宇總部，或主辦單位有寰宇總部的課程卡、清單卡（不像其他中心只列自己主辦、沒勾指導單位的卡）。",
      "EDM 包含所有寰宇總部課程的 EDM，課程一建立 EDM 就馬上出現在這裡。",
      "中心卡右下角的數字也用同一個條件計算。",
      "分享網址：短網址 /hq；永久網址 /courses?center=寰宇總部。",
    ];
  }
  return [];
}

type CardLike = { id: string; title: string; zone?: string | null; guidanceUnit?: string | null; hostUnit?: string | null; isList?: boolean; lessons?: { linkType?: string }[] };

/** 課程卡、清單卡（課程頁編輯模式「設定」第一行）。 */
export function courseSpecialRules(c: CardLike): string[] {
  const out: string[] = [];
  if (c.id === TREASURE_COURSE_ID || c.title.trim() === TREASURE_TITLE) {
    out.push(
      "每個安麗品牌一個區塊（名稱、Logo 跟著品牌資料），品牌改名這裡自動跟著變。",
      "和「安麗品牌館」雙向連結：每張品牌卡最前面都有一個「成交百寶箱」連結區塊，內容就是這裡同品牌的區塊，只存一份。",
      "品牌的順序兩邊共用：在品牌館調整卡片順序，這裡的區塊順序跟著變，反過來也一樣。",
      "開放「區塊新增照片」，照片在相簿有自己的「成交百寶箱」大類別。",
      "主辦單位維持空白，不要改成「安麗公司」（它只是把部分教材連結進品牌館）。",
      "在課程首頁放在「寰宇課程活動」底下，沒有獨立的大卡。",
    );
  }
  if (c.zone === "amway_brand") {
    out.push(
      "安麗品牌館的品牌卡：主辦單位一律是「安麗公司」，系統自動建立的品牌卡也一樣。",
      "最前面固定有一個「成交百寶箱」連結區塊，內容來自成交百寶箱裡同品牌的區塊。",
      "開放「區塊新增照片」。",
    );
  }
  const amway = (c.lessons ?? []).filter((l) => l.linkType === "amway_learn").length;
  if (amway) out.push(`有 ${amway} 份「安麗行動大學」連結教材（tw.click.amway.com）：這類教材一律是「短片」，編輯面板的短片勾選固定打勾、灰色不能改（杜杜龍 2026-12-11）。`);
  if (isCompanyHost(c.hostUnit) || c.zone === "amway_brand") out.push("教材算「公司素材」：課程列表的「公司」眼睛打開時，只看這類教材。");
  if ((c.guidanceUnit ?? "") === HQ_UNIT) {
    out.push(
      "有勾「指導單位：寰宇總部」：不會列在主辦中心的中心頁（列表、縮圖、檔案都不列），改列在「寰宇總部」中心頁，EDM 也出現在寰宇總部。",
      c.isList ? "分享網址照清單卡的規則。" : "短網址用系列的縮寫（系列有設定短網址時），不是主辦中心的縮寫。",
    );
  }
  return out;
}

/** 系列卡（系列頁「編輯系列卡」面板第一行）。 */
export function seriesSpecialRules(s: { guidanceUnit: string; hostUnit: string }): string[] {
  const out: string[] = [];
  if (s.guidanceUnit)
    out.push(`整個系列的指導單位是「${s.guidanceUnit}」：同系列新舊課程一律強制一致，課程設定裡的指導單位勾選框反灰、不能改。`);
  if (s.hostUnit) out.push(`整個系列的主辦單位是「${s.hostUnit}」：同系列課程一律用這個主辦單位。`);
  return out;
}
