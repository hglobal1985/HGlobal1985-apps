/**
 * 一次性：把全部已註冊會員、全部人名簿上台者的「系統」設成寰宇（杜杜龍 2026-12-15：「只有這一次才這麼做，之後註冊的會員就照規則判斷」）。
 * 用超級管理員本人的 Token：會員走代改 PUT /v1/eligibility/members/{id}/profile（名單 assist/members 不含本人，本人另外讀、改），
 * 人名簿走 PUT /v1/people/{person_id}。已經是寰宇的跳過。改之前先把每個人原本的值存進 ui_settings 的 hg_system_once_backup（要還原時用）。
 * 結果存在 ui_settings 的 hg_system_once；做過一次後上台者管理頁的卡片就不再出現。
 */
import { allPeople, assistCall, forgetMember, forgetPeople, peopleCall } from "../central.ts";
import type { Ctx } from "./base.ts";

export const HG_ONCE_KEY = "hg_system_once";
const BACKUP_KEY = "hg_system_once_backup";

export type HgOnceResult = {
  at: string;
  /** 補做沒成功的那幾位的時間（第一次全部成功就沒有）。 */
  retriedAt?: string;
  system: string;
  members: { total: number; changed: number; already: number; failed: string[] };
  people: { total: number; changed: number; already: number; failed: string[] };
};

export async function hgOnceStatus(ctx: Ctx): Promise<HgOnceResult | null> {
  const r = await ctx.db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(HG_ONCE_KEY).first<{ value: string }>().catch(() => null);
  try {
    return r?.value ? (JSON.parse(r.value) as HgOnceResult) : null;
  } catch {
    return null;
  }
}

/**
 * 寰宇系統的正式名稱：用超級管理員本人的會員資料讀中央的 hglobal_systems（第一個）。
 * 2026-12-16 起本地不再記這份清單（改由中央回答是不是寰宇），讀不到就停下、不改任何資料，不可以猜名字。
 */
export async function hgSystemName(s: { token: string; sub: string }): Promise<string> {
  const { centralProfileView } = await import("../central-profile.ts");
  const v = await centralProfileView(s.sub, s.token).catch(() => null);
  const first = v?.hglobalSystems.find((x) => !!x.trim());
  if (!first) throw new Error("讀不到會員中心的寰宇系統名稱，沒有修改任何資料，請稍後再試");
  return first.trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * 寫一筆到中央；中央說「太快了」（429）或一時連不上就等一下再試，最多 5 次（杜杜龍 2026-12-16：第一次跑有 14 位被 429 擋下）。
 * 每筆之間也稍微停一下，不要一口氣連打中央。
 */
async function writeSlow(fn: () => Promise<{ status: number }>): Promise<number> {
  let st = 0;
  for (let i = 0; i < 5; i++) {
    st = (await fn()).status;
    if (st !== 429 && st !== 0 && st < 500) break;
    await sleep(1500 * 2 ** i);
  }
  await sleep(250);
  return st;
}

export async function runHgSystemOnce(ctx: Ctx, s: { token: string; sub: string }, prev: HgOnceResult | null = null): Promise<HgOnceResult> {
  const system = await hgSystemName(s);
  const same = (v: unknown) => typeof v === "string" && v.trim() === system;
  const res: HgOnceResult = { at: new Date().toISOString(), system, members: { total: 0, changed: 0, already: 0, failed: [] }, people: { total: 0, changed: 0, already: 0, failed: [] } };
  const backup: { kind: "member" | "person"; id: string; name: string; old: string }[] = [];

  // ① 會員：先收齊名單（含本人），再逐一改。
  const members: { id: string; name: string; system: unknown }[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 200; page++) {
    const qs = new URLSearchParams({ limit: "50", order: "oldest" });
    if (cursor) qs.set("cursor", cursor);
    const r = await assistCall(s.token, `assist/members?${qs}`);
    if (r.status !== 200 || !r.body) throw new Error(`讀不到會員名單（${r.status}），沒有修改任何資料`);
    for (const m of Array.isArray(r.body.members) ? (r.body.members as Record<string, unknown>[]) : []) if (typeof m.member_id === "string") members.push({ id: m.member_id, name: typeof m.display_name === "string" ? m.display_name : "", system: m.education_system });
    cursor = typeof r.body.next_cursor === "string" && r.body.next_cursor ? r.body.next_cursor : null;
    if (!cursor) break;
  }
  if (!members.some((m) => m.id === s.sub)) {
    const me = await assistCall(s.token, `members/${encodeURIComponent(s.sub)}/profile`);
    if (me.status === 200 && me.body) members.push({ id: s.sub, name: typeof me.body.display_name === "string" ? me.body.display_name : "你自己", system: me.body.education_system });
  }
  // ② 人名簿（只含還沒綁定會員的人）。
  forgetPeople(); // 一定讀中央最新的（補做時不可以拿到改之前暫存的名單）
  const people = await allPeople(ctx.env.CENTRAL_SERVICE_SECRET);
  if (!people) throw new Error("讀不到人名簿，沒有修改任何資料");

  // 先存備份，再改。
  for (const m of members) if (!same(m.system)) backup.push({ kind: "member", id: m.id, name: m.name, old: typeof m.system === "string" ? m.system : "" });
  for (const p of people) if (!same(p.system)) backup.push({ kind: "person", id: p.personId, name: p.displayName, old: p.system });
  // 補做時保留第一次的備份（那時候記下的才是真正的原值），只補上新出現的人。
  const oldBak = await ctx.db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(BACKUP_KEY).first<{ value: string }>().catch(() => null);
  let rows = backup;
  let bakAt = res.at;
  try {
    const o = oldBak?.value ? (JSON.parse(oldBak.value) as { at: string; rows: typeof backup }) : null;
    if (o?.rows) {
      const seen = new Set(o.rows.map((x) => `${x.kind}:${x.id}`));
      rows = [...o.rows, ...backup.filter((x) => !seen.has(`${x.kind}:${x.id}`))];
      bakAt = o.at || bakAt;
    }
  } catch {
    /* 舊備份壞了就用這次的 */
  }
  await ctx.db.prepare("INSERT INTO ui_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2").bind(BACKUP_KEY, JSON.stringify({ at: bakAt, system, rows })).run();

  res.members.total = members.length;
  for (const m of members) {
    if (same(m.system)) {
      res.members.already++;
      continue;
    }
    const w = { status: await writeSlow(() => assistCall(s.token, `members/${encodeURIComponent(m.id)}/profile`, { method: "PUT", body: JSON.stringify({ education_system: system }) })) };
    if (w.status === 200) {
      forgetMember(m.id);
      res.members.changed++;
    } else res.members.failed.push(`${m.name || m.id}（${w.status}）`);
  }
  res.people.total = people.length;
  for (const p of people) {
    if (same(p.system)) {
      res.people.already++;
      continue;
    }
    const w = { status: await writeSlow(() => peopleCall(s.token, `/${encodeURIComponent(p.personId)}`, { method: "PUT", body: JSON.stringify({ education_system: system }) })) };
    if (w.status === 200) res.people.changed++;
    else res.people.failed.push(`${p.displayName}（${w.status}）`);
  }
  const out = prev ? mergeRetry(prev, res) : res;
  await ctx.db.prepare("INSERT INTO ui_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2").bind(HG_ONCE_KEY, JSON.stringify(out)).run();
  return out;
}

/** 補做的結果併回第一次的：改成寰宇的數量累加，失敗名單只留這次還沒成功的。 */
function mergeRetry(prev: HgOnceResult, now: HgOnceResult): HgOnceResult {
  const part = (a: HgOnceResult["members"], b: HgOnceResult["members"]) => {
    const changed = a.changed + b.changed;
    return { total: b.total, changed, already: Math.max(0, b.total - changed - b.failed.length), failed: b.failed };
  };
  return { at: prev.at, retriedAt: now.at, system: now.system, members: part(prev.members, now.members), people: part(prev.people, now.people) };
}

/** 有沒有還沒改成功的人（有才允許按「補做」）。 */
export const hgOnceHasFailed = (r: HgOnceResult | null) => !!r && r.members.failed.length + r.people.failed.length > 0;
