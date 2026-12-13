import { Platform } from "react-native";
import type { OrderStatus } from "@/api/client";

export const ntd = (n: number) => `NT$${n.toLocaleString()}`;

/** 日期顯示一律不補 0：2026/11/8 7:30（分鐘仍保留兩位數，7:03 不能寫成 7:3）。 */
export function dateTime(isoText: string): string {
  const d = new Date(isoText);
  return `${dateOnly(isoText)} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** 只顯示日期：2026/11/8（不補 0）。 */
export function dateOnly(isoText: string): string {
  const d = new Date(isoText);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

/** 「2026-11-08」→「2026/11/8」（不補 0）。 */
export function plainDate(ymd: string): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(ymd);
  return m ? `${Number(m[1])}/${Number(m[2])}/${Number(m[3])}` : ymd;
}

type Tone = "warning" | "success" | "danger" | "neutral";
export function orderStatus(o: { status: OrderStatus; deferred?: boolean; revoked?: boolean }): { label: string; tone: Tone } {
  if (o.revoked) return { label: "已撤銷", tone: "danger" };
  if (o.status === "opened") return { label: "已開通", tone: "success" };
  if (o.status === "rejected") return { label: "已退回", tone: "danger" };
  return o.deferred ? { label: "延後再審", tone: "neutral" } : { label: "待審核", tone: "warning" };
}
export const payMethodLabel: Record<string, string> = { cash: "現金", transfer: "轉帳", vip: "VIP 免繳費", online: "LINE Pay", free: "免費" };
export const eventLabel: Record<string, string> = { submit: "送出報名", paid: "確認已繳費，開通", vip: "VIP 免繳費，開通", reject: "退回", defer: "延後再審", revoke: "撤銷開通", message: "留言", note: "私人備註" };

/** 通知連結在 App 上若指向 Web 限定頁面（報名、審核），改帶到我的課程。 */
export function noticeTarget(link: string): string {
  // 學員的報名紀錄（含付費報名）只在網頁版；審核頁 App 也能用（杜杜龍 2026-12-06 第 7 題）。
  if (Platform.OS !== "web" && link.startsWith("/orders")) return "/learning";
  return link;
}

/** 日期時間輸入：「2026-12-01 19:30」⇄ ISO。空白回傳 null；格式錯誤回傳 undefined。 */
export function parseLocal(textValue: string): string | null | undefined {
  const t = textValue.trim();
  if (!t) return null;
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(t);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
export function toLocal(isoText: string | null | undefined): string {
  if (!isoText) return "";
  const d = new Date(isoText);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 活動日期顯示（不補 0）：單日「2026/11/20」，連續多天「2026/11/20～11/22」。 */
export function eventDays(start: string | null | undefined, end?: string | null): string {
  if (!start) return "";
  if (!end || end === start) return plainDate(start);
  return `${plainDate(start)}～${plainDate(end).split("/").slice(1).join("/")}`;
}

/** 單位名稱不顯示教育中心的數字代碼：「飛登 013」→「飛登」。 */

let customCenterNames: Record<string, string> = {};
export const centerKeyOf = (l: string) => l.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
/** 載入教育中心的自訂名稱（由 state/center-names.tsx 的 CenterNamesProvider 設定）。 */
export const setCenterNames = (m: Record<string, string>) => {
  customCenterNames = m;
};

/**
 * 全站唯一的「教育中心名稱」來源：有自訂名稱（編輯中心頁設定）就用自訂；沒有就用預設格式「去掉數字代碼＋中心」
 * （「南京 062」→「南京中心」、「美國洛杉磯」→「美國洛杉磯中心」、「台北中心」→「台北中心」，與分享預覽標題的名稱部分一致，後端規則在 apps/launch/src/og.ts；杜杜龍 2026-11-15 指定預設改為 XX中心）。
 * 所有顯示中心名稱的地方一律用它。
 */
export function centerTitle(label: string): string {
  const custom = customCenterNames[centerKeyOf(label)];
  if (custom) return custom;
  // 杜杜龍 2026-11-17：取消「自動在後面加中心二個字」，中央的名稱怎麼寫就怎麼顯示（只拿掉尾巴的數字代碼）。
  return label.replace(/\s*\d+\s*$/, "").trim() || label;
}

/** 中心簡稱（公告橫條用，杜杜龍 2026-11-21）：只留地名或中心名稱——「新竹中心」→「新竹」、「嘉義生活美學館」維持原樣。 */
export function centerShort(label: string): string {
  const t = centerTitle(label);
  const s = t.replace(/(教育)?中心$/, "").trim();
  return s.length >= 2 ? s : t;
}

/** 章節長度：「12分鐘」（超過 60 分鐘也一樣用分鐘，不顯示「小時」、不加「約」；沒有長度回空字串。杜杜龍 2026-11-16）。 */
/** 影片長度文字：60 分鐘以內「N分鐘」，超過 60 分鐘「X小時Y分鐘」（整點只寫「X小時」；杜杜龍 2026-11-25）。 */
/** 檔案大小：統一用 MB、小數一位（杜杜龍 2026-12-07；不到 0.1MB 顯示 0.1MB）；沒有大小回空字串。 */
export const sizeText = (bytes: number | null | undefined): string => (!bytes || bytes <= 0 ? "" : `${Math.max(0.1, Math.round(bytes / 104857.6) / 10).toFixed(1)}MB`);

export const minutesText = (m: number | null | undefined): string => {
  if (!m || m <= 0) return "";
  if (m <= 60) return `${m}分鐘`;
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  return r ? `${h}小時${r}分鐘` : `${h}小時`;
};

/** 章節的分享者顯示：「李講師﹒白金﹒經理」（姓名、獎銜、職稱用「﹒」連接，不加「分享者：」標題；沒填的略過；三者都沒填回空字串。杜杜龍 2026-11-16 全站統一）。 */
/** 多位分享者（最多 5 位）每位一行用：姓名＋「獎銜·職稱」（杜杜龍 2026-12-04 選款式 A：一人一行）。 */
import { shortRank } from "./rank-short";
export { shortRank };

/** shown＝畫面顯示的名字（非會員上台者填了真實姓名就用它，杜杜龍 2026-12-10）；name＝教材上填的名字（連結「認識他」用）。 */
export function sharerList(l: { sharer: string; sharerShown?: string; sharerRankName: string; sharerTitle: string; extraSharers?: { name: string; shown?: string; rankName: string; title: string }[]; couples?: [number, number][] }): { name: string; shown: string; rank: string; title: string; detail: string; partner?: { name: string; shown: string } }[] {
  const one = (n: string, s: string | undefined, r: string, t: string) => {
    const rank = shortRank(r.trim());
    const title = t.trim(); // 職稱不套用英文簡稱（杜杜龍 2026-12-13：「寰宇系統創辦人」被改成「寰宇系統F.」；簡稱只給獎銜）
    return { name: n.trim(), shown: (s ?? "").trim() || n.trim(), rank, title, detail: [rank, title].filter(Boolean).join("·") };
  };
  const all: { name: string; shown: string; rank: string; title: string; detail: string; partner?: { name: string; shown: string } }[] = [one(l.sharer, l.sharerShown, l.sharerRankName, l.sharerTitle), ...(l.extraSharers ?? []).map((x) => one(x.name, x.shown, x.rankName, x.title))];
  // 夫妻合成同一行（杜杜龍 2026-12-13 選 B 款）：「先出現的 ♥ 另一位·獎銜·職稱」；獎銜相同只寫一次（不同就「甲／乙」），職稱兩人的合在一起輪播。
  const drop = new Set<number>();
  for (const [i, j] of l.couples ?? []) {
    const a = all[i];
    const b = all[j];
    if (!a || !b || !a.name || !b.name || drop.has(i) || drop.has(j)) continue;
    const rank = a.rank === b.rank || !b.rank ? a.rank : !a.rank ? b.rank : `${a.rank}／${b.rank}`;
    const title = [...new Set([a.title, b.title].flatMap((t) => t.split(/[,，、]/)).map((t) => t.trim()).filter(Boolean))].join("、");
    all[i] = { ...a, rank, title, detail: [rank, title].filter(Boolean).join("·"), partner: { name: b.name, shown: b.shown } };
    drop.add(j);
  }
  return all.filter((x, i) => !drop.has(i) && (x.name || x.detail));
}

export function sharerLine(l: { sharer: string; sharerShown?: string; sharerRankName: string; sharerTitle: string; extraSharers?: { name: string; shown?: string; rankName: string; title: string }[] }): string {
  const one = (a: string, b: string, c: string) => [a, shortRank(b), c].map((x) => x.trim()).filter(Boolean).join("﹒"); // 只有獎銜用簡稱；職稱照原文（杜杜龍 2026-12-13）
  // 多位分享者（最多 5 位）：每位「姓名﹒獎銜﹒職稱」，位與位之間用「、」。
  return [one(l.sharerShown || l.sharer, l.sharerRankName, l.sharerTitle), ...(l.extraSharers ?? []).map((x) => one(x.shown || x.name, x.rankName, x.title))].filter(Boolean).join("、");
}


/**
 * 只有主辦單位的顯示（首頁區塊、課程資訊卡的「XX主辦」，不含指導單位）：
 * 一個主辦＝「美國洛杉磯中心主辦」；兩個以上＝去掉各中心後面的「中心」、用「/」連接（杜杜龍 2026-11-16）：「台中/彰化/員林主辦」。
 */
export function hostLine(c: { hostUnit: string }): string {
  const hosts = c.hostUnit.split(/[、,，;；\n]+/).map((x) => x.trim()).filter(Boolean).map((x) => (x === "寰宇總部" ? x : centerTitle(x)));
  if (!hosts.length) return "";
  return hosts.length === 1 ? `${hosts[0]}主辦` : `${hosts.map((h) => h.replace(/中心$/, "")).join("/")}主辦`;
}

/** 課程卡與首頁的地點顯示文字：線上課程不顯示（「線上課程」只在報名明細的繳費確認才出現）；勾「無」或沒填也不顯示。 */
export function placeText(c: { isOnline?: boolean; locationNone?: boolean; location?: string | null }): string | null {
  if (c.isOnline) return null;
  if (c.locationNone || !c.location) return null;
  return c.location;
}
