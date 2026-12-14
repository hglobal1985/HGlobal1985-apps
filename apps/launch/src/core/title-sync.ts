/**
 * 全站手動填的職稱彙整到上台者的會員基本資料（杜杜龍 2026-12-10：「你把全網的分享找的職稱，我手動填寫的，都同步彙整到會員基本資料的欄位」）。
 * - 來源：教材的第一位分享者職稱（lessons.sharer_title）＋其他分享者的職稱（lessons.extra_sharers 的 title）；「、」「,」隔開的拆成多個。
 * - 只「加進去」、不刪：基本資料原本有的職稱全部保留，教材上有、資料裡沒有的才補在後面（最多 20 個，中央上限）。
 * - 已綁定會員：寫中央 job_title（超級管理員用自己的 Token；別人走協助窗口代改，自己走 /v1/me/profile）；先讀最新的再合併，不用快取，免得蓋掉剛改的。
 * - 沒綁定的非會員（串接指令 2026-12-11.7）：寫中央「非會員人名簿」的 job_title（先讀最新的再合併；人名簿還沒有這個人就新增）。
 *   只有中央的超級管理員本人能寫，而且要等一次性搬家做完（搬家時已經把教材上的職稱一起帶過去）；其他人存教材時先跳過，等超級管理員下次整批同步。
 *   不再寫本地 sharer_defaults。
 */
import { ranks, type Ctx } from "./base.ts";
import { parseExtraSharers } from "./course-fields.ts";
import { nameKey, rememberPerson, sharerDefaultsOf } from "./sharers.ts";
import { peopleMigration, personBody } from "./people-registry.ts";
import { peopleCall } from "../central.ts";
import { assistCall, centralWriteField, forgetMember, toAssistMember } from "../central.ts";
import { profileDoc } from "../central-member.ts";

const MAX_TITLES = 20;
const splitTitles = (s: string) => s.split(/[,，、]+/).map((t) => t.trim()).filter(Boolean);
/** 把 add 裡還沒有的職稱接在 cur 後面；回傳合併結果與有沒有變。 */
export function mergeTitles(cur: string[], add: string[]): { list: string[]; changed: boolean } {
  const list = [...cur];
  for (const t of add) if (!list.includes(t) && list.length < MAX_TITLES) list.push(t);
  return { list, changed: list.length !== cur.length };
}

/** 教材上手動填的職稱：名字鍵 → 職稱（依出現順序、不重複）。keys 給了就只看這些人。 */
export async function manualTitles(ctx: Ctx, keys?: Set<string>): Promise<Map<string, { name: string; titles: string[] }>> {
  const rows = (await ctx.db.prepare("SELECT sharer, sharer_title, extra_sharers FROM lessons WHERE (sharer <> '' AND sharer_title <> '') OR (extra_sharers <> '[]' AND extra_sharers <> '')").all<{ sharer: string; sharer_title: string; extra_sharers: string }>()).results;
  const out = new Map<string, { name: string; titles: string[] }>();
  const add = (name: string, title: string) => {
    const k = nameKey(name.trim());
    if (!k || !title.trim() || (keys && !keys.has(k))) return;
    const e = out.get(k) ?? { name: name.trim(), titles: [] };
    for (const t of splitTitles(title)) if (!e.titles.includes(t)) e.titles.push(t);
    out.set(k, e);
  };
  for (const r of rows) {
    if (r.sharer && r.sharer_title) add(r.sharer, r.sharer_title);
    for (const x of parseExtraSharers(r.extra_sharers)) if (x.name && x.title) add(x.name, x.title);
  }
  return out;
}

export type TitleSyncResult = { guests: number; members: number; failed: number; skippedMembers: number; /** 非會員：不是超級管理員、或還沒搬家到人名簿，這次先不寫。 */ skippedGuests: number };

/**
 * 彙整（names 給了就只處理這幾位，教材存檔後用；不給＝全站）。
 * 會員的部分只有登入者是中央的超級管理員才做（要用他的 Token）；其他人存教材時只更新非會員的預設資料，會員的等超級管理員下次整批同步。
 */
export async function syncSharerTitles(ctx: Ctx, names?: string[]): Promise<TitleSyncResult> {
  const res: TitleSyncResult = { guests: 0, members: 0, failed: 0, skippedMembers: 0, skippedGuests: 0 };
  const want = names ? new Set(names.map((n) => nameKey(n.trim())).filter(Boolean)) : undefined;
  if (want && !want.size) return res;
  const titles = await manualTitles(ctx, want);
  if (!titles.size) return res;
  const links = (await ctx.db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>()).results;
  const subOf = new Map(links.map((l) => [l.name_key, l.member_sub]));

  // 非會員：合併進人名簿的 job_title（串接指令 2026-12-11.7）。
  const s = ctx.session;
  const writer = s && s.kind === "central" && s.roles.includes("super_admin") ? s : null;
  const guestKeys = [...titles.keys()].filter((k) => !subOf.has(k));
  if (guestKeys.length && (!writer || !(await peopleMigration(ctx)))) res.skippedGuests = guestKeys.length;
  else if (guestKeys.length && writer) {
    const cur = await sharerDefaultsOf(ctx.db, ctx.env, guestKeys.map((k) => titles.get(k)!.name), true);
    const stmts = [];
    for (const k of guestKeys) {
      const t = titles.get(k)!;
      const d = cur.get(k);
      const m = mergeTitles(splitTitles(d?.title ?? ""), t.titles);
      if (!m.changed && d?.personId) continue;
      try {
        const r = d?.personId
          ? await peopleCall(writer.token, `/${encodeURIComponent(d.personId)}`, { method: "PUT", body: JSON.stringify({ job_title: m.list }) })
          : await peopleCall(writer.token, "", { method: "POST", body: JSON.stringify(personBody(t.name, d, { titles: m.list })) });
        if (r.status < 200 || r.status >= 300) throw new Error(String(r.status));
        const id = d?.personId ?? (typeof r.body?.person_id === "string" ? r.body.person_id : typeof (r.body?.person as { person_id?: unknown } | undefined)?.person_id === "string" ? ((r.body!.person as { person_id: string }).person_id) : null);
        if (id) stmts.push(rememberPerson(ctx.db, t.name, id));
        res.guests++;
      } catch {
        res.failed++;
      }
    }
    for (let i = 0; i < stmts.length; i += 80) await ctx.db.batch(stmts.slice(i, i + 80));
  }

  // 已綁定會員：同一位會員可能綁了好幾個名字，職稱合在一起。
  const bySub = new Map<string, string[]>();
  for (const [k, e] of titles) {
    const sub = subOf.get(k);
    if (!sub) continue;
    bySub.set(sub, mergeTitles(bySub.get(sub) ?? [], e.titles).list);
  }
  if (!bySub.size) return res;
  if (!writer) {
    res.skippedMembers = bySub.size;
    return res;
  }
  for (const [sub, add] of bySub) {
    try {
      if (sub === writer.sub) {
        // 自己：協助窗口不能改自己，走 /v1/me/profile（先清快取讀最新的）。
        forgetMember(sub);
        const v = (await profileDoc(sub, writer.token))?.fields?.job_title?.value;
        const cur = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : typeof v === "string" ? splitTitles(v) : [];
        const m = mergeTitles(cur, add);
        if (!m.changed) continue;
        const w = await centralWriteField(writer.token, "job_title", m.list.join("、"));
        if (!w.ok) throw new Error(w.message);
      } else {
        const r = await assistCall(writer.token, `members/${encodeURIComponent(sub)}/profile`);
        const mem = r.status === 200 && r.body ? toAssistMember(r.body) : null;
        if (!mem) throw new Error(`讀不到會員資料（${r.status}）`);
        const m = mergeTitles(mem.jobTitle, add);
        if (!m.changed) continue;
        const w = await assistCall(writer.token, `members/${encodeURIComponent(sub)}/profile`, { method: "PUT", body: JSON.stringify({ job_title: m.list }) });
        if (w.status !== 200) throw new Error(`會員中心不接受（${w.status}）`);
      }
      forgetMember(sub);
      res.members++;
    } catch {
      res.failed++;
    }
  }
  return res;
}

/**
 * 教材「上台者」框直接改這個人的職稱（杜杜龍 2026-12-13：職稱存到這個人的資料，改一次全站他上台的教材一起變）。
 * - 「取代」不是合併：畫面上就是他的完整職稱清單（可刪）。只有中央的超級管理員能寫（用他自己的登入）。
 * - 已綁定會員：寫中央 job_title（自己走 /v1/me/profile、別人走協助窗口）；非會員：寫中央人名簿（還沒有就新增）。
 * - 寫成功後，把全站教材上這個名字手動填的職稱清空（第 1 位與其他上台者都清），讓前台一律顯示他資料上的職稱，
 *   也避免每日彙整（只加不刪）把剛刪掉的職稱又補回去。
 */
export async function setSharerProfileTitle(ctx: Ctx, name: string, raw: string): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const n = name.trim().slice(0, 60);
  const s = ctx.session;
  const writer = s && s.kind === "central" && s.roles.includes("super_admin") ? s : null;
  if (!n) return { ok: false, status: 400, message: "請先填上台者姓名" };
  if (!writer) return { ok: false, status: 403, message: "只有超級管理員可以修改上台者的職稱" };
  const list = [...new Set(splitTitles(raw).map((t) => t.slice(0, 50)))].slice(0, MAX_TITLES);
  if (list.length >= 2 && list.every((t) => [...t].length === 1)) return { ok: false, status: 422, message: "職稱看起來被拆成一個字一個（例如「劉、愛、梅」），請重新輸入" };
  const k = nameKey(n);
  const link = await ctx.db.prepare("SELECT member_sub FROM sharer_links WHERE name_key = ?").bind(k).first<{ member_sub: string }>();
  try {
    if (link?.member_sub) {
      const sub = link.member_sub;
      if (sub === writer.sub) {
        const w = await centralWriteField(writer.token, "job_title", list.join("、"));
        if (!w.ok) return { ok: false, status: 502, message: w.message };
      } else {
        const w = await assistCall(writer.token, `members/${encodeURIComponent(sub)}/profile`, { method: "PUT", body: JSON.stringify({ job_title: list }) });
        if (w.status !== 200) return { ok: false, status: w.status === 403 ? 403 : 502, message: `會員中心不接受這次修改（${w.status}）` };
      }
      forgetMember(sub);
    } else {
      if (!(await peopleMigration(ctx))) return { ok: false, status: 409, message: "非會員人名簿還沒搬家完成，暫時不能修改" };
      const d = (await sharerDefaultsOf(ctx.db, ctx.env, [n], true)).get(k);
      const r = d?.personId
        ? await peopleCall(writer.token, `/${encodeURIComponent(d.personId)}`, { method: "PUT", body: JSON.stringify({ job_title: list }) })
        : await peopleCall(writer.token, "", { method: "POST", body: JSON.stringify(personBody(n, d, { titles: list })) });
      if (r.status < 200 || r.status >= 300) return { ok: false, status: 502, message: `會員中心不接受這次修改（${r.status}）` };
      const id = d?.personId ?? (typeof r.body?.person_id === "string" ? r.body.person_id : typeof (r.body?.person as { person_id?: unknown } | undefined)?.person_id === "string" ? (r.body!.person as { person_id: string }).person_id : null);
      if (id) await rememberPerson(ctx.db, n, id).run();
    }
  } catch (e) {
    return { ok: false, status: 502, message: (e as Error).message || "會員中心暫時連不上" };
  }
  // 清掉全站教材上這個名字手動填的職稱。
  const stmts = [ctx.db.prepare("UPDATE lessons SET sharer_title = '' WHERE sharer_title <> '' AND lower(replace(sharer, ' ', '')) = ?").bind(k)];
  const rows = (await ctx.db.prepare("SELECT id, extra_sharers FROM lessons WHERE extra_sharers NOT IN ('', '[]') AND instr(extra_sharers, ?) > 0").bind(n).all<{ id: string; extra_sharers: string }>()).results;
  for (const r of rows) {
    const xs = parseExtraSharers(r.extra_sharers);
    if (!xs.some((x) => nameKey(x.name) === k && x.title)) continue;
    stmts.push(ctx.db.prepare("UPDATE lessons SET extra_sharers = ? WHERE id = ?").bind(JSON.stringify(xs.map((x) => (nameKey(x.name) === k ? { ...x, title: "" } : x))), r.id));
  }
  for (let i = 0; i < stmts.length; i += 80) await ctx.db.batch(stmts.slice(i, i + 80));
  return { ok: true };
}

/**
 * 上台者框勾「同步更新獎銜」（杜杜龍 2026-12-13）：把這堂選的獎銜寫進這個人的資料，當作他最新的獎銜。
 * - 已綁定會員：寫會員中心 rank（協助窗口代改；不能改自己的）；非會員：寫人名簿 rank（還沒有就新增）。
 * - 比他資料上目前的獎銜低＝不寫入、回 409 說明原因（獎銜只能往上改）。一樣就不用寫。只有超級管理員。
 */
export async function setSharerProfileRank(ctx: Ctx, name: string, code: string): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const n = name.trim().slice(0, 60);
  const s = ctx.session;
  const writer = s && s.kind === "central" && s.roles.includes("super_admin") ? s : null;
  if (!n) return { ok: false, status: 400, message: "請先填上台者姓名" };
  if (!writer) return { ok: false, status: 403, message: "只有超級管理員可以更新上台者的獎銜" };
  const rankMap = await ranks(ctx.db);
  const next = rankMap.get(code);
  if (!next || code === "none") return { ok: false, status: 422, message: "請選一個獎銜" };
  const orderOf = (c: string, label = "") => rankMap.get(c)?.order ?? [...rankMap.values()].find((r) => label && (r.name === label || r.code === label))?.order ?? null;
  const tooLow = (curCode: string, curLabel: string) => {
    const cur = orderOf(curCode, curLabel);
    return cur != null && next.order < cur ? `「${n}」資料上目前的獎銜是「${rankMap.get(curCode)?.name || curLabel || curCode}」，比你選的「${next.name}」高，獎銜不能往下改，所以沒有寫入` : null;
  };
  const k = nameKey(n);
  const link = await ctx.db.prepare("SELECT member_sub FROM sharer_links WHERE name_key = ?").bind(k).first<{ member_sub: string }>();
  try {
    if (link?.member_sub) {
      const sub = link.member_sub;
      if (sub === writer.sub) return { ok: false, status: 403, message: "不能在這裡改自己的獎銜，請到會員中心申請" };
      const r = await assistCall(writer.token, `members/${encodeURIComponent(sub)}/profile`);
      if (r.status !== 200 || !r.body) return { ok: false, status: r.status === 403 ? 403 : 502, message: `讀不到「${n}」的會員資料（${r.status}）` };
      const m = toAssistMember(r.body);
      if (m?.rank === code) return { ok: true };
      const low = tooLow(m?.rank ?? "", m?.rankLabel ?? "");
      if (low) return { ok: false, status: 409, message: low };
      const w = await assistCall(writer.token, `members/${encodeURIComponent(sub)}/profile`, { method: "PUT", body: JSON.stringify({ rank: code }) });
      if (w.status !== 200) return { ok: false, status: w.status === 403 ? 403 : 502, message: `會員中心不接受這次修改（${w.status}）` };
      forgetMember(sub);
    } else {
      if (!(await peopleMigration(ctx))) return { ok: false, status: 409, message: "非會員人名簿還沒搬家完成，暫時不能修改" };
      const d = (await sharerDefaultsOf(ctx.db, ctx.env, [n], true)).get(k);
      if (d?.rank === code) return { ok: true };
      const low = tooLow(d?.rank ?? "", d?.rankLabel ?? "");
      if (low) return { ok: false, status: 409, message: low };
      const r = d?.personId
        ? await peopleCall(writer.token, `/${encodeURIComponent(d.personId)}`, { method: "PUT", body: JSON.stringify({ rank: code }) })
        : await peopleCall(writer.token, "", { method: "POST", body: JSON.stringify(personBody(n, { ...d, rank: code })) });
      if (r.status < 200 || r.status >= 300) return { ok: false, status: 502, message: `會員中心不接受這次修改（${r.status}）` };
      const id = d?.personId ?? (typeof r.body?.person_id === "string" ? r.body.person_id : typeof (r.body?.person as { person_id?: unknown } | undefined)?.person_id === "string" ? (r.body!.person as { person_id: string }).person_id : null);
      if (id) await rememberPerson(ctx.db, n, id).run();
    }
  } catch (e) {
    return { ok: false, status: 502, message: (e as Error).message || "會員中心暫時連不上" };
  }
  return { ok: true };
}
