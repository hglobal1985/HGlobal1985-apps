/** 示範資料專用（正式站沒有）：幾個聊天室、一次總部群發、官方 LINE 存好的連結，讓聊天畫面有東西可以看。 */
import type { ExecutionContext } from "../src/shared.ts";
import { HQ_ID, HQ_NAME, iso } from "../src/shared.ts";
import { setRows } from "../src/domains/chat/post.ts";
import { room } from "../src/domains/chat/reach.ts";
import type { NewMsg, Sent } from "../src/domains/chat/room.ts";
import { openConv } from "../src/domains/chat/talk.ts";
import type { Deps } from "../src/kernel/base.ts";
import { st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { Job } from "../src/kernel/jobs.ts";

type Line = [who: 0 | 1, minutesAgo: number, what: string | Partial<NewMsg>, reply?: number];
const CENTER = "@center:u1";
const TALKS: { a: string; b: string; /** 兩邊各讀到第幾則。 */ read: [number, number]; lines: Line[] }[] = [
  {
    a: "president", b: "partner", read: [14, 12],
    lines: [
      [0, 60 * 50, "示範：下週四的新人第一課，你可以幫忙帶兩位新朋友嗎？"],
      [1, 60 * 49, "可以，我帶新人範例和朋友範例一起去"],
      [0, 60 * 49 - 2, "太好了，地點在示範一中心 3 樓"],
      [0, 60 * 26, "課程網址先給你，可以先轉給他們\nhttps://learn.hglobal1985.com/013/1"],
      [1, 60 * 26 - 3, "收到，我現在就傳"],
      [1, 60 * 25, "請問需要帶筆和筆記本嗎？"],
      [0, 60 * 25 - 1, "帶筆就好，講義現場會發", 6],
      [1, 60 * 24, { kind: "contact", body: "新人範例", ref: "newbie" }],
      [1, 60 * 24 - 1, "這位是新人範例，請會長多照顧"],
      [0, 60 * 5, "沒問題"],
      [0, 60 * 5 - 1, "傳錯了"],
      [1, 60 * 4, "示範：這是一段比較長的訊息，用來看看長的內容在手機上會怎麼換行。第一點，當天請提早十分鐘到；第二點，停車可以停在大樓地下室；第三點，結束後大家一起合照。"],
      [0, 22, "明天晚上七點，記得提醒大家喔"],
      [0, 21, "對了，請你們先把水和杯子準備好"],
    ],
  },
  { a: "partner", b: "newbie", read: [3, 3], lines: [[0, 60 * 30, "第一堂課看完了嗎？"], [1, 60 * 28, "看完了！我對營養早餐那一段很有興趣"], [0, 60 * 28 - 1, "很棒，週末一起做"]] },
  { a: "partner2", b: "partner", read: [1, 0], lines: [[0, 60 * 9, "晚上我會晚一點到"]] },
  { a: "sound", b: "partner", read: [2, 2], lines: [[1, 60 * 72, "麥克風今天有雜音，可以幫忙看一下嗎"], [0, 60 * 71, "好，我提早過去檢查"]] },
  { a: "partner", b: HQ_ID, read: [2, 2], lines: [[0, 60 * 100, "請問徽章什麼時候會出現？"], [1, 60 * 98, "看完一堂課，當天晚上就會出現在「我的」裡"]] },
  { a: "consumer", b: HQ_ID, read: [1, 0], lines: [[0, 35, "我想報名示範課程，可是找不到按鈕"]] },
  { a: "partner", b: CENTER, read: [1, 0], lines: [[1, 60 * 5, "週六早上九點中心大掃除，歡迎一起來"], [0, 60 * 4, "我會到，需要帶抹布嗎？"]] },
];

export async function demoChat(env: Env, deps: Deps, exec: ExecutionContext): Promise<void> {
  const b = new Job(env, exec, deps, "demo", 1, 5);
  const ago = (min: number) => iso(Date.now() - min * 60_000);
  const name = async (id: string) => (id === HQ_ID ? HQ_NAME : id === CENTER ? "示範一中心" : ((await b.roster.card(id))?.name ?? ""));
  for (const id of ["partner", "president", "newbie", "partner2", "sound", "consumer", "secretary"]) await write(b.chat, [st(b.chat, "INSERT OR IGNORE INTO chat_people (sub, name, code, seen_at) VALUES (?, ?, ?, ?)", id, await name(id), `DEMO${id.slice(0, 6).toUpperCase().padEnd(6, "2")}`, ago(600))]);
  await write(b.chat, [["partner", "outsider"], ["outsider", "partner"]].map(([x, y]) => st(b.chat, "INSERT INTO chat_friends (sub, friend_sub, at) VALUES (?, ?, ?)", x!, y!, ago(60 * 40))));
  for (const t of TALKS) {
    const conv = await openConv(b, { id: t.a, center: null }, t.b, true);
    const names = { [t.a]: await name(t.a), [t.b]: await name(t.b) };
    let last: Sent | null = null;
    for (const [who, min, what, reply] of t.lines) {
      const sub = who ? t.b : t.a;
      last = await room<Sent>(b, conv, "send", { sub, at: ago(min), msgs: [typeof what === "string" ? { kind: "text", body: what } : what], reply: reply ?? null, names, meta: sub === HQ_ID ? { by: "secretary", name: "祕書範例" } : sub === CENTER ? { by: "sound", name: "音控範例" } : {} });
    }
    if (t.a === "president") await room(b, conv, "recall", { sub: "president", seq: 11, at: ago(299) });
    const unread: Record<string, number> = {};
    for (const [i, who] of [t.a, t.b].entries()) unread[who] = (await room<{ left: number }>(b, conv, "read", { sub: who, seq: t.read[i]! })).left;
    await setRows(b, conv, { id: t.a }, t.b, last!.msgs.at(-1)!, unread);
    for (const [i, who] of [t.a, t.b].entries()) await write(b.chat, [st(b.chat, "UPDATE chat_members SET read_seq = ? WHERE sub = ? AND conv_id = ?", t.read[i]!, who, conv)]);
  }
  await write(b.chat, [
    st(b.chat, "INSERT INTO chat_broadcasts (by_sub, sender, parts_json, everyone, state, rev, total, created_at, send_at, live_at) VALUES ('secretary', ?, ?, 1, 'live', 1, 10, ?3, ?3, ?3)", HQ_ID, JSON.stringify([{ kind: "text", body: "示範廣播：下個月的課表已經放上來了，點「找課」就看得到。", p: 0 }]), ago(60 * 3)),
    ...["示範：存好了，點這裡打開 https://learn.hglobal1985.com/channel", "示範：這部影片存好了 https://learn.hglobal1985.com/me/space"].map((x, i) => st(b.chat, "INSERT INTO chat_line_log (line_user_id, dir, body, at) VALUES ('Udemo1', 'out', ?, ?)", x, ago(200 - i * 30))),
  ]);
  await demoNotices(b);
  await write(b.db, [st(b.db, "INSERT OR IGNORE INTO line_binds (line_id, member_id, created_at) VALUES ('Udemo1', 'partner', ?)", ago(9999))]);
}
/** 幾則通知：新的、看過的、留言的、併了好幾次的。 */
async function demoNotices(b: Job): Promise<void> {
  const list: [min: number, type: string, title: string, body: string, link: string, read?: boolean, n?: number][] = [
    [6, "comment", "陳示範回覆了你的留言", "示範：我也覺得第三段最實用", "/night/2026"],
    [48, "order", "報名成功：示範課程", "課程已經開通，現在就可以開始看。", "/night/2026"],
    [60 * 7, "badge", "示範：第一堂課", "完成第一個教材", "/me", false, 3],
    [60 * 26, "course_update", "示範課程有新的影片", "新增「開場前的準備」", "/night/2026", true, 2],
    [60 * 27, "sub_new", "新人範例訂閱了你的頻道", "", "/people/newbie", true],
    [60 * 50, "comment", "會長範例在留言提到你", "示範：@林示範 這一段可以分享給大家", "/night/2026", true],
    [60 * 24 * 9, "apply", "獎銜申請通過", "你的獎銜已更新為「白金」", "/me", true],
  ];
  await write(b.db, list.map(([min, type, title, body, link, read, n], i) => {
    const at = iso(Date.now() - min * 60_000);
    return st(b.db, "INSERT INTO notices (id, member_id, type, title, body, link, read_at, created_at, n, push_state) VALUES (?, 'partner', ?, ?, ?, ?, ?, ?, ?, 'done')", `demo-n${i}`, type, title, body, link, read ? at : null, at, n ?? 1);
  }));
  // 兩台裝置（一台很久沒開）、兩筆發送紀錄：給「通知設定」「發送紀錄」看。鑰匙是假的，本機不會真的送。
  const phone = (id: string, ua: string, ok: string | null, fails: number) =>
    st(b.db, "INSERT INTO push_devices (endpoint, id, member_id, p256dh, auth, ua, fails, ok_at, created_at) VALUES (?, ?, 'partner', '', '', ?, ?, ?, ?)", `https://push.example/${id}`, id, ua, fails, ok, iso(Date.now() - 40 * 86_400_000));
  await write(b.db, [
    phone("demo-phone-1", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari", iso(Date.now() - 3 * 3_600_000), 0),
    phone("demo-phone-2", "Mozilla/5.0 (Windows NT 10.0) Chrome/130", iso(Date.now() - 30 * 86_400_000), 5),
    ...[["demo-s1", "新課程上架：示範課程", "/night/2026", 28, 0, 90], ["demo-s2", "示範一中心 12 月課表", "/center/示範一中心", 46, 2, 60 * 30]].map(([id, title, link, sent, more, min]) =>
      st(b.db, "INSERT INTO notice_sends (id, by_id, title, link, sent, more, at) VALUES (?, 'partner', ?, ?, ?, ?, ?)", id!, title!, link!, sent!, more!, iso(Date.now() - Number(min) * 60_000))),
  ]);
}
