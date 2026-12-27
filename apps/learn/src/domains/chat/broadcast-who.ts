/** 群發的名單：同一類條件選好幾個＝符合其中一個；不同類都有選＝每一類都要符合；全部不選＝全體會員。 */
import type { Base } from "../../kernel/base.ts";
import { ranksOf, unitsList } from "../../kernel/org.ts";
import { BC_ANY, BC_FILTERS, BC_FILTER_LABEL, BC_MAX, type BcFilter, type BcFilterKey, type BcOptions, type BcSender, type Card, KIND_LABEL, ROLE_LABEL, noFilter } from "../../shared.ts";

const MEM = "chat:bc:members";
/** 全部登記好的會員；改條件時會一直重算人數，所以記一分鐘。 */
export async function everyMember(b: Base): Promise<Card[]> {
  const had = b.mem.note<Card[]>(MEM);
  if (had) return had;
  const out: Card[] = [];
  for (let after: string | undefined; ; ) {
    const p = await b.roster.filter({ limit: 500, ...(after ? { after } : {}) });
    out.push(...p.cards.filter((c) => c.registered && c.state === "ok"));
    if (!p.next) break;
    after = p.next;
  }
  b.mem.keep(MEM, out, 60_000);
  return out;
}

/** 這個人在每一類各是什麼。 */
const VALUES: Record<BcFilterKey, (c: Card) => (string | null | undefined)[]> = {
  units: (c) => [c.center?.id], ranks: (c) => [c.rank], systems: (c) => [c.system], years: (c) => [c.since?.slice(0, 4)], roles: (c) => c.roles.map((r) => r.role), kinds: (c) => [c.kind],
};
/** 畫面送來的條件整理乾淨：只留認得的幾類、每類最多 50 個。 */
export function cleanFilter(v: unknown): BcFilter {
  const out = noFilter();
  for (const k of BC_FILTERS) {
    const list = (v as Partial<BcFilter> | null)?.[k];
    if (Array.isArray(list)) out[k] = [...new Set(list.filter((x): x is string => typeof x === "string" && !!x && x.length <= 64))].slice(0, BC_MAX.picks);
  }
  return out;
}
export const isEmpty = (f: BcFilter): boolean => BC_FILTERS.every((k) => !f[k].length);
const fits = (c: Card, f: BcFilter): boolean => BC_FILTERS.every((k) => !f[k].length || VALUES[k](c).some((x) => !!x && (f[k].includes(BC_ANY) || f[k].includes(x))));

/** 會收到的人。用總部身分發的，按下去的那位和大家一樣收得到；用自己的身分發時，沒有自己（自己和自己沒有聊天室），也不寄給寰宇創辦人。 */
export async function audience(b: Base, f: BcFilter, by: string, sender: BcSender): Promise<string[]> {
  return (await everyMember(b)).filter((c) => !(sender === "me" && (c.id === by || c.founder)) && fits(c, f)).map((c) => c.id);
}

/** 每一類有哪些可以選、各有幾位；沒有人的不列。 */
export async function options(b: Base): Promise<BcOptions> {
  const [cards, units, ranks] = await Promise.all([everyMember(b), unitsList(b), ranksOf(b)]);
  const count = (k: BcFilterKey) => {
    const n = new Map<string, number>();
    for (const c of cards) for (const x of new Set(VALUES[k](c))) if (x) n.set(x, (n.get(x) ?? 0) + 1);
    return n;
  };
  const pick = (k: BcFilterKey, order: { id: string; label: string }[]) => {
    const n = count(k);
    const known = order.filter((x) => n.has(x.id));
    const rest = [...n.keys()].filter((x) => !known.some((y) => y.id === x)).sort();
    return [...known, ...rest.map((x) => ({ id: x, label: x }))].map((x) => ({ ...x, n: n.get(x.id)! }));
  };
  const words = (o: Record<string, string>) => Object.entries(o).map(([id, label]) => ({ id, label }));
  return {
    all: cards.length,
    units: pick("units", units.map((u) => ({ id: u.id, label: u.name }))), ranks: pick("ranks", [...ranks].sort((x, y) => y.level - x.level).map((r) => ({ id: r.code, label: r.name }))),
    systems: pick("systems", []), years: pick("years", []).reverse(), roles: pick("roles", words(ROLE_LABEL)), kinds: pick("kinds", words(KIND_LABEL)),
  };
}

/** 給誰：一行字，例如「新竹中心、台中中心；鑽石」。認不得的（以前存的是名稱）照原字。 */
export async function whoLine(b: Base, f: BcFilter): Promise<string> {
  if (isEmpty(f)) return "全體會員";
  const [units, ranks] = await Promise.all([unitsList(b).catch(() => []), ranksOf(b).catch(() => [])]);
  const label = (k: BcFilterKey, x: string): string => {
    if (x === BC_ANY) return `有${BC_FILTER_LABEL[k]}的`;
    if (k === "units") return units.find((u) => u.id === x)?.name ?? x;
    if (k === "ranks") return ranks.find((r) => r.code === x)?.name ?? x;
    if (k === "roles") return (ROLE_LABEL as Record<string, string>)[x] ?? x;
    if (k === "kinds") return (KIND_LABEL as Record<string, string>)[x] ?? x;
    return k === "years" ? `${x} 年加入` : x;
  };
  return BC_FILTERS.filter((k) => f[k].length).map((k) => f[k].map((x) => label(k, x)).join("、")).join("；");
}
