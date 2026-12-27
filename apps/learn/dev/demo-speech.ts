/** 示範資料專用（正式站沒有）：幾份做好的逐字稿、正在轉的、沒做成的、詞庫、等審核的改錯字、取聲音的紀錄，加上假的 AI。 */
import { gramsOf } from "../src/domains/speech/find.ts";
import { demoSay } from "./demo-ask.ts";
import { rows, st, type Stmt, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { MUX_KEY_NOTE, iso } from "../src/shared.ts";

const ago = (min: number): string => iso(Date.now() - min * 60_000);
/** 假講者講的話；「扭崔萊」「益之園」是故意留的錯字，看得出詞庫有沒有換。 */
const TALK = [
  ["大家晚安，我是林示範，今天很高興跟大家分享。", "我以前在便利商店上大夜班，每天看著太陽下班。", "那時候最怕的，是電話響。", "因為電話一響，通常就是又要代班。"],
  ["有一天，隔壁的阿姨問我一句話。", "她說，五年以後你想過什麼樣的生活？", "我愣了很久，一句話也答不出來。", "回家以後，我把這句話寫在日曆上。"],
  ["後來我開始來上課，坐在最後一排。", "台上講什麼，我只聽得懂一半。", "可是有一件事我聽懂了：先把自己照顧好。", "所以我從早餐開始改，每天多喝一杯水。"],
  ["第一次分享產品，我緊張到把扭崔萊講錯。", "對方笑了，我也笑了，反而聊開了。", "所以不要怕講錯，真心比較重要。", "你記得把重點寫下來，下次就不會忘。"],
  ["家裡的水，我是到了第二年才認真看。", "益之園的老師教我怎麼跟朋友說明。", "不用背很多數字，讓他喝喝看就知道。", "生活裡的小事，最容易聊得起來。"],
  ["很多人問我，被拒絕怎麼辦？", "我說，他拒絕的是這件事，不是你這個人。", "隔兩個禮拜，再問他一次最近好不好。", "關心在前面，事情在後面。"],
  ["團隊合作，才走得遠。", "我們每個禮拜三晚上一起讀書。", "一個人讀不完的，十個人分著讀。", "輪到誰，誰就上台講五分鐘。"],
  ["剛開始沒有人要上台，我就先上去。", "講得不好，大家反而覺得自己也可以。", "三個月以後，連最害羞的那一位都舉手了。", "那天晚上，我在車上哭了。"],
  ["回頭看，改變我的不是哪一堂課。", "是有一群人，每個禮拜都在那裡等我。", "所以今天我也想當那個等你的人。", "只要你願意來，位子一直都在。"],
  ["最後送給大家三件事。", "第一，寫下你想過的生活。", "第二，找一個願意陪你的人。", "第三，從明天早上的第一杯水開始。謝謝大家。"],
] as const;
/** 一分鐘四句，照字數排時間。 */
const minute = (n: number): [number, number, string][] => {
  let at = 1 + (n % 3);
  return TALK[n % TALK.length]!.map((t) => {
    const from = at;
    at += Math.round((t.length * 0.36 + 0.4) * 10) / 10;
    const cut: [number, number, string] = [from, Math.min(59.5, Math.round((at - 0.5) * 10) / 10), t];
    at += 3.5;
    return cut;
  });
};

/** 沒有聲音的 MP3（32 kbps）：本機也可以真的播、點一句跳過去。 */
function silence(seconds: number): Uint8Array {
  const [frames, size] = [Math.ceil((seconds * 44100) / 1152), 104];
  const out = new Uint8Array(frames * size);
  for (let i = 0; i < frames; i++) out.set([0xff, 0xfb, 0x10, 0x00], i * size);
  return out;
}

export async function seedSpeech(env: Env): Promise<void> {
  if ((await rows(env.DB, "SELECT 1 FROM transcripts LIMIT 1")).length) return;
  const sound = { httpMetadata: { contentType: "audio/mpeg" } };
  await Promise.all([env.MEDIA.put("audio/demo/intro.mp3", silence(300), sound), env.MEDIA.put("locker/demo/fdemovoice", silence(480), sound), env.MEDIA.put("locker/demo/fdemovideo", silence(190), sound)]);
  const db = env.DB;
  const list = await rows<{ id: string; media_id: string; seconds: number }>(db, "SELECT l.id, l.media_id, m.seconds FROM lessons l JOIN media m ON m.id = l.media_id WHERE m.type IN ('youtube', 'mux', 'audio')");
  const srcOf = new Map(list.map((l) => [l.id, l.media_id]));
  const partsOf = (src: string): number => Math.max(1, Math.ceil((list.find((l) => l.media_id === src)?.seconds || 600) / 60));
  const seen = new Set<string>();
  const out: Stmt[] = [];
  const row = (src: string | undefined, state: string, ready: number, o: { note?: string; stage?: string; prio?: number; min?: number; polished?: boolean; summary?: string } = {}): void => {
    if (!src || seen.has(src)) return;
    seen.add(src);
    const at = ago(o.min ?? 60);
    out.push(
      st(db, "INSERT INTO transcripts (src, state, lane, prio, parts, have_json, stage, note, summary, told, created_at, updated_at, done_at) VALUES (?, ?, 'batch', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)",
        src, state, o.prio ?? 0, partsOf(src), ready ? JSON.stringify([[0, ready - 1]]) : "[]", o.stage ?? "", o.note ?? "", o.summary ?? "", at, at, state === "done" ? at : null),
      ...Array.from({ length: ready }, (_, n) => {
        const now = minute(n);
        const raw = n % 4 === 1 ? now.map(([a, b, t], i): [number, number, string] => [a, b, i === 0 ? t.replace("問我", "問窩").replace("怎麼辦", "怎麼半") : t]) : null;
        return st(db, "INSERT INTO transcript_parts (src, part, lines_json, raw_json, polished_at) VALUES (?, ?, ?, ?, ?)", src, n, JSON.stringify(now), raw ? JSON.stringify(raw) : null, o.polished === false ? null : at);
      }),
    );
  };
  const done = ["l-n1", "l-n2", "l-new1", "l-new2"];
  for (const [i, id] of done.entries()) row(srcOf.get(id), "done", partsOf(srcOf.get(id) ?? ""), { min: 90 + i * 400, polished: i !== 2, summary: i === 0 ? "講者從大夜班的生活講起，因為一句「五年以後你想過什麼樣的生活」開始改變；重點是先照顧好自己、不怕講錯、有人一起走。" : "" });
  const rest = list.map((l) => l.media_id).filter((src) => !seen.has(src));
  row(rest[0], "work", 4, { stage: "正在轉第 5 分鐘", min: 1, prio: 5 });
  row(rest[1], "queued", 0, { min: 2 });
  row(rest[2], "wait", 6, { note: "今天的 AI 額度用完了，明天早上 8:00 自動接著轉", min: 30 });
  row(rest[3], "failed", 0, { note: "拿不到這支影片的聲音：這支影片是私人、已刪除或有年齡限制（404）", min: 200 });
  const mux = list.find((l) => l.media_id.startsWith("mux:"))?.media_id;
  row(mux, "failed", 0, { note: MUX_KEY_NOTE, min: 260 });
  row(rest[4], "queued", 0, { min: 300 });
  row(rest[5], "stopped", 3, { min: 500, polished: false });
  const word = (id: string, term: string, kind: string, wrongs: string[], hint = 1, note = "", owner = "") => st(db, "INSERT INTO glossary (id, owner_id, term, kind, wrongs_json, hint, note, by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'super', ?, ?)", id, owner, term, kind, JSON.stringify(wrongs), hint, note, ago(9000), ago(9000));
  out.push(
    word("w-1", "紐崔萊", "brand", ["扭崔萊", "牛催來", "紐翠萊"]), word("w-2", "益之源", "product", ["益之園", "一之源"]), word("w-3", "林示範", "person", ["林是範", "林事範"]),
    word("w-4", "寰宇總部", "team", ["環宇總部"], 1, "看板上的寫法"), word("w-5", "雅芝", "brand", ["雅之", "亞芝"], 0), word("w-6", "體重管理", "health", ["體種管理"], 0), word("w-7", "新人第一課", "course", []),
    word("w-8", "示範小組", "team", ["示範小主"], 0, "", "partner"), word("w-9", "王範例", "person", ["王範立", "汪範例"], 1, "", "partner"),
  );
  const fix = (id: string, lesson: string, n: number, state: string, before: string, after: string, terms: unknown[], ai: string, by: string, min: number) => {
    const cut = minute(n).find((x) => x[2] === before) ?? minute(n)[0]!;
    return st(db, "INSERT INTO transcript_fixes (id, src, part, from_sec, to_sec, kind, state, before, after, ai, terms_json, added_json, at_kind, at_id, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'lesson', ?, ?, ?)",
      id, srcOf.get(lesson) ?? "", n, n * 60 + cut[0], n * 60 + cut[1], state === "auto" ? "admin" : "member", state, before, after, ai, JSON.stringify(terms), state === "wait" ? "[]" : JSON.stringify(terms), lesson, by, ago(min));
  };
  out.push(
    fix("f-1", "l-n1", 5, "wait", "隔兩個禮拜，再問他一次最近好不好。", "隔兩個星期，再問他一次最近好不好。", [], "done", "partner", 40),
    fix("f-2", "l-n1", 4, "wait", "家裡的水，我是到了第二年才認真看。", "家裡的益之源淨水器，我是到了第二年才認真看。", [{ wrong: "家裡的水", right: "益之源淨水器", kind: "product" }], "done", "founder", 130),
    fix("f-3", "l-new1", 0, "wait", "因為電話一響，通常就是又要代班。", "因為電話一響，通常就是店長要我代班。", [], "fail", "newbie", 500),
    fix("f-4", "l-n1", 3, "auto", "所以不要怕講錯，真心比較重要。", "所以不要怕講錯，真心最重要。", [], "done", "super", 2000),
    fix("f-5", "l-n1", 6, "yes", "我們每個禮拜三晚上一起讀書。", "我們每個星期三晚上一起讀書。", [{ wrong: "禮拜三", right: "星期三", kind: "other" }], "done", "partner", 4000),
    fix("f-6", "l-n1", 7, "no", "那天晚上，我在車上哭了。", "那天晚上，我哭了。", [], "done", "consumer", 5000),
  );
  const videos = list.flatMap((l) => (l.media_id.startsWith("yt:") ? [l.media_id.slice(3)] : []));
  const log = (way: string, ok: number, note: string, i: number, bytes = 0) => st(db, "INSERT INTO yt_audio_log (video, way, ok, note, ms, calls, bytes, at) VALUES (?, ?, ?, ?, 8000, 1, ?, ?)", videos[i % videos.length]!, way, ok, note, bytes, ago(25 + i * 47));
  out.push(
    ...videos.slice(0, 4).map((v, i) => st(db, "INSERT OR IGNORE INTO yt_audio (video, audio_key, bytes, seconds, way, created_at) VALUES (?, ?, ?, ?, 'gapi', ?)", v, `yt-audio/${v}.mp3`, 9_000_000 + i * 2_100_000, 1800, ago(3000 + i))),
    ...Array.from({ length: 9 }, (_, i) => log(i % 4 === 2 ? "mp36" : i % 3 === 0 ? "catcher" : "gapi", i % 4 === 2 ? 0 : 1, i % 4 === 2 ? "這支影片太長，YouTube MP3 只收 90 分鐘以內" : "", i, i % 4 === 2 ? 0 : 11_000_000 + i * 400_000)),
    // 先拿好那一條：正在拿一支、一支剛剛沒拿到、兩支試滿了。
    ...videos.slice(-4).map((v, i) =>
      st(db, "INSERT OR IGNORE INTO yt_pulls (video, state, tries, wake_at, held_until, stage, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", v, i > 1 ? "bad" : "wait", [0, 1, 2, 4][i]!, i === 1 ? iso(Date.now() + 3 * 3600_000) : "",
        i === 0 ? iso(Date.now() + 3600_000) : "", i === 0 ? "下載聲音檔" : "", ["", "聲音檔下載失敗（502）", "這支影片是私人、已刪除或有年齡限制（404）", "對方太久沒有把聲音傳過來"][i]!, ago([1, 30, 900, 2600][i]!))),
    st(db, "INSERT INTO yt_ways (way, rest_until, why, bad) VALUES ('mp36', ?, '免費的次數用完了', 0)", iso(Date.now() + 5 * 86_400_000)),
  );
  // 雲端檔案：一支做好的錄音、一支還沒轉的影片。
  const file = (id: string, owner: string, name: string, kind: string, mime: string, seconds: number, code: string) => {
    const key = `locker/demo/${id}`;
    return st(db, "INSERT OR IGNORE INTO locker_files (id, owner_id, kind, name, file_key, mime, bytes, seconds, level, code, by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 5200000, ?, 'public', ?, ?, ?, ?)", id, owner, kind, name, key, mime, seconds, code, owner, ago(3000), ago(3000));
  };
  out.push(file("fdemovoice", "partner", "讀書會分享錄音.m4a", "audio", "audio/mp4", 480, "2026-dv1"), file("fdemovideo", "partner", "小組聚會片段.mp4", "video", "video/mp4", 190, "2026-dv2"));
  const src = "r2:locker/demo/fdemovoice";
  out.push(
    st(db, "INSERT INTO transcripts (src, state, lane, parts, have_json, summary, told, pay_id, by_id, created_at, updated_at, done_at) VALUES (?, 'done', 'file', 8, '[[0,7]]', '讀書會的分享：先寫下想過的生活，再找一個願意陪你的人，從每天的小事開始。', 1, 'partner', 'partner', ?1, ?1, ?1)".replace(/\?1/g, "?"), src, ago(2900), ago(2900), ago(2900)),
    ...Array.from({ length: 8 }, (_, n) => st(db, "INSERT INTO transcript_parts (src, part, lines_json, polished_at) VALUES (?, ?, ?, '-')", src, n, JSON.stringify(minute(n + 2)))),
    st(db, "INSERT INTO transcript_files (file_id, src, owner_id, shown, created_at) VALUES ('fdemovoice', ?, 'partner', 1, ?)", src, ago(2900)),
    st(db, "UPDATE versions SET n = n + 1"),
  );
  await write(db, out);
  // 正式站由背景工作放進搜尋；本機一打開就要搜得到。
  const parts = await rows<{ src: string; part: number; j: string }>(db, "SELECT src, part, lines_json AS j FROM transcript_parts");
  await write(db, parts.flatMap((p, i) => [
    st(db, "INSERT INTO speech_find (rowid, words) VALUES (?, ?)", i + 1, gramsOf((JSON.parse(p.j) as [number, number, string][]).map((x) => x[2]).join("")).join(" ")),
    st(db, "UPDATE transcript_parts SET find_id = ? WHERE src = ? AND part = ?", i + 1, p.src, p.part),
  ]));
}

/** 假的 AI：聽寫回示範的句子，其他模型回一句說明。真的模型要上線後才試得到。 */
export const demoAi = {
  run: async (model: string, input: { audio?: string; messages?: { content: unknown }[] }): Promise<unknown> => {
    await new Promise((ok) => setTimeout(ok, 400));
    if (!model.includes("whisper")) return { response: (await demoSay(input)) ?? "[]", usage: { prompt_tokens: 100, completion_tokens: 10 } };
    const n = (input.audio?.length ?? 0) % TALK.length;
    return { segments: minute(n).map(([start, end, text]) => ({ start, end, text })), transcription_info: { duration: 60 } };
  },
};
