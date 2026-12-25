/**
 * 給自己的其他 App 讀的窗口：學習紀錄、成功榜。格式固定，之後加新的榜不用改讀的那一邊。
 * 只能查、只走內部連線（apps/learn 的 Internal）：
 *   POST /api/v3/learning/people { viewer: 誰在看, ids: 要看哪些人（最多 200 位）}
 *   GET  /api/v3/learning/boards/member?span=week|month|all&top=100&viewer=誰在看   （member 個人、center 中心）
 * viewer 由叫的那個 App 確認過登入才可以填；看不看得到由行動大學判斷，看不到的不會回。
 */
export type LearnRecord = {
  id: string;
  /** 一共學習幾秒、看完幾支、整門看完的幾門課、有學習的天數。 */
  seconds: number; lessons: number; courses: number; days: number;
  /** 目前連續幾天（昨天和今天都沒看就是 0）、最長連續幾天、最後一次是哪天。 */
  streak: number; best: number; lastDay: string;
  /** 收集到幾個徽章。 */
  badges: number;
};
export type LearnPeople = { people: LearnRecord[] };
/** score 的單位寫在 unit；id＝會員編號或中心編號，名字和頭像向名冊查。 */
export type SuccessBoard = { board: string; name: string; unit: "seconds"; span: string; from: string; to: string; rows: { place: number; id: string; score: number }[] };
