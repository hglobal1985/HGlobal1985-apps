/** 會員中心那邊要人處理的事，排進「今天」和 AI助理：資料審核、接回帳號、像同一個人的、名字還沒認出是誰、搬家前沒人按過審核的。 */
import { type Claim, type Couple, type Dup, type DupSide, type NameAsk, type Review, SAME_NUMBER, type TodayCount } from "../../../../../packages/shared/src/id-api.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { seenKey, unseen } from "../../kernel/seen.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { type Todo, iso, isHq, isSuper } from "../../shared.ts";

const NONE = { n: 0, items: [] };
/** 檢視別人的身分時不能替他按；登入串也是自己的，問到的會是自己的事。 */
const ask = <T>(c: Ctx, path: string): Promise<T> => c.id.call<T>(path, {}, c.token);
const many = (list: (string | 0 | null | undefined | false)[]): string[] => list.filter((x): x is string => !!x);
/** 早上的提醒：全部還沒處理的、該由誰處理，會員中心一次給兩種。 */
const waiting = (kind: "review" | "claim"): TodoSource["waiting"] => async (b) => {
  const { list } = await b.id.call<{ list: { kind: string; id: string; at: string; to: string[] }[] }>("today/waiting");
  return list.filter((x) => x.kind === kind);
};

// ───────────── 資料審核 ─────────────
const WHAT = { center: "中心", rank: "獎銜", consumer: "身分" } as const;
/** 同一位會員送的中心、獎銜排成一張，一次按完。 */
export function reviewCards(list: readonly Review[]): Todo[] {
  const by = new Map<string, Review[]>();
  for (const r of list) by.set(r.member.id, [...(by.get(r.member.id) ?? []), r]);
  return [...by.values()].map((all) => {
    const { member: m, hints: h, since } = all[0]!;
    const ids = all.map((r) => r.id);
    return {
      id: `review:${m.id}`, kind: "review", who: m.id, at: since, link: "/admin/reviews", title: `${m.name} 送出${all.map((r) => WHAT[r.field]).join("、")}`,
      lines: many([
        ...all.map((r) => `${WHAT[r.field]}：${r.to}${r.from && r.from !== r.to ? `（原本 ${r.from}）` : ""}`),
        h.sameNumber.length && `編號重複：和${h.sameNumber.map((x) => x.name).join("、")}一樣`,
        h.book && `人名簿：有這個人${many([h.book.rank, h.book.center]).length ? `（${many([h.book.rank, h.book.center]).join("、")}）` : ""}`,
        h.invitedBy && `邀請人：${h.invitedBy.name}${h.invitedBy.sameCenter ? "（同一個中心）" : ""}`,
        h.platinum && `上手白金：${h.platinum}`, h.diamond && `上手鑽石：${h.diamond}`, h.spouse && `配偶：${h.spouse}`,
      ]),
      buttons: [
        { label: "通過", path: "/id/review/decide", body: { ids, ok: true }, tone: "main" as const, many: true as const },
        { label: "退回", path: "/id/review/decide", body: { ids, ok: false }, tone: "no" as const, many: true as const, ask: { field: "why", hint: "退回的原因（他會看到）" } },
      ],
    };
  });
}
const review: TodoSource = {
  kind: "review", label: "資料待審核", unit: "位", icon: "ph-identification-card-fill", tint: "blue", waiting: waiting("review"),
  mine: async (c) => {
    if (c.viewing || !c.me.roles.length) return NONE;
    // 有職務、但沒有要審核的中心（音控、票券…）：會員中心會說沒有權限，不是壞掉
    if (!isHq(c.me) && !c.me.roles.some((r) => (r.role === "reviewer" || r.role === "president") && r.unit)) return NONE;
    const items = reviewCards((await ask<{ list: Review[] }>(c, "review/list")).list);
    return { n: items.length, items };
  },
};

// ───────────── 只有超級管理員按的 ─────────────
const boss = (run: (c: Ctx) => Promise<{ n: number; items: Todo[] }>): TodoSource["mine"] => async (c) => (c.viewing || !isSuper(c.me) ? NONE : run(c));
const nobody: TodoSource["waiting"] = async () => [];

const claim: TodoSource = {
  kind: "claim", label: "想接回帳號", unit: "位", icon: "ph-key-fill", tint: "orange", waiting: waiting("claim"),
  mine: boss(async (c) => {
    const { list } = await ask<{ list: Claim[] }>(c, "claims/list");
    return {
      n: list.length,
      items: list.map((x) => ({
        id: `claim:${x.id}`, kind: "claim", at: x.at, link: "/admin/claims", title: `${x.name || "有人"} 忘了以前用哪一種登入`,
        lines: many([`這次用：${x.provider}`, x.email && `信箱：${x.email}`, x.note && `他說：${x.note}`, x.opened && `已經開了新帳號：${x.opened.name}（請用合併）`, !x.guess.length && "找不到名字一樣的會員"]),
        // 已經開了新帳號的要用合併，不能直接接
        buttons: x.opened ? [] : [
          ...x.guess.slice(0, 3).map((g, i) => ({ label: `接回 ${g.name}${x.guess.length > 1 ? `（${i + 1}）` : ""}`, path: "/id/claims/decide", body: { id: x.id, member: g.id }, ...(i ? {} : { tone: "main" as const }) })),
          { label: "不接", path: "/id/claims/decide", body: { id: x.id, member: null }, tone: "no" as const },
        ],
      })),
    };
  }),
};
const who = (s: DupSide): string => many([s.registered ? "會員" : "人名簿", s.center, s.rank, ...s.numbers]).join("・");
/** 編號一樣的多半是夫妻（杜杜龍 2026-12-27）：按「是夫妻」就綁在一起，先寫好兩個人對外的編號。真的是同一個人有兩個帳號，從「看詳細」合併。 */
const sameNumber = (x: Dup): string | undefined => x.a.numbers.find((n) => x.b.numbers.includes(n));
const mate = (x: Dup): Todo => ({
  id: `mate:${x.a.id}:${x.b.id}`, kind: "mate", at: x.at, title: `「${x.a.name}」和「${x.b.name}」`,
  lines: many([sameNumber(x) ? `${x.why}：${sameNumber(x)}` : "其中一位填了對方的會員編號，當時說不是夫妻", `${x.a.name}：${who({ ...x.a, numbers: [] })}`, `${x.b.name}：${who({ ...x.b, numbers: [] })}`, ...(x.codes ? ["綁定後對外的會員編號", `${x.a.name}　${x.codes.a}`, `${x.b.name}　${x.codes.b}`] : [])]),
  link: `/admin/merge?a=${encodeURIComponent(x.a.id)}&b=${encodeURIComponent(x.b.id)}`,
  buttons: [
    { label: "是夫妻", path: "/id/couples/bind", body: { a: x.a.id, b: x.b.id }, tone: "main" },
    { label: "不是夫妻", path: "/id/dups/different", body: { a: x.a.id, b: x.b.id }, tone: "no" },
  ],
});
/** 兩種卡看的是同一份名單：同一次打開只問一次。 */
const asked = new WeakMap<Ctx, Promise<Dup[]>>();
const dups = (c: Ctx, same: boolean): Promise<Dup[]> => {
  const all = asked.get(c) ?? ask<{ list: Dup[] }>(c, "dups/list").then((x) => x.list);
  asked.set(c, all);
  return all.then((list) => list.filter((x) => (x.why === SAME_NUMBER) === same));
};
const mates: TodoSource = {
  kind: "mate", label: "可能是夫妻", unit: "對", icon: "ph-heart-fill", tint: "purple", waiting: nobody,
  mine: boss(async (c) => {
    const list = await dups(c, true);
    return { n: list.length, items: list.map(mate) };
  }),
};
const dup: TodoSource = {
  kind: "dup", label: "可能是同一個人", unit: "組", icon: "ph-users-fill", tint: "purple", waiting: nobody,
  mine: boss(async (c) => {
    const list = await dups(c, false);
    return {
      n: list.length,
      items: list.map((x) => ({
        id: `dup:${x.a.id}:${x.b.id}`, kind: "dup", at: x.at, title: x.a.name === x.b.name ? `有兩個「${x.a.name}」` : `「${x.a.name}」和「${x.b.name}」`, lines: [x.why, who(x.a), who(x.b)],
        // 合併要先看清楚每一欄留哪一邊，所以是打開那一頁，不是在卡片上按
        link: `/admin/merge?a=${encodeURIComponent(x.a.id)}&b=${encodeURIComponent(x.b.id)}`,
        buttons: [{ label: "不是同一個人", path: "/id/dups/different", body: { a: x.a.id, b: x.b.id }, tone: "no" as const }],
      })),
    };
  }),
};
/** 名字和沒按過審核的，動不動就上百個：合成一張卡，到那一頁一次按完。 */
const name: TodoSource = {
  kind: "name", label: "名字是哪一位", unit: "個", icon: "ph-user-list-fill", tint: "teal", waiting: nobody,
  mine: boss(async (c) => {
    const { list, total } = await ask<{ list: NameAsk[]; total: number }>(c, "names/list");
    if (!total) return NONE;
    const ready = list.filter((x) => x.suggest).length;
    return {
      n: 1,
      items: [{
        id: "name:all", kind: "name", at: c.now, link: "/admin/names", title: `上手欄裡有 ${total} 個名字還不知道是哪一位`,
        lines: many([`例如 ${list.slice(0, 3).map((x) => `「${x.text}」`).join("、")}`, ready && `${ready} 個已經寫好建議，可以全部照建議`]),
      }],
    };
  }),
};
const legacy: TodoSource = {
  kind: "legacy", label: "還沒有人按過審核", unit: "位", icon: "ph-seal-question-fill", tint: "gray", waiting: nobody,
  mine: async (c) => {
    if (c.viewing || !isHq(c.me)) return NONE;
    const { legacy: n = 0 } = await ask<Partial<TodayCount>>(c, "today/count");
    if (!n) return NONE;
    return { n: 1, items: [{ id: "legacy:all", kind: "legacy", at: c.now, link: "/admin/reviews?tab=legacy", title: `${n} 位會員的中心從來沒有人按過審核`, lines: ["以前的會員中心沒有紀錄是誰通過的", "還沒按以前照舊看得到內容"] }] };
  },
};
/** 會員自己綁定的夫妻：共用獎銜馬上生效，所以兩個星期內列出來看一眼，不對就按解除。 */
const COUPLE_DAYS = 14;
const coupleKey = (x: Couple): string => seenKey("couple", x.id, x.at);
const couple: TodoSource = {
  kind: "couple", label: "新綁定的夫妻", unit: "對", icon: "ph-heart-fill", tint: "red", later: true, waiting: nobody,
  mine: boss(async (c) => {
    const { list } = await c.id.call<{ list: Couple[] }>("couples/list", { recent: true }, c.token);
    const fresh = list.filter((x) => x.by === "member" && x.people.length === 2 && x.at > iso(c.ms - COUPLE_DAYS * 86_400_000));
    const left = await unseen(c, fresh, coupleKey);
    return {
      n: left.length, link: "/admin/couples",
      items: left.slice(0, 50).map((x) => ({
        id: coupleKey(x), kind: "couple", at: x.at, link: "/admin/couples", title: x.people.map((p) => p.name).join(" 和 "),
        lines: [...x.people.map((p) => `${p.name}：${many([p.center, !p.registered && "還沒註冊"]).join("・") || "沒有中心"}`), x.rank ? `${x.mode === "shared" ? "共用獎銜" : "獎銜分開"}：${x.rank}` : ""].filter(Boolean),
        buttons: [
          { label: "確認沒問題", path: "/admin/todos/seen", body: { ids: [coupleKey(x)] }, tone: "main" as const, many: true as const },
          { label: "解除綁定", path: "/id/couples/end", body: { id: x.people[0]!.id }, tone: "no" as const },
        ],
      })),
    };
  }),
};
export const memberTodos: TodoSource[] = [review, claim, mates, dup, name, legacy, couple];
