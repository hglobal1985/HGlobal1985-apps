/**
 * 為什麼看不到：把 gate() 的每一關攤開來，一關一列寫出過不過、差在哪（後台「為什麼看不到」用）。
 * 能不能看只由 gate() 決定，這裡只負責說明；兩邊不一致時 tests/gate-why.test.ts 會失敗。
 */
import { type Audience, audienceAllows, bandsOf, extraInside, keeps, type GateCourse, type GateFacts, type GateLesson, type GateWhy, HEAD_LABEL, presidentPass } from "./gate.ts";
import { type MemberKind, type Viewer, isHq, KIND_LABEL, kindOf } from "./member.ts";

export type WhyKey = "free" | "status" | "audience" | "scope" | "rank" | "enroll";
export type WhyRow = { key: WhyKey; ok: boolean; title: string; say: string };
/** 編號 → 名字：系列卡、品牌卡（series:…、brand:…）和內容種類。 */
export type WhyNames = { band: (key: string) => string; topic: (id: string) => string };
/** gate() 的原因落在哪一列。 */
export const WHY_KEY: Partial<Record<GateWhy, WhyKey>> = { draft: "status", audience: "audience", partner: "scope", center: "scope", link: "scope", rank: "rank", enroll: "enroll", pending: "enroll" };

/** 這種身分為什麼看不到這一堂（「三種身分看得到什麼」）；看得到＝空字串。 */
export function whyAudience(kind: MemberKind, c: GateCourse, l: GateLesson | null, a: Audience, n: WhyNames): string {
  if (audienceAllows(kind, c, l, a)) return "";
  const r = a[kind];
  if (r.deny.includes(`course:${c.id}`)) return "這一堂放在「排除」裡";
  if (l?.blockId && r.deny.includes(`block:${l.blockId}`)) return "這一章放在「排除」裡";
  if (l && r.deny.includes(`lesson:${l.id}`)) return "這一支放在「排除」裡";
  if (!r.heads[c.head]) return `最上面那一列「${HEAD_LABEL[c.head]}」沒有開`;
  const off = [...c.topics, ...(l?.topics ?? [])].find((t) => r.topics[t] === false);
  if (off) return `內容種類「${n.topic(off)}」沒有開`;
  const cards = bandsOf(c, l);
  const names = cards.map((b) => n.band(b)).filter(Boolean);
  const how = cards.every((b) => r.bands[b] === undefined) ? "是新的，還沒有設定要不要開" : "沒有開";
  return names.length ? `「${names.join("、")}」這張卡${how}` : "所屬的卡片沒有開";
}

type Who = Pick<Viewer, "kind" | "rankLevel" | "rankName" | "center" | "roles" | "founder" | "joined">;
export function explainGate(v: Who | null, c: GateCourse, l: GateLesson | null, f: GateFacts, a: Audience, n: WhyNames, inside: ReadonlySet<string> | null = null): WhyRow[] {
  if (f.mine) return [{ key: "free", ok: true, title: "他自己上台的", say: "這一堂有他的分享，直接看得到，不用報名。" }];
  if (v?.founder) return [{ key: "free", ok: true, title: "寰宇系統創辦人", say: "每一堂都直接看得到，不用報名。" }];
  const rows: WhyRow[] = [];
  const add = (key: WhyKey, ok: boolean, title: string, say: string) => void rows.push({ key, ok, title, say });
  const manages = !!f.staff || (!!v && isHq(v));
  const known = !!f.enrolled || !!f.pending || !!f.started;
  if (manages) add("free", true, "他可以管理這一堂", "身分、範圍、獎銜都不會擋他。");
  else {
    if (c.status === "draft") add("status", false, "上架", "這一堂還沒有上架。");
    else if (c.status === "archived") add("status", known, "上架", known ? "已經下架，但是他報過名或看過，照樣看得到。" : "已經下架了，只有以前報過名、看過的人還看得到。");
    else add("status", true, "上架", "已經上架。");
    if (c.paid && f.enrolled) add("free", true, "報名通過了", "有原價的課報名通過以後，身分、範圍、獎銜再怎麼改，他都照樣看得到。");
    else {
      audienceRow(v, c, l, a, n, inside, add);
      if (c.paid && known) add("scope", true, "這一堂給誰看", "他報過名或看過，不受這一項限制。");
      else scopeRow(v, c, f, add);
      rankRow(v, c, add);
    }
  }
  if (!c.needsEnroll) add("enroll", true, "報名", "這一堂不用報名。");
  else if (manages) add("enroll", true, "報名", "他可以管理這一堂，不用報名。");
  else if (keeps(v, c) && !f.enrolled) add("enroll", true, "報名", "這一堂改成收費以前他就加入了，照樣直接看。");
  else if (f.enrolled) add("enroll", true, "報名", "已經報名通過。");
  else add("enroll", false, "報名", f.pending ? "他報名了，還在等審核，通過以後就打得開。" : "要先報名，他還沒有報名。");
  return rows;
}
type Add = (key: WhyKey, ok: boolean, title: string, say: string) => void;
function audienceRow(v: Who | null, c: GateCourse, l: GateLesson | null, a: Audience, n: WhyNames, inside: ReadonlySet<string> | null, add: Add): void {
  const kind = kindOf(v);
  const who = v ? KIND_LABEL[kind] : `還沒登入的人（和「${KIND_LABEL[kind]}」一樣）`;
  const why = whyAudience(kind, c, l, a, n);
  if (!why) return add("audience", true, "他的身分", `${who}看得到這一堂。`);
  if (l === null && extraInside(kind, c, a, inside)) return add("audience", true, "他的身分", `這一堂沒有開給${who}，不過裡面有幾筆放在「額外可看」，所以課程會出現。`);
  add("audience", false, "他的身分", `他是${who}，${why}。`);
}
function scopeRow(v: Who | null, c: GateCourse, f: GateFacts, add: Add): void {
  const say = (ok: boolean, text: string) => add("scope", ok, "這一堂給誰看", text);
  switch (c.scope) {
    case "all":
      return say(true, "所有人都可以看，沒有登入也可以。");
    case "members":
      return say(!!v, v ? "所有會員都可以看。" : "只給會員看，他還沒有登入。");
    case "hglobal":
      return say(v?.kind === "partner", !v ? "只給寰宇夥伴看，他還沒有登入。" : v.kind === "partner" ? "只給寰宇夥伴看，他是。" : `只給寰宇夥伴看，他現在算「${KIND_LABEL[v.kind]}」。`);
    case "center":
      return say(!!v?.center, !v ? "只給有中心的會員看，他還沒有登入。" : v.center ? `只給有中心的會員看，他的中心是${v.center.name}。` : "只給有中心的會員看，他還沒有中心。");
    default: {
      const got = !!f.byLink || !!f.enrolled;
      const needIn = c.scope === "link_login" && !v;
      return say(got && !needIn, got && !needIn ? "私密連結：他拿到連結了，打得開。" : `私密連結：不會出現在清單和搜尋裡，拿到連結的人才打得開${needIn ? "，而且要先登入" : ""}。`);
    }
  }
}
function rankRow(v: Who | null, c: GateCourse, add: Add): void {
  if (!(c.minLevel > 0)) return add("rank", true, "獎銜", "沒有限制獎銜。");
  const need = `要${c.minRankName ?? "更高的獎銜"}以上${c.presidentOk ? "（會長也可以）" : ""}`;
  if ((v?.rankLevel ?? 0) >= c.minLevel) return add("rank", true, "獎銜", `${need}，他是${v?.rankName ?? ""}。`);
  if (presidentPass(v, c)) return add("rank", true, "獎銜", `${need}，他是會長。`);
  add("rank", false, "獎銜", `${need}，${!v ? "他還沒有登入" : v.rankName ? `他現在是${v.rankName}` : "他還沒有獎銜"}。`);
}
