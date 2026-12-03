/**
 * 寰宇繳作業系統 API 網址：花園遊戲風的功能（杜杜龍 2026-11-30）——自選小屋、送禮提醒、花園日誌、
 * 小屋排行與集資包、優秀作品（原展覽館）、任務板、金幣與外觀商店、豐收證書。這個檔被載入時就把網址登記進路由表。
 *
 * 規則：金幣是任務獎勵，和成績分數完全分開（商店花金幣不扣成績）；個人名次預設不顯示；
 * 不保存任何 Amway 資料（分組方式只有班主任指定、屋長邀請、學員自選，沒有「依中心」）。
 */
import { COSMETICS, DECO_SCALE, SHOP_PRICE_LIMITS, type DecoLayout, TASKS, dealPrice, dealsOf, type Certificate, type FarmBadge, type FarmTask, type FarmView, type HouseCard, type HousesView, type JournalEntry, type PhysicalReward, type RankView, type ScoreboardView, type StudentRecords, type ShopView, type ShowcaseEntry, type Wallet } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { readCoinRules } from "./coins.ts";
import { type Ctx, type Row, access, body, canSeeSubmission, fail, groupRewardsOf, names, needActive, needTeacher, notify, now, num, on, rid, settings, str, superAdmin } from "../core.ts";

const taipeiDay = (t = Date.now()) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);
const n = (v: unknown) => Number(v ?? 0);

// ───────────── 錢包與商店 ─────────────
export async function wallet(db: D1Database, sub: string): Promise<Wallet> {
  const coins = n((await db.prepare("SELECT COALESCE(SUM(delta), 0) AS t FROM coin_ledger WHERE member_id = ?").bind(sub).first<Row>())?.t);
  const rows = (await db.prepare("SELECT item_id, equipped FROM cosmetics WHERE member_id = ?").bind(sub).all<Row>()).results;
  return { coins, owned: rows.map((r) => String(r.item_id)), equipped: rows.filter((r) => r.equipped).map((r) => String(r.item_id)) };
}
on("GET", "/farm/wallet", async (c) => wallet(c.env.DB, c.sub));
/** 商店現在的價格表：預設定價 → 超級管理員改的定價（app_settings.shop_prices）→ 今日特價（台北日期，同一天固定）。 */
async function priceBook(db: D1Database) {
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'shop_prices'").first<Row>();
  let over: Record<string, number> = {};
  try {
    over = row ? (JSON.parse(String(row.value)) as Record<string, number>) : {};
  } catch {
    over = {};
  }
  const day = taipeiDay();
  const deals = dealsOf(day, COSMETICS.map((x) => x.id));
  const info = (id: string, dflt: number) => {
    const base = Number.isInteger(over[id]) && over[id]! >= SHOP_PRICE_LIMITS[0] && over[id]! <= SHOP_PRICE_LIMITS[1] ? over[id]! : dflt;
    const zhe = deals.get(id) ?? null;
    return { base, discount: zhe, price: zhe ? dealPrice(base, zhe) : base };
  };
  return { day, info, over };
}
on("GET", "/farm/shop", async (c): Promise<ShopView> => {
  const [w, book, admin] = await Promise.all([wallet(c.env.DB, c.sub), priceBook(c.env.DB), superAdmin(c)]);
  return {
    ...w,
    canEdit: admin,
    dealDay: book.day,
    items: COSMETICS.map((x) => {
      const p = book.info(x.id, x.price);
      return { id: x.id, name: x.name, price: p.price, basePrice: p.base, discount: p.discount, kind: x.kind, cat: x.cat, emoji: x.emoji, note: x.note, owned: w.owned.includes(x.id), equipped: w.equipped.includes(x.id) };
    }),
  };
});
/** 超級管理員直接改商品定價（price 為 null＝還原預設定價）。 */
on("PUT", "/admin/shop/price", async (c, _p, req) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以修改商品定價");
  const b = await body(req);
  const item = COSMETICS.find((x) => x.id === str(b.id, 40));
  if (!item) return fail(404, "沒有這件商品");
  const row = await c.env.DB.prepare("SELECT value FROM app_settings WHERE key = 'shop_prices'").first<Row>();
  let over: Record<string, number> = {};
  try {
    over = row ? (JSON.parse(String(row.value)) as Record<string, number>) : {};
  } catch {
    over = {};
  }
  if (b.price === null || b.price === undefined) delete over[item.id];
  else {
    const price = Math.floor(Number(b.price));
    if (!Number.isFinite(price) || price < SHOP_PRICE_LIMITS[0] || price > SHOP_PRICE_LIMITS[1]) fail(400, `價格要在 ${SHOP_PRICE_LIMITS[0]}～${SHOP_PRICE_LIMITS[1]} 之間`);
    over[item.id] = price;
  }
  await c.env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('shop_prices', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify(over), now()).run();
  return { ok: true };
});
on("POST", "/farm/shop/buy", async (c, _p, req) => {
  const bid = str((await body(req)).id, 40);
  const item = COSMETICS.find((x) => x.id === bid);
  if (!item) return fail(404, "沒有這件商品");
  const w = await wallet(c.env.DB, c.sub);
  if (w.owned.includes(item.id)) fail(400, "你已經有這件了");
  const price = (await priceBook(c.env.DB)).info(item.id, item.price).price;
  if (w.coins < price) fail(400, `金幣不夠（需要 ${price}，你有 ${w.coins}）`);
  // 帳本的 (會員, 原因, 參考) 唯一：同一件商品不會被扣兩次
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO coin_ledger (id, member_id, delta, reason, ref) VALUES (?, ?, ?, ?, '')").bind(rid(), c.sub, -price, `buy:${item.id}`),
    // 買了就直接放到大花園（小動物同一時間只會有一隻）
    ...(item.kind === "pet" ? COSMETICS.filter((x) => x.kind === "pet").map((o) => c.env.DB.prepare("UPDATE cosmetics SET equipped = 0 WHERE member_id = ? AND item_id = ?").bind(c.sub, o.id)) : []),
    c.env.DB.prepare("INSERT INTO cosmetics (member_id, item_id, equipped) VALUES (?, ?, 1)").bind(c.sub, item.id),
  ]);
  return wallet(c.env.DB, c.sub);
});
/** 某位會員的擺設配置（買過的、有擺過位置的）。 */
export async function decoLayout(db: D1Database, sub: string): Promise<DecoLayout> {
  const rows = (await db.prepare("SELECT item_id, x, y, sc FROM cosmetics WHERE member_id = ? AND x IS NOT NULL AND y IS NOT NULL").bind(sub).all<Row>()).results;
  const out: DecoLayout = {};
  for (const r of rows) out[String(r.item_id)] = { x: Number(r.x), y: Number(r.y), s: Number(r.sc ?? 1) };
  return out;
}
on("GET", "/farm/layout", async (c) => decoLayout(c.env.DB, c.sub));
/** 記住擺設的最後位置與大小（只有買過的裝飾；位置一定在螢幕內，所以 x、y 限制在 0～1）。 */
on("PUT", "/farm/layout", async (c, _p, req) => {
  const b = await body(req);
  const item = COSMETICS.find((x) => x.id === str(b.id, 40));
  if (!item || item.kind !== "deco") return fail(404, "沒有這件擺設");
  const x = Number(b.x), y = Number(b.y), s = Number(b.s);
  if (![x, y, s].every(Number.isFinite)) fail(400, "位置或大小不正確");
  const r = await c.env.DB.prepare("UPDATE cosmetics SET x = ?, y = ?, sc = ? WHERE member_id = ? AND item_id = ?").bind(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)), Math.min(DECO_SCALE[1], Math.max(DECO_SCALE[0], s)), c.sub, item.id).run();
  if (!r.meta?.changes) fail(400, "你還沒買這件");
  return decoLayout(c.env.DB, c.sub);
});
on("POST", "/farm/shop/equip", async (c, _p, req) => {
  const b = await body(req);
  const item = COSMETICS.find((x) => x.id === str(b.id, 40));
  if (!item) return fail(404, "沒有這件商品");
  const w = await wallet(c.env.DB, c.sub);
  if (!w.owned.includes(item.id)) fail(400, "你還沒買這件");
  const on_ = b.on !== false;
  const db = c.env.DB;
  const stmts = [];
  // 小動物同時只能一隻
  if (on_ && item.kind === "pet") for (const o of COSMETICS.filter((x) => x.kind === "pet" && x.id !== item.id)) stmts.push(db.prepare("UPDATE cosmetics SET equipped = 0 WHERE member_id = ? AND item_id = ?").bind(c.sub, o.id));
  stmts.push(db.prepare("UPDATE cosmetics SET equipped = ? WHERE member_id = ? AND item_id = ?").bind(on_ ? 1 : 0, c.sub, item.id));
  await db.batch(stmts);
  return wallet(db, c.sub);
});

// ───────────── 任務板、圖鑑 ─────────────
type Stats = { submitted: number; onTime: number; graded: number; fiveStars: number; items: number; gifts: number; comments: number; streak: number; started: number };
async function statsOf(db: D1Database, activityId: string, sub: string): Promise<Stats> {
  const q = async (sql: string, ...b: unknown[]) => n((await db.prepare(sql).bind(...b).first<Row>())?.n);
  const [submitted, onTime, graded, fiveStars, items, gifts, comments, started] = await Promise.all([
    q("SELECT COUNT(*) AS n FROM submissions WHERE activity_id = ? AND member_id = ? AND submitted_at IS NOT NULL AND status != 'draft'", activityId, sub),
    q("SELECT COUNT(*) AS n FROM submissions WHERE activity_id = ? AND member_id = ? AND submitted_at IS NOT NULL AND status != 'draft' AND late = 0", activityId, sub),
    q("SELECT COUNT(*) AS n FROM submissions WHERE activity_id = ? AND member_id = ? AND status = 'graded'", activityId, sub),
    q("SELECT COUNT(*) AS n FROM submissions WHERE activity_id = ? AND member_id = ? AND status = 'graded' AND stars = 5", activityId, sub),
    q("SELECT COUNT(*) AS n FROM items WHERE activity_id = ? AND mode != 'onsite'", activityId),
    q("SELECT COUNT(*) AS n FROM gifts WHERE activity_id = ? AND from_member = ?", activityId, sub),
    q("SELECT COUNT(*) AS n FROM comments c JOIN submissions s ON s.id = c.submission_id WHERE s.activity_id = ? AND c.member_id = ? AND c.hidden = 0", activityId, sub),
    q("SELECT COUNT(*) AS n FROM submissions WHERE activity_id = ? AND member_id = ?", activityId, sub),
  ]);
  // 連續準時交齊：依堂次由前往後，每一堂「全部項目都準時送出」算一次；已截止卻沒交齊就中斷；還沒截止的先不算也不中斷。
  const lessons = (await db.prepare("SELECT id, due_at FROM lessons WHERE activity_id = ? ORDER BY position").bind(activityId).all<Row>()).results;
  const rows = (await db.prepare("SELECT i.lesson_id, i.id AS item_id, s.late, s.status, s.submitted_at FROM items i LEFT JOIN submissions s ON s.item_id = i.id AND s.member_id = ? WHERE i.activity_id = ? AND i.mode != 'onsite'").bind(sub, activityId).all<Row>()).results;
  let streak = 0;
  for (const l of lessons) {
    const mine = rows.filter((r) => r.lesson_id === l.id);
    if (!mine.length) continue;
    const ok = mine.every((r) => r.submitted_at && r.status !== "draft" && !r.late);
    const past = l.due_at && Date.parse(String(l.due_at)) < Date.now();
    if (ok) streak++;
    else if (past) streak = 0;
  }
  return { submitted, onTime, graded, fiveStars, items, gifts, comments, streak, started };
}
const progressOf = (id: string, st: Stats): number => {
  if (id === "first_submit" || id.startsWith("submit")) return st.submitted;
  if (id.startsWith("ontime")) return st.onTime;
  if (id.startsWith("streak")) return st.streak;
  if (id.startsWith("gift")) return st.gifts;
  if (id.startsWith("comment")) return st.comments;
  if (id.startsWith("graded")) return st.graded;
  if (id.startsWith("star")) return st.fiveStars;
  return id === "allgraded" && st.items > 0 && st.graded >= st.items ? 1 : 0;
};

on("GET", "/activities/:id/farm", async (c, [id]): Promise<FarmView> => {
  const a = await access(c, id);
  needActive(a);
  const db = c.env.DB;
  const [st, w, claimed, rules, earned] = await Promise.all([statsOf(db, id, c.sub), wallet(db, c.sub), db.prepare("SELECT reason FROM coin_ledger WHERE member_id = ? AND ref = ? AND reason LIKE 'task:%'").bind(c.sub, id).all<Row>(), readCoinRules(db), db.prepare("SELECT COALESCE(SUM(delta), 0) AS t FROM coin_ledger WHERE member_id = ? AND activity_id = ? AND delta > 0").bind(c.sub, id).first<Row>()]);
  const got = new Set(claimed.results.map((r) => String(r.reason).slice(5)));
  const tasks: FarmTask[] = TASKS.map((t) => {
    const progress = Math.min(t.goal, progressOf(t.id, st));
    return { ...t, reward: rules.tasks[t.id] ?? t.reward, progress, done: progress >= t.goal, claimed: got.has(t.id) };
  });
  const badges: FarmBadge[] = [
    { id: "seed", name: "第一顆種子", note: "開始準備第 1 份作業", done: st.started >= 1 },
    { id: "flower", name: "第一朵花", note: "送出第 1 份作業", done: st.submitted >= 1 },
    { id: "fruit", name: "第一顆果實", note: "第 1 份作業被評分", done: st.graded >= 1 },
    { id: "star5", name: "五星園丁", note: "得到 5 顆星", done: st.fiveStars >= 1 },
    { id: "streak", name: "連續準時交齊", note: "連續 3 堂準時交齊", done: st.streak >= 3 },
    { id: "friend", name: "好鄰居", note: "送過組員小禮物", done: st.gifts >= 1 },
    { id: "chatty", name: "話匣子", note: "留言 3 次", done: st.comments >= 3 },
    { id: "all", name: "整片收成", note: "全部作業都被評分", done: st.items > 0 && st.graded >= st.items },
  ];
  return { ...w, earned: n(earned?.t), submitCoin: rules.submit, streak: st.streak, tasks, badges };
});
on("POST", "/activities/:id/tasks/:task/claim", async (c, [id, task]) => {
  const a = await access(c, id);
  needActive(a);
  if (a.teacher && !a.m) fail(403, "只有學員可以領任務獎勵");
  const t = TASKS.find((x) => x.id === task);
  if (!t) return fail(404, "沒有這個任務");
  const st = await statsOf(c.env.DB, id, c.sub);
  if (progressOf(t.id, st) < t.goal) fail(400, "任務還沒完成");
  try {
    await c.env.DB.prepare("INSERT INTO coin_ledger (id, member_id, activity_id, delta, reason, ref) VALUES (?, ?, ?, ?, ?, ?)").bind(rid(), c.sub, id, (await readCoinRules(c.env.DB)).tasks[t.id] ?? t.reward, `task:${t.id}`, id).run();
  } catch {
    fail(400, "這個獎勵已經領過了");
  }
  return wallet(c.env.DB, c.sub);
});

// ───────────── 選小屋（學員自選組別） ─────────────
async function housesOf(c: Ctx, id: string): Promise<HousesView> {
  const a = await access(c, id);
  needActive(a);
  const s = settings(a.activity);
  const rows = (await c.env.DB.prepare("SELECT g.id, g.name, (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id AND m.status = 'active') AS cnt FROM groups g WHERE g.activity_id = ? ORDER BY g.position").bind(id).all<Row>()).results;
  const mine = a.m?.groupId ?? null;
  const houses: HouseCard[] = rows.map((r) => ({ id: String(r.id), name: String(r.name), count: n(r.cnt), cap: s.groupCap, full: s.groupCap != null && n(r.cnt) >= s.groupCap, mine: r.id === mine }));
  return { mode: s.groupMode, cap: s.groupCap, canPick: s.groupMode === "self" && a.role === "student" && !mine && s.status !== "closed", myGroupId: mine, houses };
}
on("GET", "/activities/:id/houses", async (c, [id]) => housesOf(c, id));
on("POST", "/activities/:id/houses/:gid/join", async (c, [id, gid]) => {
  const v = await housesOf(c, id);
  if (v.mode !== "self") fail(400, "這份作業不是學員自選小屋");
  if (v.myGroupId) fail(400, "你已經住進小屋了，要換請找班主任");
  if (!v.canPick) fail(403, "現在不能選小屋");
  const h = v.houses.find((x) => x.id === gid);
  if (!h) return fail(404, "找不到這間小屋");
  if (h.full) fail(400, "這間小屋已經住滿了");
  // 搶最後一個床位時，用條件更新避免超過上限
  const r = await c.env.DB.prepare("UPDATE members SET group_id = ? WHERE activity_id = ? AND member_id = ? AND group_id IS NULL AND status = 'active' AND role = 'student'").bind(gid, id, c.sub).run();
  if (!(r.meta?.changes ?? 0)) fail(400, "選小屋失敗，請重新整理再試");
  if (v.cap != null) {
    const cnt = n((await c.env.DB.prepare("SELECT COUNT(*) AS n FROM members WHERE group_id = ? AND status = 'active'").bind(gid).first<Row>())?.n);
    if (cnt > v.cap) {
      await c.env.DB.prepare("UPDATE members SET group_id = NULL WHERE activity_id = ? AND member_id = ?").bind(id, c.sub).run();
      fail(400, "這間小屋剛好住滿了，請選別間");
    }
  }
  return housesOf(c, id);
});

// ───────────── 送禮提醒 ─────────────
on("GET", "/activities/:id/gifts/today", async (c, [id]) => {
  const a = await access(c, id);
  needActive(a);
  const rows = (await c.env.DB.prepare("SELECT to_member FROM gifts WHERE activity_id = ? AND from_member = ? AND day = ?").bind(id, c.sub, taipeiDay()).all<Row>()).results;
  return { sent: rows.map((r) => String(r.to_member)) };
});
on("POST", "/activities/:id/gifts", async (c, [id], req) => {
  const a = await access(c, id);
  needActive(a);
  const to = str((await body(req)).to, 128);
  if (!to || to === c.sub) fail(400, "請選一位組員");
  const gid = a.m?.groupId;
  if (!gid) fail(403, "加入小屋（分組）後才能送禮");
  const target = await c.env.DB.prepare("SELECT role, status, group_id FROM members WHERE activity_id = ? AND member_id = ?").bind(id, to).first<Row>();
  if (!target || target.status !== "active" || target.role !== "student" || target.group_id !== gid) fail(403, "只能送給同一間小屋的組員");
  try {
    await c.env.DB.prepare("INSERT INTO gifts (id, activity_id, from_member, to_member, day) VALUES (?, ?, ?, ?, ?)").bind(rid(), id, c.sub, to, taipeiDay()).run();
  } catch {
    fail(429, "今天已經送過這位組員禮物了，明天再送吧");
  }
  const who = (await names(c.env.DB, [c.sub])).get(c.sub)?.name || "組員";
  await notify(c.env.DB, [to], "🎁 收到一份小禮物", `${who} 送你一份禮物，提醒你還有作業等著收成喔。`, `/activity/${id}`);
  return { ok: true };
});

// ───────────── 花園日誌 ─────────────
async function journalOf(c: Ctx, s: Row): Promise<JournalEntry[]> {
  const see = await canSeeSubmission(c, s);
  const rows = (await c.env.DB.prepare("SELECT * FROM submission_log WHERE submission_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100").bind(s.id).all<Row>()).results;
  return rows.map((r) => ({ id: String(r.id), event: r.event as JournalEntry["event"], note: String(r.note ?? ""), points: see.hideScores ? null : num(r.points), createdAt: String(r.created_at) }));
}
on("GET", "/submissions/:id/journal", async (c, [id]) => {
  const s = await c.env.DB.prepare("SELECT * FROM submissions WHERE id = ?").bind(id).first<Row>();
  if (!s) return fail(404, "找不到這份作業");
  return journalOf(c, s);
});
on("GET", "/items/:id/journal", async (c, [id]) => {
  const s = await c.env.DB.prepare("SELECT * FROM submissions WHERE item_id = ? AND member_id = ?").bind(id, c.sub).first<Row>();
  return s ? journalOf(c, s) : [];
});

// ───────────── 小屋排行與集資包 ─────────────
on("GET", "/activities/:id/ranking", async (c, [id]): Promise<RankView> => {
  // 排行榜開放給所有登入的人看（杜杜龍 2026-12-03）：已開放（進行中／已結束）的課程，不用是成員；草稿仍只有成員與班主任
  const db = c.env.DB;
  const act = await db.prepare("SELECT * FROM activities WHERE id = ?").bind(id).first<Row>();
  if (!act) return fail(404, "找不到這份作業");
  const open = act.status === "open" || act.status === "closed";
  let a: Awaited<ReturnType<typeof access>> | null = null;
  try {
    a = await access(c, id);
    if (!open) needActive(a);
  } catch (e) {
    if (!open) throw e;
  }
  const s = settings(act);
  const groups = (await db.prepare("SELECT id, name FROM groups WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const members = (await db.prepare("SELECT member_id, group_id FROM members WHERE activity_id = ? AND role = 'student' AND status = 'active'").bind(id).all<Row>()).results;
  const totals = new Map<string, number>(
    (await db.prepare("SELECT s.member_id, COALESCE(SUM(s.points), 0) AS t FROM submissions s JOIN items i ON i.id = s.item_id WHERE s.activity_id = ? AND s.status = 'graded' AND i.in_total = 1 GROUP BY s.member_id").bind(id).all<Row>()).results.map((r) => [String(r.member_id), n(r.t)]),
  );
  // 集資包：目前這一堂（最近一個還沒截止的，沒有就最後一堂），全組每人每項都送出算集滿一格
  const lessons = (await db.prepare("SELECT id, title, due_at FROM lessons WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const fund = lessons.find((l) => l.due_at && Date.parse(String(l.due_at)) > Date.now()) ?? lessons[lessons.length - 1];
  const done = new Set<string>();
  let itemCount = 0;
  if (fund) {
    itemCount = n((await db.prepare("SELECT COUNT(*) AS n FROM items WHERE lesson_id = ? AND mode != 'onsite'").bind(fund.id).first<Row>())?.n);
    for (const r of (await db.prepare("SELECT s.member_id, s.item_id FROM submissions s JOIN items i ON i.id = s.item_id WHERE i.lesson_id = ? AND i.mode != 'onsite' AND s.submitted_at IS NOT NULL AND s.status NOT IN ('draft', 'returned')").bind(fund.id).all<Row>()).results) done.add(`${r.member_id}|${r.item_id}`);
  }
  // 個人分數是加總，整組分數是平均（杜杜龍 2026-12-02，人數不同的組才公平）；有設組別獎勵就依名次附上獎勵
  const rewards = await groupRewardsOf(db, id);
  const houses = groups.map((g) => {
    const ms = members.filter((m) => m.group_id === g.id).map((m) => String(m.member_id));
    const total = Math.round(ms.reduce((t, m) => t + (totals.get(m) ?? 0), 0) * 10) / 10;
    const score = ms.length ? Math.round((total / ms.length) * 10) / 10 : 0;
    return { id: String(g.id), name: String(g.name), total, score, members: ms.length, fundDone: ms.reduce((t, m) => t + [...done].filter((k) => k.startsWith(`${m}|`)).length, 0), fundTotal: ms.length * itemCount, rank: 0, mine: g.id === a?.m?.groupId, reward: null as PhysicalReward | null, memberIds: ms };
  });
  houses.sort((x, y) => y.score - x.score);
  houses.forEach((h, i) => {
    h.rank = i > 0 && houses[i - 1].score === h.score ? houses[i - 1].rank : i + 1;
    // 沒有成員的組不算得獎；同分並列名次拿同一份獎勵
    h.reward = h.members ? (rewards.find((r) => r.rank === h.rank)?.reward ?? null) : null;
  });
  const teacherView = !!a?.teacher;
  const nmAll = teacherView ? await names(db, houses.filter((h) => h.reward).flatMap((h) => h.memberIds)) : null;
  // 只公開前 30%（至少 1 名；同分並列到邊界時一起公開）；自己的組永遠看得到；班主任看全部（杜杜龍 2026-12-03）
  const cut = Math.max(1, Math.ceil(houses.length * 0.3));
  const edgeRank = houses[cut - 1]?.rank ?? 0;
  const shown = houses.filter((h, i) => teacherView || i < cut || h.rank <= edgeRank || h.mine);
  let hidden = houses.length - shown.length;
  const houseOut = shown.map(({ memberIds, ...h }) => (nmAll && h.reward ? { ...h, memberNames: memberIds.map((m) => nmAll.get(m)?.name || "學員") } : h));
  // 有分組就只比小屋；沒有分組才公開個人排行（杜杜龍 2026-12-03），同樣只公開前 30%
  let personal: RankView["personal"] = null;
  if (!groups.length) {
    const list = members.map((m) => ({ id: String(m.member_id), total: totals.get(String(m.member_id)) ?? 0 })).sort((x, y) => y.total - x.total);
    let last = 0;
    const ranked = list.map((x, i) => ({ ...x, rank: i > 0 && list[i - 1].total === x.total ? last : (last = i + 1) }));
    const pcut = Math.max(1, Math.ceil(list.length * 0.3));
    const pedge = ranked[pcut - 1]?.rank ?? 0;
    const pshown = ranked.filter((x, i) => teacherView || i < pcut || x.rank <= pedge || x.id === c.sub);
    hidden += ranked.length - pshown.length;
    const nm = await names(db, pshown.map((x) => x.id));
    personal = pshown.map((x) => ({ name: nm.get(x.id)?.name || "學員", total: Math.round(x.total * 10) / 10, rank: x.rank, mine: x.id === c.sub }));
  }
  return { groupRewards: rewards, houses: houseOut, fundLesson: fund ? String(fund.title) : null, personal, hidden };
});

// ───────────── 班主任端：成績總表 ─────────────
on("GET", "/activities/:id/scoreboard", async (c, [id]): Promise<ScoreboardView> => {
  const a = await access(c, id);
  needTeacher(a);
  const db = c.env.DB;
  const lessons = (await db.prepare("SELECT l.id, l.title, (SELECT COUNT(*) FROM items i WHERE i.lesson_id = l.id AND i.mode != 'onsite') AS n FROM lessons l WHERE l.activity_id = ? ORDER BY l.position").bind(id).all<Row>()).results;
  const members = (await db.prepare("SELECT m.member_id, g.name AS gname FROM members m LEFT JOIN groups g ON g.id = m.group_id WHERE m.activity_id = ? AND m.role = 'student' AND m.status = 'active'").bind(id).all<Row>()).results;
  const subs = (await db.prepare("SELECT s.member_id, i.lesson_id, s.status, s.points, s.late, i.in_total FROM submissions s JOIN items i ON i.id = s.item_id WHERE s.activity_id = ?").bind(id).all<Row>()).results;
  const nm = await names(db, members.map((m) => String(m.member_id)));
  const lessonIdx = new Map(lessons.map((l, i) => [String(l.id), i]));
  const rows = members.map((m) => {
    const mine = subs.filter((s) => s.member_id === m.member_id);
    const per = lessons.map(() => ({ done: 0, graded: 0 }));
    let total = 0;
    let late = 0;
    let waiting = 0;
    let returned = 0;
    for (const s of mine) {
      const li = lessonIdx.get(String(s.lesson_id));
      const st = String(s.status);
      if (li != null && (st === "submitted" || st === "leader_ok" || st === "graded")) per[li].done++;
      if (li != null && st === "graded") per[li].graded++;
      if (st === "graded" && n(s.in_total)) total += n(s.points);
      if (st === "submitted" || st === "leader_ok") waiting++;
      if (st === "returned") returned++;
      if (n(s.late) && st !== "draft") late++;
    }
    return { memberId: String(m.member_id), name: nm.get(String(m.member_id))?.name || "學員", groupName: m.gname ? String(m.gname) : null, total: Math.round(total * 10) / 10, late, waiting, returned, lessons: per };
  });
  rows.sort((x, y) => y.total - x.total || x.name.localeCompare(y.name, "zh-Hant"));
  return { lessons: lessons.map((l) => ({ id: String(l.id), title: String(l.title), itemCount: n(l.n) })), rows };
});

on("GET", "/activities/:id/members/:mid/records", async (c, [id, mid]): Promise<StudentRecords> => {
  const a = await access(c, id);
  needTeacher(a);
  const db = c.env.DB;
  const m = await db.prepare("SELECT m.member_id, g.name AS gname FROM members m LEFT JOIN groups g ON g.id = m.group_id WHERE m.activity_id = ? AND m.member_id = ? AND m.role = 'student'").bind(id, mid).first<Row>();
  if (!m) fail(404, "找不到這位學員");
  const items = (await db.prepare("SELECT i.id, i.name, l.title AS lt FROM items i JOIN lessons l ON l.id = i.lesson_id WHERE i.activity_id = ? ORDER BY l.position, i.position").bind(id).all<Row>()).results;
  const subs = new Map((await db.prepare("SELECT id, item_id, status, points, late, submitted_at FROM submissions WHERE activity_id = ? AND member_id = ?").bind(id, mid).all<Row>()).results.map((r) => [String(r.item_id), r]));
  const nm = await names(db, [mid]);
  let total = 0;
  const rows = items.map((it) => {
    const s = subs.get(String(it.id));
    const status = (s ? String(s.status) : "none") as StudentRecords["rows"][number]["status"];
    if (s && status === "graded") total += n(s.points);
    return { lessonTitle: String(it.lt), itemId: String(it.id), itemName: String(it.name), submissionId: s ? String(s.id) : null, status, points: s && s.points != null ? n(s.points) : null, late: !!(s && n(s.late)), submittedAt: s?.submitted_at ? String(s.submitted_at) : null };
  });
  return { memberId: mid, name: nm.get(mid)?.name || "學員", groupName: m!.gname ? String(m!.gname) : null, total: Math.round(total * 10) / 10, rows };
});

// ───────────── 優秀作品（原展覽館）─────────────
on("GET", "/activities/:id/showcase", async (c, [id]): Promise<ShowcaseEntry[]> => {
  const a = await access(c, id);
  needActive(a);
  const rows = (await c.env.DB.prepare(
    "SELECT sc.submission_id, s.member_id, i.name AS item_name, l.title AS lesson_title, (SELECT COUNT(*) FROM files f WHERE f.submission_id = s.id) AS files FROM showcase sc JOIN submissions s ON s.id = sc.submission_id JOIN items i ON i.id = s.item_id JOIN lessons l ON l.id = i.lesson_id WHERE sc.activity_id = ? ORDER BY sc.created_at DESC LIMIT 100",
  ).bind(id).all<Row>()).results;
  const nm = await names(c.env.DB, rows.map((r) => String(r.member_id)));
  return rows.map((r) => ({ submissionId: String(r.submission_id), name: nm.get(String(r.member_id))?.name || "學員", itemName: String(r.item_name), lessonTitle: String(r.lesson_title), files: n(r.files), picked: true }));
});
on("POST", "/submissions/:id/showcase", async (c, [id], req) => {
  const s = await c.env.DB.prepare("SELECT * FROM submissions WHERE id = ?").bind(id).first<Row>();
  if (!s) return fail(404, "找不到這份作業");
  const a = await access(c, String(s.activity_id));
  needTeacher(a);
  const want = (await body(req)).on !== false;
  if (want) {
    if (s.status === "draft") fail(400, "還沒送出的作業不能展出");
    await c.env.DB.prepare("INSERT INTO showcase (submission_id, activity_id, picked_by) VALUES (?, ?, ?) ON CONFLICT(submission_id) DO NOTHING").bind(id, s.activity_id, c.sub).run();
    await notify(c.env.DB, [String(s.member_id)], "🏆 你的作品被標為優秀作品", "班主任把你的作品標為優秀作品，後花園裡你的花園會出現金星。", `/activity/${s.activity_id}`);
  } else await c.env.DB.prepare("DELETE FROM showcase WHERE submission_id = ?").bind(id).run();
  return { ok: true, on: want };
});
on("GET", "/submissions/:id/showcase", async (c, [id]) => {
  const s = await c.env.DB.prepare("SELECT activity_id FROM submissions WHERE id = ?").bind(id).first<Row>();
  if (!s) return fail(404, "找不到這份作業");
  needTeacher(await access(c, String(s.activity_id)));
  return { on: !!(await c.env.DB.prepare("SELECT 1 FROM showcase WHERE submission_id = ?").bind(id).first()) };
});

// ───────────── 豐收證書 ─────────────
on("GET", "/activities/:id/certificate", async (c, [id]): Promise<Certificate> => {
  const a = await access(c, id);
  needActive(a);
  const db = c.env.DB;
  const st = await statsOf(db, id, c.sub);
  const closed = a.activity.status === "closed";
  const allDone = st.items > 0 && st.graded >= st.items;
  const earnedCoins = n((await db.prepare("SELECT COALESCE(SUM(delta), 0) AS t FROM coin_ledger WHERE member_id = ? AND activity_id = ? AND delta > 0").bind(c.sub, id).first<Row>())?.t);
  const g = a.m?.groupId ? await db.prepare("SELECT name FROM groups WHERE id = ?").bind(a.m.groupId).first<Row>() : null;
  const me = (await names(db, [c.sub])).get(c.sub);
  const eligible = a.role === "student" && (closed || allDone);
  return {
    eligible,
    reason: eligible ? "" : a.role !== "student" ? "證書是頒給學員的" : "作業結束，或全部作業都被評分後就能領證書",
    name: me?.name || "學員",
    title: String(a.activity.title),
    // 課程結束的個人總成績＝這門課程獲得的金幣（杜杜龍 2026-12-03）
    total: earnedCoins,
    houseName: g ? String(g.name) : null,
    issuedOn: taipeiDay(),
  };
});
