/** 刪除帳號那一頁的字：兩種選擇、留下什麼、刪完以後怎麼說。測試看 tests/leave-say.test.ts。 */
import { KEEP_DAYS, KEEP_GONE_NAME, NO_END } from "@shared/member.ts";
import { dayText, twDay } from "@shared/time.ts";

export type LeaveKind = "keep" | "now";
export type LeaveOption = { key: LeaveKind; title: string; body: string; /** 打 ok 那一格說什麼。 */ sure: string; button: string };
/** days＝幾天內回來可以恢復（後台設定）；KEEP_DAYS.forever＝不限天數；0＝只剩「立刻永久刪除」。 */
export function optionsOf(days: number): LeaveOption[] {
  const now: LeaveOption = { key: "now", title: "立刻永久刪除，回來也不能恢復", body: "資料馬上清掉，救不回來。以後再來就是新的會員，要重新填資料、重新審核。", sure: "資料會馬上清掉，救不回來。每一款寰宇 App 裡你的資料都會一起刪掉。", button: "永久刪除我的帳號" };
  if (days === KEEP_DAYS.forever)
    return [{ key: "keep", title: "刪除，以後回來可以恢復（不限天數）", body: "馬上登出，別人看不到你。資料先鎖起來，沒有期限；什麼時候用同一個 LINE、Google 或 Apple 登入，就會全部恢復。", sure: "會馬上刪除並登出每一台裝置。資料會一直鎖著，直到你回來，或請我們清掉。", button: "刪除我的帳號" }, now];
  if (days <= 0) return [now];
  return [{ key: "keep", title: `刪除，${days} 天內回來可以恢復`, body: `馬上登出，別人看不到你。${days} 天內用同一個 LINE、Google 或 Apple 登入，資料會全部恢復；過了 ${days} 天就永久清除。`, sure: `會馬上刪除並登出每一台裝置。${days} 天內用同一個方式登入可以全部恢復，過了就永久清除。`, button: "刪除我的帳號" }, now];
}
export const stayText = `刪除以後會留下：和你聊過的人還看得到那份對話${KEEP_GONE_NAME ? "和你的名字" : ""}（只能看，不能再傳），和一個看不出你是誰的登入記號——你以後用同一個方式回來，才接得回原本的對話。`;
export const doneText = (until: string | null): string =>
  until && until >= NO_END
    ? "每一台裝置都登出了，別人也看不到你了。資料鎖起來了，沒有期限；以後用同一個 LINE、Google 或 Apple 登入，就會全部恢復。想把資料清掉，請來信 service@hglobal1985.com，或登入回來再選「立刻永久刪除」。"
    : until ? `每一台裝置都登出了，別人也看不到你了。${dayText(twDay(Date.parse(until)))}會永久清除；在那之前用同一個 LINE、Google 或 Apple 登入，就會全部恢復。想提早清除，請來信 service@hglobal1985.com。` : "你的資料已經永久清除，不能恢復。備份裡的舊資料最晚三十五天內也會清掉。";
