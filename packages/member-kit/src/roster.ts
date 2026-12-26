/**
 * 問名冊窗口（只查不改）。每個請求做一個 rosterClient；名片、組織、獎銜階梯記 60 秒，同一台機器的請求共用。
 * 窗口太慢或壞掉一律丟 RosterDown，呼叫的人要當成「暫時不知道」，不可以當成「沒有這個人」或「沒有權限」。
 */
import type { Binding, Card, CodeAnswer, RankStep, Roster, RosterEvent, RosterPage, Team, Unit, UplineNames, ViewerAnswer } from "./types.ts";
import { RosterDown, type RoleRow } from "./types.ts";

const KEEP_MS = 60_000;
const WAIT_MS = 800;
const PER_CALL = 100;
const LINES_PER_CALL = 200;
const MAX_CARDS = 5000;

/** 記著的名片和清單。過期的先留著：窗口剛好壞掉時，用舊的總比空白好。 */
export type RosterCache = { cards: Map<string, { card: Card; until: number }>; units: { v: Unit[]; until: number } | null; ranks: { v: RankStep[]; until: number } | null; codes: Map<string, { v: CodeAnswer; until: number }> };
export const rosterCache = (): RosterCache => ({ cards: new Map(), units: null, ranks: null, codes: new Map() });
const shared = rosterCache();

export type RosterOptions = {
  /** 哪一款 App（要在會員中心登記過）。 */
  app: string;
  /** 測試用：自己的快取。平常不用給。 */
  cache?: RosterCache;
  /** 最多等多久（毫秒）。 */
  wait?: number;
  now?: () => number;
};

export function rosterClient(binding: Binding, o: RosterOptions): Roster {
  const cache = o.cache ?? shared;
  const now = o.now ?? Date.now;
  const ask = <T,>(name: string, body: unknown = {}) => askWindow<T>(binding, o.app, name, body, o.wait ?? WAIT_MS);

  /** 同一個請求裡，好幾個地方同時要名片：先收在一起，一次問完；正在問的不再問第二次。 */
  const asking = new Map<string, Promise<void>>();
  let queue: Set<string> | null = null;
  let flush: Promise<void> = Promise.resolve();
  const want = (id: string): Promise<void> => {
    const going = asking.get(id);
    if (going) return going;
    if (!queue) {
      const list = (queue = new Set<string>());
      flush = Promise.resolve().then(async () => {
        queue = null;
        await askCards([...list]);
      });
    }
    queue.add(id);
    const p = flush.finally(() => asking.delete(id));
    p.catch(() => undefined);
    asking.set(id, p);
    return p;
  };
  const askCards = async (ids: string[]): Promise<void> => {
    const pages: string[][] = [];
    for (let i = 0; i < ids.length; i += PER_CALL) pages.push(ids.slice(i, i + PER_CALL));
    const answers = await Promise.all(pages.map((p) => ask<{ cards: Card[] }>("cards", { ids: p })));
    for (const a of answers) keep(cache, a.cards, now() + KEEP_MS);
  };

  const cards: Roster["cards"] = async (ids) => {
    const list = [...new Set(ids)].filter((x): x is string => !!x);
    const stale = list.filter((id) => (cache.cards.get(id)?.until ?? 0) <= now());
    try {
      await Promise.all(stale.map(want));
    } catch (e) {
      // 窗口沒有回答：手上都有舊的就先用舊的；有任何一位完全沒看過，才說「暫時不知道」。
      if (stale.some((id) => !cache.cards.has(id))) throw e;
    }
    return new Map(list.flatMap((id) => (cache.cards.has(id) ? [[id, cache.cards.get(id)!.card] as const] : [])));
  };
  const listOf = async <K extends "units" | "ranks">(k: K): Promise<NonNullable<RosterCache[K]>["v"]> => {
    const had = cache[k];
    if (had && had.until > now()) return had.v;
    try {
      const v = (await ask<Record<K, NonNullable<RosterCache[K]>["v"]>>(k))[k];
      cache[k] = { v, until: now() + KEEP_MS } as RosterCache[K];
      return v;
    } catch (e) {
      if (had) return had.v;
      throw e;
    }
  };
  const viewers = new Map<string, Promise<ViewerAnswer | null>>();

  return {
    viewer(id) {
      const p = viewers.get(id) ?? ask<ViewerAnswer | null>("viewer", { id });
      viewers.set(id, p);
      return p;
    },
    cards,
    card: async (id) => (await cards([id])).get(id) ?? null,
    filter: (f) => ask<RosterPage>("filter", f),
    people: async (f) => (await ask<{ cards: Card[] }>("people", f)).cards,
    units: () => listOf("units"),
    unit: async (id) => {
      const list = await listOf("units");
      return list.find((u) => u.id === id) ?? list.find((u) => u.was?.includes(id)) ?? null;
    },
    ranks: () => listOf("ranks"),
    team: (id) => ask<Team>("team", { id }),
    lines: async (ids) => {
      const list = [...new Set(ids)];
      const parts = Array.from({ length: Math.ceil(list.length / LINES_PER_CALL) }, (_, i) => list.slice(i * LINES_PER_CALL, (i + 1) * LINES_PER_CALL));
      const got = await Promise.all(parts.map((members) => ask<{ lines: Record<string, UplineNames> }>("lines", { members })));
      return new Map(got.flatMap((x) => Object.entries(x.lines)));
    },
    async byCode(code) {
      const key = code.trim().toUpperCase();
      const had = cache.codes.get(key);
      if (had && had.until > now()) return had.v;
      try {
        const v = await ask<CodeAnswer>("code", { code: key });
        if (cache.codes.size > 500) cache.codes.clear();
        cache.codes.set(key, { v, until: now() + KEEP_MS });
        return v;
      } catch (e) {
        if (had) return had.v;
        throw e;
      }
    },
    roles: async (f = {}) => (await ask<{ roles: RoleRow[] }>("roles", f)).roles,
    async events(after, limit) {
      const { events } = await ask<{ events: RosterEvent[] }>("events", { after, limit });
      // 讀到誰變了，手上記著的那一份就丟掉：接下來做事的人拿到的是新的
      for (const e of events) {
        if (e.member) cache.cards.delete(e.member);
        if (e.kind === "unit") cache.units = cache.ranks = null;
        if (e.kind === "merged" || e.kind === "split" || e.kind === "deleted") cache.codes.clear();
      }
      return events;
    },
  };
}

function keep(cache: RosterCache, list: Card[], until: number): void {
  for (const card of list) {
    cache.cards.delete(card.id);
    cache.cards.set(card.id, { card, until });
  }
  // 記太多會吃記憶體：從最久沒更新的開始丟
  for (const k of cache.cards.keys()) {
    if (cache.cards.size <= MAX_CARDS) break;
    cache.cards.delete(k);
  }
}

async function askWindow<T>(binding: Binding, app: string, name: string, body: unknown, wait: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new RosterDown(`名冊窗口超過 ${wait} 毫秒沒有回答（${name}）`)), wait);
  });
  const go = (async () => {
    const res = await binding.fetch(`https://roster/${name}`, { method: "POST", headers: { "content-type": "application/json", "x-hg-app": app }, body: JSON.stringify(body) });
    if (!res.ok) throw new RosterDown(`名冊窗口回 ${res.status}（${name}）`);
    return (await res.json()) as T;
  })();
  go.catch(() => undefined); // 逾時以後才失敗的，不要變成沒人接的錯誤
  try {
    return await Promise.race([go, late]);
  } catch (e) {
    throw e instanceof RosterDown ? e : new RosterDown(`名冊窗口連不上（${name}）：${(e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}
