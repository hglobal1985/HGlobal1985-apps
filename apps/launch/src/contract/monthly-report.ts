/** 每月學習報告信（杜杜龍 2026-12-23）：前後端共用的資料格式。內容怎麼算在 core/monthly-report.ts，規則見 docs/rules/notices.md「每月學習報告」。 */
import type { RecWho } from "./reel-rec.ts";

/** 個人這個月的數字。days＝來了幾天、lessons＝看了幾支教材、minutes＝約幾分鐘、done＝完成幾堂、reels＝看了幾支短影音、badges＝拿到幾枚徽章。 */
export type MonthlyMine = { days: number; lessons: number; minutes: number; done: number; reels: number; badges: number };
export type MonthlyCard = { id: string; title: string; from: string; img: string | null; /** 一按就播的網址（短影音頁，任何身分都看得到）。 */ link: string; why: string };
export type MonthlyReport = {
  /** 報告的月份 YYYY-MM。 */
  month: string;
  name: string;
  who: RecWho;
  mine: MonthlyMine;
  /** 上一次報告的數字（沒有＝第一次）。 */
  last: MonthlyMine | null;
  /** 比幾 % 的學員更認真（不到一半就不說）。 */
  beats: number;
  badgeNames: string[];
  /** 看到一半的那一支：接著看。 */
  resume: { title: string; from: string; percent: number; link: string } | null;
  site: { members: number; newMembers: number; lessons: number; newLessons: number | null; hours: number; views: number; newCourses: { title: string; link: string }[]; newCourseN: number };
  picks: MonthlyCard[];
  hot: MonthlyCard[];
  quote: string;
};

/** 後台「每月學習報告」的狀況。 */
export type MonthlyStatus = {
  /** 最近一次的月份；還沒寄過＝null。 */
  month: string | null;
  sent: number;
  wait: number;
  /** 沒有信箱、關掉的。 */
  skip: number;
  fail: number;
  /** 從信裡點回 App 的人數。 */
  back: number;
  /** 下一次什麼時候寄（ISO）；關閉＝null。 */
  nextAt: string | null;
  /** 自己關掉月報的人數。 */
  off: number;
};
export type MonthlyPreview = { subject: string; html: string };
