/**
 * 登入成不成功：從會員中心回來時，有換成登入算成功、被帶回大門（過期、會員中心忙、出錯）算沒成功。
 * 只加次數、不存是誰，和速度記在同一張表。自己按取消、帳號停用不算。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import type { Watch } from "../../kernel/sources.ts";
import { type Check, daysAgo, type Light, twDay } from "../../shared.ts";
import { speedBoxes } from "./speed.ts";

const [GOOD, BAD] = ["login", "login.bad"];
export const noteLogin = (c: Ctx, ok: boolean): void =>
  c.after(write(c.events, [st(c.events, "INSERT INTO speed_days (day, kind, b, n) VALUES (?, ?, 0, 1) ON CONFLICT(kind, day, b) DO UPDATE SET n = n + 1", twDay(c.ms), ok ? GOOD : BAD)]), "記錄登入成不成功");

type Count = { good: number; bad: number };
/** 今天和昨天一起算：半夜剛換日時才不會只看到一兩次。 */
async function counts(b: Base): Promise<Count> {
  const list = await speedBoxes(b, [GOOD, BAD], daysAgo(1, b.ms));
  const sum = (k: string) => list.filter((x) => x.kind === k).reduce((a, x) => a + x.n, 0);
  return { good: sum(GOOD), bad: sum(BAD) };
}
/** 一兩次沒成功很平常（放太久、按了上一頁）；五次以上而且佔兩成才算不對，過半就是壞了。 */
export const loginState = ({ good, bad }: Count): Light => (!good && !bad ? "unknown" : bad >= 5 && bad >= good ? "bad" : bad >= 5 && bad * 4 >= good ? "warn" : "ok");
export async function loginCheck(b: Base): Promise<Check> {
  const n = await counts(b);
  return { key: "login", label: "登入", state: loginState(n), text: n.good || n.bad ? `昨天和今天成功 ${n.good} 次${n.bad ? `、沒成功 ${n.bad} 次` : ""}` : "昨天和今天還沒有人登入" };
}
export const loginWatch: Watch = {
  kind: "login", group: "error", label: "很多人登入不了", desc: "昨天和今天有五次以上登入沒成功，而且比成功的還多", link: "/admin/health", title: () => "很多人登入不了",
  run: async (b) => {
    const n = await counts(b);
    return loginState(n) === "bad" ? [{ k: twDay(b.ms), label: `成功 ${n.good} 次，沒成功 ${n.bad} 次` }] : [];
  },
};
