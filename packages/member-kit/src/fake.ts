/**
 * 測試和本機用的假名冊：名字都是示範用的假名。
 * 換身分：fakeRoster() 的人可以用代號（super、secretary、president、partner、consumer、outsider…）找到。
 */
import type { Card, IdClient, RankStep, Roster, RosterEvent, RosterFilter, Unit, ViewerAnswer } from "./types.ts";
import { IdError, RosterDown } from "./types.ts";

export const FAKE_UNITS: Unit[] = [
  { id: "hq", kind: "hq", name: "寰宇總部", parent: null, pos: 0, active: true },
  { id: "sys1", kind: "system", name: "寰宇", parent: "hq", pos: 1, active: true },
  { id: "u1", kind: "center", name: "示範一中心", parent: "sys1", pos: 2, active: true },
  { id: "u2", kind: "center", name: "示範二中心", parent: "sys1", pos: 3, active: true },
  { id: "u3", kind: "center", name: "示範三中心", parent: "sys1", pos: 4, active: true },
];
/** 代碼和真的名冊一樣（程式裡用代碼認「白金以上」、每個獎銜的容量）。 */
export const FAKE_RANKS: RankStep[] = [
  ["none", "無"], ["Percent_3", "3%"], ["Percent_9", "9%"], ["Percent_12", "12%"], ["Percent_15", "15%"], ["Percent_18", "18%"], ["Percent_21", "21%"], ["Silver_Producer", "銀章"], ["Gold_Producer", "金章"], ["Platinum", "白金"],
  ["Founders_Platinum", "創辦人白金"], ["Ruby", "紅寶石"], ["Sapphire", "藍寶石"], ["Emerald", "翡翠"], ["Diamond", "鑽石"], ["Executive_Diamond", "執行專才鑽石"], ["Double_Diamond", "雙鑽石"], ["Triple_Diamond", "三鑽石"], ["Crown", "皇冠"], ["Crown_Ambassador", "皇冠大使"],
].map(([code, name], i) => ({ code: code!, name: name!, short: name!, level: i * 10, badge: null }));
const rank = (name: string) => FAKE_RANKS.find((r) => r.name === name)!;

type Seed = Partial<Omit<Card, "rank" | "center">> & { id: string; name: string; r?: string; u?: string };
const make = (s: Seed, i: number): Card => {
  const r = s.r ? rank(s.r) : null;
  const u = FAKE_UNITS.find((x) => x.id === s.u);
  const { r: _r, u: _u, ...rest } = s;
  return { code: `TW${1000001 + i}`, avatar: null, kind: "partner", rank: r?.code ?? null, rankName: r?.name ?? null, rankLevel: r?.level ?? 0, badge: null, center: u ? { id: u.id, name: u.name } : null, system: "寰宇", titles: [], roles: [], founder: false, spouse: null, since: "2015-03-01", joined: "2024-05-01", registered: true, state: "ok", ver: 1, ...rest };
};
export const FAKE_CARDS: Card[] = (
  [
    { id: "super", name: "杜示範", r: "鑽石", u: "u1", roles: [{ role: "super_admin", unit: null }], titles: ["總召"] },
    { id: "secretary", name: "祕書範例", r: "白金", u: "u1", roles: [{ role: "secretary", unit: null }] },
    { id: "president", name: "會長範例", r: "翡翠", u: "u1", roles: [{ role: "president", unit: "u1" }] },
    { id: "reviewer", name: "審核範例", r: "白金", u: "u2", roles: [{ role: "reviewer", unit: "u2" }] },
    { id: "sound", name: "音控範例", r: "金章", u: "u1", roles: [{ role: "sound", unit: "u1" }] },
    { id: "founder", name: "創辦範例", r: "皇冠大使", u: "u1", founder: true },
    { id: "partner", name: "林示範", r: "白金", u: "u1", spouse: "partner2" },
    { id: "partner2", name: "陳示範", r: "白金", u: "u1", spouse: "partner" },
    { id: "newbie", name: "新人範例", r: "3%", u: "u2" },
    { id: "consumer", name: "消費者範例", kind: "consumer", system: null },
    { id: "outsider", name: "朋友範例", kind: "outsider", system: null },
    { id: "p-guest1", name: "外部講師範例", kind: "outsider", system: null, registered: false, code: null, titles: ["營養師"] },
  ] satisfies Seed[]
).map(make);

export type FakeOptions = { cards?: Card[]; units?: Unit[]; ranks?: RankStep[]; /** 上手 → 自己帶的人。 */ uplines?: Record<string, string>; /** true＝假裝會員中心問不到。 */ down?: () => boolean; events?: RosterEvent[] };
export function fakeRoster(o: FakeOptions = {}): Roster & { cardsList: Card[] } {
  const list = o.cards ?? FAKE_CARDS.map((c) => ({ ...c }));
  const up = o.uplines ?? { newbie: "partner", partner: "president", partner2: "partner" };
  const at = () => new Date().toISOString();
  const gate = async () => {
    if (o.down?.()) throw new RosterDown("假裝名冊問不到");
  };
  const find = (id: string) => list.find((c) => c.id === id) ?? null;
  const team = (id: string): string[] => Object.entries(up).filter(([, u]) => u === id).flatMap(([m]) => [m, ...team(m)]);
  /** 帶我的那一位、他帶的人，和我自己帶的人。 */
  const groupOf = (id: string): string[] => [...new Set([up[id], ...Object.entries(up).flatMap(([m, u]) => (u === up[id] || u === id ? [m] : []))])].filter((x): x is string => !!x && x !== id).sort();
  return {
    cardsList: list,
    async viewer(id): Promise<ViewerAnswer | null> {
      await gate();
      const card = find(id);
      return card && card.registered ? { card, needsSetup: false, waiting: [], badgeSet: null, signedOutBefore: null, signedOut: [], at: at() } : null;
    },
    async cards(ids) {
      await gate();
      return new Map([...new Set(ids)].map((id) => [id ?? "", find(id ?? "")] as const).filter((x): x is readonly [string, Card] => !!x[1]));
    },
    async card(id) {
      await gate();
      return find(id);
    },
    async filter(f: RosterFilter) {
      await gate();
      const hit = list.filter((c) => c.state !== "gone" && (f.unregistered || c.registered) && (!f.kinds || f.kinds.includes(c.kind)) && c.rankLevel >= (f.minLevel ?? 0) && c.rankLevel <= (f.maxLevel ?? 1e9) && (!f.units || (c.center && f.units.includes(c.center.id))) && (!f.roles || c.roles.some((r) => f.roles!.includes(r.role))) && (!f.text || c.name.includes(f.text) || c.code === f.text));
      const from = f.after ? hit.findIndex((c) => c.id === f.after) + 1 : 0;
      const page = hit.slice(from, from + (f.limit ?? 100));
      return { cards: page, next: from + page.length < hit.length ? (page.at(-1)?.id ?? null) : null, total: hit.length, at: at() };
    },
    async people(f) {
      await gate();
      return list.filter((c) => c.state !== "gone" && (!f.ids || f.ids.includes(c.id)) && (!f.text || c.name.includes(f.text) || c.code === f.text)).slice(0, f.limit ?? 100);
    },
    async units() {
      await gate();
      return o.units ?? FAKE_UNITS;
    },
    async unit(id) {
      return (await this.units()).find((u) => u.id === id) ?? null;
    },
    async ranks() {
      await gate();
      return o.ranks ?? FAKE_RANKS;
    },
    async team(id) {
      await gate();
      const ups: string[] = [];
      for (let x = up[id]; x && !ups.includes(x); x = up[x]) ups.push(x);
      return { up: ups, down: Object.entries(up).filter(([, u]) => u === id).map(([m]) => m), all: team(id), meeting: up[id] ?? null, group: groupOf(id), at: at() };
    },
    async lines(ids) {
      await gate();
      const name = (id: string) => find(up[id] ?? "")?.name ?? null;
      return new Map(ids.filter(find).map((id) => [id, { platinum: name(id), diamond: name(up[id] ?? "") }]));
    },
    async byCode(code) {
      await gate();
      const c = list.find((x) => x.code === code.trim().toUpperCase() && x.registered);
      return { members: c ? [c.id] : [], code: null };
    },
    async roles(f = {}) {
      await gate();
      return list.flatMap((c) => c.roles.map((r) => ({ ...r, member: c.id }))).filter((r) => (!f.unit || r.unit === f.unit) && (!f.role || r.role === f.role));
    },
    async events(after, limit = 200) {
      return (o.events ?? []).filter((e) => e.seq > after).slice(0, limit);
    },
  };
}

/** 假的會員中心：handlers 的鍵是路徑，沒寫的一律回 404。 */
export function fakeId(handlers: Record<string, (body: unknown, token: string | null) => unknown> = {}): IdClient {
  // 排程和「今天」會來問的：平常就是沒有新的通知、沒有要決定的事
  const none = () => ({ list: [], total: 0 });
  const all: typeof handlers = {
    "backup/last": () => ({ last: null, bad: "", drill: null }),
    "notices/list": (b) => ({ list: [], next: (b as { after?: number } | undefined)?.after ?? 0 }), "names/match": none, "names/open": none,
    "today/undecided": () => ({ dups: [], names: [] }), "today/waiting": none, "today/count": () => ({ reviews: 0 }), "review/list": none, "claims/list": none, "couples/list": none, "dups/list": none, "names/list": none, ...handlers,
  };
  const run = async (path: string, body: unknown, token: string | null) => {
    const h = all[path];
    if (!h) throw new IdError(404, "not_found", "假的會員中心沒有這個功能");
    return h(body, token);
  };
  return {
    call: async <T,>(path: string, body?: unknown, token: string | null = null) => (await run(path, body, token)) as T,
    forward: async (path, req, token) => {
      try {
        return Response.json(await run(path, req.method === "GET" ? undefined : await req.json().catch(() => undefined), token));
      } catch (e) {
        const x = e instanceof IdError ? e : new IdError(500, "error", String(e));
        return Response.json({ error: { code: x.code, message: x.message } }, { status: x.status });
      }
    },
  };
}
