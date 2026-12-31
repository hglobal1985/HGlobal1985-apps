/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

/** 兩個帳號都看過同一支影片：看到哪裡用比較新的那次，看過哪幾格用看得比較多的那次。 */
const watched = {
  cells: "CASE WHEN f.pct > t.pct THEN f.cells ELSE t.cells END", pct: "MAX(t.pct, f.pct)", seconds: "MAX(t.seconds, f.seconds)", pos_sec: "CASE WHEN f.last_at > t.last_at THEN f.pos_sec ELSE t.pos_sec END",
  done_at: "COALESCE(t.done_at, f.done_at)", first_at: "MIN(t.first_at, f.first_at)", last_at: "MAX(t.last_at, f.last_at)", shared: "MIN(t.shared, f.shared)",
};
const add = { seconds: "t.seconds + f.seconds", lessons: "t.lessons + f.lessons" };
const less = { seconds: "MAX(0, t.seconds - f.seconds)", lessons: "MAX(0, t.lessons - f.lessons)" };
/** 總計排在每天的後面：這時候每天的紀錄已經換好編號，數一次就對。 */
const days = "(SELECT COUNT(*) FROM watch_days d WHERE d.member_id = t.member_id)";
/** 拆回來時，連續天數回到合併以前的；合併以後又學過的就不動。 */
const streaks = Object.fromEntries(["streak", "best_streak", "last_day"].map((k) => [k, `CASE WHEN t.last_day = MAX(o.last_day, f.last_day) THEN o.${k} ELSE t.${k} END`]));
export const tables: Tables = {
  cc_styles: { what: "每個人的字幕樣式", members: { member_id: move("delete") }, backup: true },
  watch: { what: "每支影片看到哪裡、看過哪幾格", db: "watch", members: { member_id: move("delete") }, both: watched, backup: true },
  watch_days: { what: "每天學習幾秒", db: "watch", members: { member_id: move("delete") }, units: { unit_id: "" }, both: add, apart: less, backup: true },
  learn_totals: {
    what: "每個人的學習總計", db: "watch", members: { member_id: move("delete") }, backup: true, apart: { ...less, days, ...streaks },
    both: { ...add, days, streak: "CASE WHEN f.last_day > t.last_day THEN f.streak ELSE t.streak END", best_streak: "MAX(t.best_streak, f.best_streak)", last_day: "MAX(t.last_day, f.last_day)" },
  },
  course_state: {
    what: "每門課打開過、開始學", db: "watch", members: { member_id: move("delete") }, backup: true,
    both: { opened_at: "NULLIF(MAX(COALESCE(t.opened_at, ''), COALESCE(f.opened_at, '')), '')", started_at: "COALESCE(t.started_at, f.started_at)", hidden: "MIN(t.hidden, f.hidden)" },
  },
};
