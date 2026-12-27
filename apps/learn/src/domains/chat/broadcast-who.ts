/**
 * 群發的名單。先看是誰發的，決定最多能發給誰：總部＝全體會員、中心＝那個中心的會員、自己＝好友和同中心、上線、下線。
 * 再照條件挑：同一類選好幾個＝符合其中一個；不同類都有選＝每一類都要符合；全部不選＝上面那些人全部。人數、選項、發送都走這裡。
 */
import type { Base } from "../../kernel/base.ts";
import { ranksOf, unitsList } from "../../kernel/org.ts";
import { BC_ANY, BC_FILTERS, BC_FILTER_LABEL, BC_MAX, type BcFilter, type BcFilterKey, type BcOptions, type Card, HQ_ID, KIND_LABEL, ROLE_LABEL, noFilter, unitOfRole } from "../../shared.ts";
import { centerPeer } from "./center.ts";
import { relationsOf } from "./people.ts";

const MEM = "chat:bc:members";
/** 全部登記好的會員；改條件時會一直重算人數，所以記一分鐘。 */
export async function everyMember(b: Base): Promise<Card[]> {
  const had = b.mem.note<Card[]>(MEM);
  if (had) return had;
  const out = await all(b);
  b.mem.keep(MEM, out, 60_000);
  return out;
}
const ok = (c: Card): boolean => c.registered && c.state === "ok";
async function all(b: Base, units?: string[]): Promise<Card[]> {
  const out: Card[] = [];
  for (let after: string | undefined; ; ) {
    const p = await b.roster.filter({ limit: 500, ...(units ? { units } : {}), ...(after ? { after } : {}) });
    out.push(...p.cards.filter(ok));
    if (!p.next) return out;
    after = p.next;
  }
}
/** 自己的名單：好友、同中心、上線、下線（杜杜龍 2026-12-27）。自己加的分類不算，不然把誰加進分類就能發給誰。沒有自己，也不寄給寰宇系統創辦人。 */
async function mine(b: Base, me: Card): Promise<Card[]> {
  const r = await relationsOf(b, me);
  const ids = [...new Set([...r.friend.keys(), ...r.center, ...r.up, ...r.down])];
  const cards = ids.length ? await b.roster.cards(ids) : new Map<string, Card>();
  return ids.flatMap((id) => cards.get(id) ?? []).filter((c) => ok(c) && c.id !== me.id && !c.founder);
}
/** 用這個身分最多能發給誰。改條件時會一直問，記一分鐘；真的要發的時候重新算。 */
async function pool(b: Base, sender: string, me: Card, fresh = false): Promise<Card[]> {
  if (sender === HQ_ID) return everyMember(b);
  const key = `chat:bc:pool:${sender}`;
  const had = fresh ? undefined : b.mem.note<Card[]>(key);
  if (had) return had;
  const unit = unitOfRole(sender);
  const out = unit ? await all(b, [unit]) : await mine(b, me);
  b.mem.keep(key, out, 60_000);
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

/** 會收到的人。sender＝自己的編號、@secretary 或中心的角色。用總部、中心身分發的，按下去的那位和大家一樣收得到。 */
export const audience = async (b: Base, f: BcFilter, sender: string, me: Card, fresh = false): Promise<string[]> => (await pool(b, sender, me, fresh)).filter((c) => fits(c, f)).map((c) => c.id);

/** 每一類有哪些可以選、在這個身分能發的人裡面各有幾位；沒有人的不列。 */
export async function options(b: Base, sender: string, me: Card): Promise<BcOptions> {
  const [cards, units, ranks] = await Promise.all([pool(b, sender, me), unitsList(b), ranksOf(b)]);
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
export async function whoLine(b: Base, f: BcFilter, sender: string): Promise<string> {
  const unit = unitOfRole(sender);
  if (isEmpty(f)) return sender === HQ_ID ? "全體會員" : unit ? `${(await centerPeer(b, sender, unit)).name}的全部會員` : "自己名單裡的每一位";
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
