/** 舊會員中心裡的五位示範會員：資料盡量用舊程式自己的網址寫進去，格式才會和真的一樣。 */
import assert from "node:assert/strict";
import { type OldWorld, oldWorld, type Phone } from "./old.ts";

export type Someone = { id: string; learn: Phone; homework: Phone; join: Phone };
const AT = "2026-12-01T10:00:00.000+08:00";

export async function oldMembers() {
  const old = await oldWorld();
  const run = (sql: string, ...v: (string | number | null)[]) => old.db.raw.prepare(sql).run(...v);
  for (const [pool, term, pos, own] of [["education_system", "寰宇", 1, 1], ["education_system", "其他系統", 2, 0], ["education_center", "示範一中心", 1, 0], ["education_center", "示範二中心", 2, 0], ["education_center", "Ａ示範中心", 3, 0]] as const)
    run("INSERT OR REPLACE INTO vocab_terms (pool, norm, term, uses, hglobal, sort_order, pending, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, 0, ?, ?)", pool, term.normalize("NFKC").toLowerCase(), term, own, pos, AT, AT);

  /** 三款 App 都用同一支手機登入。 */
  const join = async (provider: "google" | "line" | "apple", who: Parameters<Phone["signIn"]>[1]): Promise<Someone> => {
    const learn = old.phone("learn");
    const { user } = await learn.signIn(provider, who);
    const [homework, place] = [old.phone("homework"), old.phone("hglobal-join")];
    await homework.signIn(provider, who);
    await place.signIn(provider, who);
    return { id: user!.member_id, learn, homework, join: place };
  };
  const fill = async (x: Someone, profile: Record<string, unknown>, amway: Record<string, unknown>) => {
    for (const [k, value] of Object.entries(profile)) await put(x, `/v1/me/profile/fields/${k}`, { value });
    for (const [k, value] of Object.entries(amway)) await put(x, `/v1/me/amway/fields/${k}`, { value });
    old.clock.tick(61);
  };
  const put = async (x: Someone, path: string, body: unknown) => {
    const res = await x.learn.ask("PUT", path, body);
    assert.ok(res.ok, `舊會員中心不收：${path} ${JSON.stringify(body)} → ${res.status} ${await res.text()}`);
  };
  /** 審核員按「通過」以後的樣子。 */
  const approve = (x: Someone, key: string) => {
    run("UPDATE amway_field_values SET value = COALESCE(pending_value, value), pending_value = NULL, status = 'approved', value_approved = 1 WHERE member_id = ? AND field_key = ?", x.id, key);
    run("UPDATE amway_review_requests SET status = 'approved', decided_at = ?, decided_by = ? WHERE member_id = ? AND field_key = ? AND status = 'pending'", AT, people.lin.id, x.id, key);
  };

  const people = {
    /** 超級管理員，資料填得最滿。 */
    lin: await join("google", { sub: "google-lin", name: "小林暱稱", email: "lin@example.com", picture: "https://lh3.googleusercontent.com/a/lin" }),
    /** 消費者，不知道自己的會員編號。 */
    wang: await join("line", { sub: "line-wang", name: "小王暱稱", picture: "https://profile.line-scdn.net/wang" }),
    /** 非安麗會員，什麼都沒填。 */
    chen: await join("apple", { sub: "apple-chen", email: "chen@example.com" }),
    /** 事業經營者，中心和獎銜都還在等人按。 */
    lee: await join("line", { sub: "line-lee", name: "小李暱稱" }),
    /** 事業經營者，按過一次，又送了新的。 */
    ho: await join("google", { sub: "google-ho", name: "小何暱稱", email: "ho@example.com" }),
  };
  const { lin, wang, chen, lee, ho } = people;
  await fill(lin, { legal_name: "林示範", motto: "今天也要加油", bio: "第一行\n第二行", job_title: ["營養師", "老師"], organization: ["示範公司"], interests: ["登山"], university: "示範大學", contact_email: "lin.work@example.com", phone: "0922345678", birthday: "1980-05-17", city: "台北市", member_number: [{ country: "TW", number: "1000001" }] },
    { education_system: "寰宇", education_center: "示範一中心", rank: "Diamond", upline_platinum: "王範例", upline_diamond: "陳示範", after_meeting_group: "王範例", join_date: "2015-03-01", app_referral: "friend" });
  await put(wang, "/v1/me/amway/fields/amway_newcomer", { value: true });
  await fill(wang, { legal_name: "王範例" }, { education_system: "寰宇", upline_platinum: "林示範" });
  await put(chen, "/v1/me/amway/enabled", { enabled: false });
  await fill(chen, { legal_name: "陳示範" }, {});
  await fill(lee, { legal_name: "李示範", member_number: [{ country: "TW", number: "1000004" }] }, { education_system: "寰宇", education_center: "示範二中心", rank: "Platinum" });
  await fill(ho, { legal_name: "何示範", member_number: [{ country: "TW", number: "1000005" }] }, { education_system: "寰宇", education_center: "示範二中心", rank: "Platinum" });
  for (const x of [lin, ho]) for (const k of ["education_center", "rank"]) approve(x, k);
  await fill(ho, {}, { rank: "Ruby", education_center: "示範一中心" });
  for (const role of ["super_admin", "secretary"]) run("INSERT INTO staff_roles (member_id, role, granted_at) VALUES (?, ?, ?)", lin.id, role, AT);
  return { ...old, people } as OldWorld & { people: typeof people };
}
export type OldMembers = Awaited<ReturnType<typeof oldMembers>>;
