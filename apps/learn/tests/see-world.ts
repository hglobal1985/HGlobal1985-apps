/**
 * 「誰看得到」護欄用的世界：每一種看不到的內容、每一種個人資料都放一份，裡面寫記號字。
 * 測試用每一種身分把每一個讀的網址打一遍，不該出現的記號字出現了＝有地方漏出來（tests/see.test.ts）。
 */
import { generateKeyPairSync } from "node:crypto";
import { FAKE_CARDS } from "../../../packages/member-kit/src/fake.ts";
import type { Card } from "../../../packages/member-kit/src/index.ts";
import { courseRows } from "../dev/seed.ts";
import { sha256 } from "../src/kernel/http.ts";
import { Job } from "../src/kernel/jobs.ts";
import { fillNear } from "../src/domains/find/near.ts";
import { makeBackup } from "../src/domains/ops/backup/make.ts";
import { fillPages } from "../src/domains/previews/find.ts";
import { fillFind } from "../src/domains/speech/find.ts";
import { start as chat } from "./chat-world.ts";
import type { WorldOptions } from "./world.ts";

/** draft 草稿、gone 封存、team 只開放給事業經營者、hid 三種身分都排除、link 私密連結（要登入）、rank 鑽石以上、pay 要報名的線上課。 */
export const KINDS = ["draft", "gone", "team", "hid", "link", "rank", "pay"] as const;
export type Kind = (typeof KINDS)[number];
/** 外面的字：標題、章節、教材名稱、上台的人、檔名。看得到這堂課（鎖著也算）的人才可以看到。 */
export const out = (what: string, k: Kind): string => `記號外${what}${k}`;
/** 裡面的字：逐字稿、重點、測驗、留言、問答、文件裡的字、網址、檔案的鑰匙。打得開的人才可以看到。 */
export const inn = (what: string, k: Kind): string => `記號內${what}${k}`;
/** 教材的留言：鎖獎銜、要報名的，短影音看得到，留言也看得到；沒有開放給他的身分就不行。 */
export const talk = (k: Kind): string => `記號中留言${k}`;
/** 檔案、影片、連結網址裡的那一段（當作打得開的人才有的內容）。 */
export const secret = (k: Kind): string => `innerSecret${k}0000000000`;
/** YouTube 影片編號：11 個字。公開縮圖的網址裡本來就有。 */
export const ytOf = (k: Kind): string => `zz${k}Secret`.padEnd(11, "0").slice(0, 11);

/** 主人：第三中心的夥伴，每一種私人的東西都有一份。 */
export const HOLDER = "holder";
/** 他的名片編號：個人頁和檔案分享網址的第一段。 */
export const HOLDER_CODE = "TW2000001";
export const PRIVATE = {
  file: "記號私檔", text: "記號私文", folder: "記號私夾", chat: "記號私聊", notice: "記號私知", term: "記號私詞", say: "記號私錄音", draft: "記號私草稿", recipe: "記號私食譜",
} as const;
/** 備份的編號、只能用一次的邀請、沒人在用的檔案（一般的、會員自己刪掉的）。 */
export const BACKUP = "2026-12-24";
export const INVITE = "see-helper-invite-token";
export const LOOSE = { hq: "blob/see/loose.bin", own: "blob/see/own-private.bin" } as const;
/** 誰都不可以看到的：LINE 編號、推播網址、憑證、網路位址。 */
export const NEVER = { line: "Unever0line0id", push: "never-push-endpoint", token: "never-token", net: "never-net-hash", ip: "203.0.113.77", mail: "never-mail-token", phone: "0912345678", email: "never@example.com" } as const;

const AT = "2026-12-01T02:00:00.000Z";
/** 每一種放在哪個系列：三種身分都看得到的系列；team 放只有事業經營者看得到的。 */
const SERIES: Record<Kind, string> = { draft: "s-good", gone: "s-good", team: "s-night", hid: "s-good", link: "s-good", rank: "s-good", pay: "s-good" };
const ROW: Record<Kind, Record<string, string | number>> = {
  draft: { status: "draft" }, gone: { status: "archived" }, team: {}, hid: {}, link: { scope: "link_login" }, rank: { min_rank: "Diamond" },
  pay: { price_twd: 800, starts_on: "2027-03-01", ends_on: "2027-03-01", online: 1, location: `https://meet.example/${secret("pay")}`, pay_note: inn("匯款", "pay") },
};

export function cards(): Card[] {
  const list = FAKE_CARDS.map((c) => structuredClone(c));
  const like = (id: string, code: string, more: Partial<Card>): Card => ({ ...structuredClone(list.find((c) => c.id === "newbie")!), id, code, ...more });
  list.push(like(HOLDER, HOLDER_CODE, { name: "主人範例", center: { id: "u3", name: "示範三中心" } }));
  list.push(like("editor", "TW2000002", { name: "小編範例", center: { id: "u1", name: "示範一中心" } }));
  return list;
}

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const KEYS = { MEDIA_URL_SECRET: "test-media-secret", MUX_SIGNING_KEY_ID: "see", MUX_SIGNING_PRIVATE_KEY: Buffer.from(privateKey).toString("base64") };
/**
 * 假的 AI。照意思找：每一句都當成一樣像，所以每一筆都會被找出來，剩下的只靠「誰看得到」擋。
 * 問問題：把讀到的全部原樣唸回來，給它看了不該看的就會出現在回答裡。
 */
const AI = {
  run: async (_: string, input: { text?: string[]; messages?: { content: string }[] }) =>
    input.messages ? { response: input.messages.at(-1)!.content, usage: { prompt_tokens: 1, completion_tokens: 1 } } : { data: (input.text ?? []).map(() => [1, 1, 1]) },
};
/** 假的 YouTube：一份播放清單，裡面是每一種看不到的課都用到的那一支影片。 */
const YT = {
  playlistItems: () => ({ items: KINDS.map((k) => ({ contentDetails: { videoId: ytOf(k) } })) }),
  playlists: () => ({ items: [{ snippet: { title: "範例播放清單" } }] }),
  videos: (ids: string) => ({ items: ids.split(",").map((id) => ({ id, snippet: { title: "範例影片", publishedAt: AT }, contentDetails: { duration: "PT15M" }, status: { embeddable: true }, player: { embedWidth: "1280", embedHeight: "720" } })) }),
};
/** 會員中心會回答的：只有自己的裝置清單、個人頁、邀請碼。 */
const ID = { "session/list": () => ({ list: [] }), "card/page": () => ({ name: "主人範例" }), "card/invite": () => ({ ok: true, name: "林示範" }) };

export async function seeWorld(more: WorldOptions = {}) {
  const w = await chat({ id: ID, ...more, roster: { cards: cards(), uplines: { newbie: "partner", partner: "president", partner2: "partner", [HOLDER]: "reviewer" } }, env: { ...KEYS, AI, YOUTUBE_API_KEY: "test", ...more.env } as never });
  w.o.on((c) => (c.url.hostname === "www.googleapis.com" ? Response.json(YT[c.url.pathname.split("/").at(-1) as keyof typeof YT](c.url.searchParams.get("id") ?? "")) : null));
  w.o.on((c) => (c.url.hostname === "files.example.com" ? new Response('<title>公開文件</title><a href="/a.pdf">年度報告.pdf</a>', { headers: { "content-type": "text/html" } }) : null));
  const db = w.env.DB;
  const run = (sql: string, ...v: unknown[]) => void db.raw.prepare(sql).run(...(v as never[]));
  const put = (table: string, r: Record<string, unknown>) => run(`INSERT OR REPLACE INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`, ...Object.values(r));

  for (const [i, k] of KINDS.entries()) {
    const [s, person] = [secret(k), `q-${k}`];
    run("INSERT INTO people (id, name, code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", person, out("人", k), `speaker9${i}`, AT, AT);
    run("INSERT INTO person_names (key, person_id, name) VALUES (?, ?, ?)", out("人", k), person, out("人", k));
    run("INSERT INTO slugs (slug, kind, target_id, created_at) VALUES (?, 'person', ?, ?)", `speaker9${i}`, person, AT);
    put("person_photos", { id: `pf-${k}`, person_id: person, cover_key: `cover/people/outer-face-${k}.jpg`, updated_at: AT });
    await w.env.MEDIA.put(`cover/people/outer-face-${k}.jpg`, new Uint8Array([1])); // 不公開的照片也走同一支網址拿
    await db.batch(
      courseRows(db, {
        id: `x-${k}`, no: 900 + i, title: out("題", k), kind: k === "pay" ? "course" : "list", series: SERIES[k], host: { unit: "u3", name: "示範三中心" }, url: `x${i}`, cats: ["示範分類"],
        row: { about: out("介", k), invite_code: s, edm_key: `edm/x-${k}/outer-edm-${k}.jpg`, ...ROW[k] },
        blocks: [{ id: `k-${k}`, title: out("章", k) }],
        lessons: [
          { id: `m-${k}-v`, block: `k-${k}`, title: out("材", k), media: `yt:${ytOf(k)}`, seconds: 900, ratio: 16 / 9, who: [person], row: { happened_on: "2026-12-05", is_topic: 1, ai_sec: 30 } },
          { id: `m-${k}-s`, block: `k-${k}`, title: out("短", k), media: `mux:${s}`, seconds: 50, ratio: 9 / 16, who: [person], row: { is_short: 1 } },
          { id: `m-${k}-f`, block: `k-${k}`, title: out("講義", k), media: null, file: { name: `${out("檔", k)}.pdf`, type: "pdf", key: `file/see/${s}.pdf` } },
          { id: `m-${k}-u`, block: `k-${k}`, title: out("會議", k), media: null, file: { name: out("連結", k), type: "link", url: `https://meet.example/${s}` } },
          { id: `m-${k}-a`, block: `k-${k}`, title: out("聲音", k), media: `r2:audio/see/${s}.mp3`, seconds: 300, who: [person] },
        ],
      }),
    );
    run("UPDATE attachments SET hash = ?, content_type = 'application/pdf' WHERE id = ?", `hash-${k}`, `f-m-${k}-f`);
    put("blobs", { hash: `hash-${k}`, key: `file/see/${s}.pdf`, bytes: 120_000, type: "application/pdf", by_id: "super", created_at: AT });
    put("previews", { hash: `hash-${k}`, ext: "pdf", cover: 1, text: 1, pages: 1, at: AT });
    put("preview_pages", { hash: `hash-${k}`, page: 1, text: inn("文件", k), find_id: 0 });
    for (const src of [`yt:${ytOf(k)}`, `mux:${s}`]) {
      put("transcripts", { src, state: "done", lane: "batch", parts: 15, have_json: "[[0,14]]", summary: inn("摘要", k), sum_at: AT, created_at: AT, updated_at: AT, done_at: AT });
      put("transcript_parts", { src, part: 0, lines_json: JSON.stringify([[1, 4, inn("字幕", k)], [40, 44, inn("後面", k)]]), find_id: 0 });
    }
    put("trims", { lesson_id: `m-${k}-v`, src: `yt:${ytOf(k)}`, state: "draft", from_sec: 40, to_sec: 800, from_found: "found", to_found: "found", from_why: inn("切頭", k), to_why: inn("切尾", k), at: AT });
    for (const id of ["v", "s"]) {
      const play = `m-${k}-${id}`;
      put("lesson_cards", { play_id: play, state: "done", points_json: JSON.stringify([{ title: inn("重點", k), text: inn("重點", k), sec: 2 }]), quiz_json: JSON.stringify([{ q: inn("測驗", k), options: ["甲", "乙", "丙"], right: 0, why: inn("測驗", k), sec: 2 }]), by_id: "super", at: AT });
      put("comments", { id: `cm-${play}`, kind: "play", target_id: play, course_id: `x-${k}`, lesson_id: play, member_id: "super", body: talk(k), net_hash: NEVER.net, created_at: AT });
      put("play_words", { play_id: play, word: inn("金句", k), src: "ai", pos: 0, quote: inn("金句", k), sec: 2, at: AT });
      for (const m of ["partner", "consumer"]) put("likes", { kind: "play", target_id: play, member_id: m, at: AT });
    }
    put("comments", { id: `cc-${k}`, kind: "course", target_id: `x-${k}`, course_id: `x-${k}`, member_id: "super", body: inn("留言", k), created_at: AT });
    for (const [kind, id] of [["lesson", `m-${k}-v`], ["course", `x-${k}`], ["person", person], ["person", "p1"]] as const)
      put("asks", { id: `as-${kind}-${id}-${k}`, kind, target_id: id, member_id: "super", question: inn("問題", k), state: "done", answer: inn("回答", k), cites_json: JSON.stringify([{ lesson: `m-${k}-v`, sec: 1, doc: null, text: inn("出處", k) }]), uses_json: JSON.stringify([`m-${k}-v`]), at: AT, done_at: AT });
    put("photos", { id: `ph-${k}`, kind: "block", target_id: `k-${k}`, use: "photo", pos: 0, file_key: `album/k-${k}/${s}.jpg`, width: 10, height: 10, bytes: 1, info_json: "{}", by_id: "super", created_at: AT });
    put("image_texts", { image: `edm/x-${k}/outer-edm-${k}.jpg`, kind: "poster", state: "done", text: out("海報字", k), at: AT });
    for (const [kind, id, txt] of [["course", `x-${k}`, "題"], ["intro", `x-${k}`, "介"], ["lesson", `m-${k}-v`, "材"], ["section", `k-${k}`, "章"], ["edm", `c-x-${k}-edm`, "海報字"], ["photo", `ph-${k}`, "相片"]] as const) put("search_vecs", { kind, id, txt: out(txt, k), vec: btoa("\x7f\x01\x01") });
    // 每個人以前都看過、收過：後來看不到的，學習紀錄、我的收藏裡也不可以露出來。封存的不放（看過的人照看是規則）。
    for (const m of ["partner", "consumer", "outsider", "newbie"]) {
      if (k !== "gone") w.env.WATCH.raw.prepare("INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, first_at, last_at) VALUES (?, ?, ?, ?, '', 40, 100, 300, ?, ?)").run(m, `m-${k}-v`, `m-${k}-v`, `x-${k}`, AT, `2026-12-2${i}T00:00:00.000Z`);
      put("lists", { id: `li-${m}`, member_id: m, title: `${m} 的清單`, slug: "go", created_at: AT, updated_at: AT });
      for (const [kind, ref] of [["course", `x-${k}`], ["lesson", `m-${k}-v`], ["block", `k-${k}`]] as const) put("list_items", { id: `it-${m}-${kind}-${k}`, list_id: `li-${m}`, kind, ref, pos: i, at: AT });
      put("follows", { member_id: m, kind: "course", target_id: `x-${k}`, at: AT });
    }
    put("member_picks", { member_id: HOLDER, kind: "course", ref: `x-${k}`, pos: i, at: AT });
  }
  // 連結區塊：大家都看得到的清單，連到每一種看不到的章節。
  // 地點設定成「不公開」：只有可以編這張卡的人看得到。
  await db.batch(courseRows(db, { id: "x-mix", no: 990, title: "大家都看得到的清單", kind: "list", series: "s-good", url: "mix", row: { location: inn("地點", "hid"), no_location: 1 }, blocks: KINDS.map((k) => ({ id: `mix-${k}`, title: `連到${k}`, link: `k-${k}` })), lessons: [] }));
  // 還沒上架的卡，用連結區塊放了別張卡的章節：從那張卡打開的說法不算。
  await db.batch(courseRows(db, { id: "x-wip", no: 991, title: out("題", "draft"), kind: "list", series: "s-good", url: "wip", row: { status: "draft" }, blocks: [{ id: "wip-1", title: out("章", "draft"), link: "k-team" }], lessons: [] }));
  const settings = JSON.parse(w.one<{ v: string }>("SELECT value_json AS v FROM settings WHERE key = 'audience'").v) as Record<string, { deny?: string[] }>;
  for (const kind of ["partner", "consumer", "outsider"]) settings[kind]!.deny = ["course:x-hid"];
  run("UPDATE settings SET value_json = ? WHERE key = 'audience'", JSON.stringify(settings));
  put("course_editors", { unit_id: "u1", member_id: "editor", can_create: 1, can_edit_others: 1, can_delete_others: 1, by_id: "super", created_at: AT, updated_at: AT });

  // ── 主人的私人東西 ──
  const lock = (id: string, level: string, name: string, more2: Record<string, unknown> = {}) =>
    put("locker_files", { id, owner_id: HOLDER, folder_id: "", kind: "file", name, file_key: `locker/${HOLDER}/${id}.pdf`, hash: `hash-${id}`, mime: "application/pdf", bytes: 100, level, code: `2026-${id}`, by_id: HOLDER, source: "upload", created_at: AT, updated_at: AT, ...more2 });
  put("locker_folders", { id: "fo-private", owner_id: HOLDER, parent_id: "", name: PRIVATE.folder, level: "private", by_id: HOLDER, created_at: AT });
  for (const [id, level] of [["lk1", "private"], ["lk2", "custom"]] as const) {
    lock(id, level, `${PRIVATE.file}${id}.pdf`);
    put("blobs", { hash: `hash-${id}`, key: `locker/${HOLDER}/${id}.pdf`, bytes: 100, type: "application/pdf", by_id: HOLDER, created_at: AT });
    const made = id === "lk1" ? { cover: -2, text: -2, cover_why: "做不成", text_why: "做不成" } : { cover: 1, text: 1 };
    put("previews", { hash: `hash-${id}`, ext: "pdf", pages: 1, at: AT, ...made });
    put("preview_pages", { hash: `hash-${id}`, page: 1, text: PRIVATE.text, find_id: 0 });
  }
  for (const [id, kind] of [["lkv", "video"], ["lka", "audio"]] as const) {
    lock(id, "private", `${PRIVATE.file}${id}.mp4`, { kind, mime: kind === "video" ? "video/mp4" : "audio/mpeg", seconds: 60 });
    put("transcripts", { src: `r2:locker/${HOLDER}/${id}.pdf`, state: kind === "video" ? "done" : "failed", lane: "file", parts: 1, have_json: "[[0,0]]", summary: PRIVATE.say, sum_at: AT, created_at: AT, updated_at: new Date().toISOString(), done_at: AT });
    put("transcript_parts", { src: `r2:locker/${HOLDER}/${id}.pdf`, part: 0, lines_json: JSON.stringify([[1, 4, PRIVATE.say]]), raw_json: JSON.stringify([[1, 4, `${PRIVATE.say}原稿`]]), edited_at: AT, find_id: 0 });
    put("transcript_files", { file_id: id, src: `r2:locker/${HOLDER}/${id}.pdf`, owner_id: HOLDER, shown: 1, created_at: AT });
    for (const [n, state] of [["1", "auto"], ["2", "wait"]] as const) put("transcript_fixes", { id: `fx-${id}-${n}`, src: `r2:locker/${HOLDER}/${id}.pdf`, part: 0, from_sec: 1, to_sec: 4, kind: state === "auto" ? "owner" : "member", state, before: PRIVATE.say, after: `${PRIVATE.say}改`, ai: "done", at_kind: "file", at_id: id, by_id: state === "auto" ? HOLDER : "partner", created_at: AT });
  }
  put("cover_picks", { target: "blob:hash-lkv", basis: "x", status: "done", picks_json: JSON.stringify([{ sec: 1, score: 9, why: PRIVATE.say, key: "aipick/lkv/never-private-frame.jpg" }]), chosen: 0, at: AT });
  put("glossary", { id: "gl-1", owner_id: HOLDER, term: PRIVATE.term, wrongs_json: `["${PRIVATE.term}錯"]`, by_id: HOLDER, created_at: AT, updated_at: AT });
  put("notices", { id: "no-1", member_id: HOLDER, type: "order_ok", title: PRIVATE.notice, body: PRIVATE.notice, link: "/me", created_at: new Date().toISOString() });
  put("orders", { id: "or-1", member_id: HOLDER, course_id: "x-pay", title: out("題", "pay"), state: "pending", unit_id: "u3", unit_name: "示範三中心", name: "主人範例", why: PRIVATE.draft, at: AT });
  put("enrollments", { member_id: HOLDER, course_id: "x-pay", state: "pending", order_id: "or-1", at: AT });
  put("line_binds", { line_id: NEVER.line, member_id: HOLDER, created_at: AT });
  put("line_inbox", { message_id: "lm-1", line_id: NEVER.line, kind: "text", text: PRIVATE.chat, state: "done", sent_at: AT, created_at: AT, updated_at: AT });
  put("push_devices", { endpoint: `https://push.example/${NEVER.push}`, id: "pd-1", member_id: HOLDER, p256dh: NEVER.token, auth: NEVER.token, ua: "iPhone", created_at: AT });
  put("mail_prefs", { member_id: HOLDER, token: NEVER.mail, updated_at: AT });
  put("download_tickets", { id: "dt-never-ticket", file_id: "f-m-pay-f", course_id: "x-pay", member_id: HOLDER, r2: `file/see/${secret("pay")}.pdf`, name: "x", until: "2099-01-01T00:00:00.000Z", used_ip: NEVER.ip });
  put("member_devices", { member_id: HOLDER, device: "never-device-id", info_json: "{}", first_at: AT, last_at: AT });
  for (const [id, state] of [["re-on", "on"], ["re-draft", "draft"]] as const) put("recipes", { id, no: state === "on" ? 901 : null, title: state === "on" ? "上線的食譜" : PRIVATE.recipe, body: state === "on" ? "" : PRIVATE.recipe, state, by_id: HOLDER, created_at: AT, updated_at: AT });

  // ── 其他要有東西才打得開的 ──
  put("syncs", { id: "sy-1", kind: "page", ref: "https://files.example.com/", url: "https://files.example.com/", course_id: "x-mix", rule_json: "{}", by_id: "super", created_at: AT, ver: "1" });
  put("helper_invites", { hash: await sha256(INVITE), course_id: "x-pay", can_review: 1, can_edit: 1, by_id: "super", until: "2099-01-01T00:00:00.000Z" });
  for (const [who, key] of Object.entries(LOOSE)) {
    put("file_trash", { key, bytes: 3, reason: who === "own" ? "own" : "unused", by_id: HOLDER, at: AT, purge_at: "2099-01-01T00:00:00.000Z" });
    await w.env.MEDIA.put(key, "abc");
  }
  put("photos", { id: "ph-shut", kind: "center", target_id: "u3", use: "cover", pos: 0, file_key: "center/u3/shut.jpg", video_key: "album/u3/shut.mp4", seconds: 3, width: 10, height: 10, bytes: 1, info_json: "{}", by_id: "super", created_at: AT, scope: "members" });
  for (const key of ["center/u3/shut.jpg", "album/u3/shut.mp4"]) await w.env.MEDIA.put(key, "abc");
  for (const key of ["clip/see/a.mp4", "old-site/1.jpg", "yt-audio/see.m4a", `file/see/${secret("pay")}.pdf`, `audio/see/${secret("pay")}.mp3`, `locker/${HOLDER}/lk1.pdf`]) await w.env.MEDIA.put(key, "abc");
  w.env.CHAT.raw.prepare("INSERT INTO chat_broadcasts (id, by_sub, sender, parts_json, filter_json, everyone, state, total, created_at, send_at) VALUES (1, 'super', 'super', '[]', '{}', 0, 'live', 0, ?, ?)").run(AT, AT);

  const job = new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 12);
  await fillFind(job);
  await fillPages(job);
  await fillNear(job);
  // 備份以後才不見的：比對的時候會一筆一筆寫出來。
  const GONE: [table: string, row: Record<string, unknown>][] = [
    ["locker_files", { id: "zz-1", owner_id: HOLDER, folder_id: "", kind: "file", name: PRIVATE.file, level: "private", code: "2026-zz1", by_id: HOLDER, source: "upload", created_at: AT, updated_at: AT }],
    ["locker_folders", { id: "zz-1", owner_id: HOLDER, parent_id: "", name: PRIVATE.folder, level: "private", by_id: HOLDER, created_at: AT }],
    ["notices", { id: "zz-1", member_id: HOLDER, type: "order_ok", title: PRIVATE.notice, body: PRIVATE.notice, link: "/me", created_at: AT }],
    ["line_binds", { line_id: `${NEVER.line}2`, member_id: HOLDER, created_at: AT }],
    ["line_inbox", { message_id: "zz-1", line_id: NEVER.line, kind: "text", text: PRIVATE.chat, state: "done", sent_at: AT, created_at: AT, updated_at: AT }],
    ["preview_pages", { hash: "zz-1", page: 1, text: PRIVATE.text, find_id: 0 }],
  ];
  for (const [t, r] of GONE) put(t, r);
  await makeBackup(job, { id: BACKUP, only: GONE.map(([t]) => t) });
  for (const [t, r] of GONE) run(`DELETE FROM ${t} WHERE ${Object.keys(r)[0]} = ?`, Object.values(r)[0]);
  db.raw.exec("UPDATE courses SET inherit = 0; UPDATE versions SET n = n + 1; INSERT INTO versions (k, n) VALUES ('speech', 2), ('words', 2) ON CONFLICT(k) DO UPDATE SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await w.as(HOLDER).post("/chat/friends", { id: "partner2" });
  const room = await w.open(HOLDER, "partner2");
  await w.say(HOLDER, room, PRIVATE.chat);
  return Object.assign(w, { room, put, run });
}
export type SeeWorld = Awaited<ReturnType<typeof seeWorld>>;
