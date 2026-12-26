/**
 * 逐字稿：課程的影片、聲音檔、雲端檔案合成同一份（鑰匙是聲音來源），加上詞庫、改錯字、取回來的 YouTube 聲音。
 * 轉好的字、時間、原始聽稿一個都不會少；排隊中的 847 支照原本的順序接著排，不用重新登記。
 */
import { splitSentences } from "../../../apps/learn/src/domains/speech/cut.ts";
import { PART, srcOfFile, toHave } from "../../../apps/learn/src/domains/speech/src.ts";

/** 舊的來源寫法 → 新的（和 media.id 一樣）。 */
const srcFrom = (s) => String(s ?? "").replace(/^audio:/, "r2:").replace(/^youtube:/, "yt:");
/** 舊的狀態 → 新的：在等明天額度的回到排隊，順序不變。 */
const STATE = { done: "done", failed: "failed", stopped: "stopped" };
const WAYS = new Set(["catcher", "mp36", "gapi"]);
const plain = (s) => String(s ?? "").replace(/[^\p{L}\p{N}]/gu, "");

/** 一分鐘的字 → [[開始,結束,文字]…]。沒有時間的那幾分鐘（最早期做的）：照句子的長短平均放。 */
function linesFrom(m, segs, text) {
  const list = m.json(segs, []).filter((x) => Array.isArray(x) && String(x[2] ?? "").trim());
  if (list.length) return list.map(([a, b, t]) => [a, Math.max(a, b), t]).sort((x, y) => x[0] - y[0]);
  const say = splitSentences(String(text ?? "").replace(/\s+/g, " ").trim());
  const all = say.reduce((n, t) => n + t.length, 0);
  let at = 0;
  return say.map((t) => {
    const from = at;
    at += (t.length / all) * PART;
    return [Math.round(from * 10) / 10, Math.round(at * 10) / 10, t];
  });
}

export default {
  name: "speech",
  after: ["people", "catalog", "settings", "media", "ai", "locker"],
  takes: ["learn.media_tr", "learn.media_tr_parts", "learn.media_tr_usage", "learn.locker_transcripts", "learn.locker_transcript_parts", "learn.tr_edits", "learn.tr_glossary", "learn.tr_glossary_mine", "learn.yt_audio_files", "learn.yt_audio_log", "learn.ai_speech"],
  skips: {
    "learn.lesson_transcripts": "最早一版的教材逐字稿，空的（後來都改存在「逐字稿批次」）",
    "learn.lesson_transcript_parts": "同上，空的",
    "learn.locker_transcript_audio": "轉文字時切好的一小段一小段聲音，轉完就不需要了",
    "learn.yt_audio_progress": "以前取 YouTube 聲音做到幾 % 的暫存，是空的",
    "learn.tr_edit_watchers": "以前可以挑誰收「有人改錯字」的通知；現在固定出現在杜杜龍的待辦",
  },
  run(m) {
    const { learn } = m.old;
    const rows = new Map();
    const parts = [];

    // ── 設定 ──
    const s = m.setting("media_tr_settings", {});
    const polishFiles = m.setting("ui_config.app.transcribePolish", 1);
    m.putSetting("speech", {
      on: s.running !== false, share: s.freeShare ?? 90, parallel: s.parallel ?? 3, words: s.glossary ?? "", cc: s.cc !== false, ccChars: s.ccChars ?? 18,
      polish: s.review !== false && Number(polishFiles) !== 0, polishUsd: s.reviewUsd ?? 50,
    });
    // 一天、一個月最多幾次照新網站的預設（免費額度以內）；用哪一款照杜杜龍原本指定的。
    const y = m.setting("ui_config.app.ytAudio", {});
    m.putSetting("ytAudio", { on: y.enabled !== false, only: WAYS.has(y.only) ? y.only : "", user: String(m.setting("yt_audio_user", "") ?? "") });
    const ways = Object.entries(m.setting("yt_audio_state", {}) ?? {}).filter(([way, x]) => WAYS.has(way) && x?.until && x.until > m.now);
    m.put("learn", "yt_ways", ways.map(([way, x]) => ({ way, rest_until: m.iso(x.until), why: x.why ?? "" })));

    // ── 課程的影片和聲音檔 ──
    const byOld = Map.groupBy(learn.rows("media_tr_parts"), (r) => r.src);
    const addParts = (src, list) => {
      for (const p of list) {
        const raw = p.raw && JSON.stringify(p.raw) !== JSON.stringify(p.lines) ? p.raw : null;
        parts.push({ src, part: p.part, lines_json: p.lines, raw_json: raw, polished_at: p.polished });
      }
      return toHave(list.map((p) => p.part));
    };
    for (const r of learn.all("SELECT * FROM media_tr ORDER BY created_at, src")) {
      const src = srcFrom(r.src);
      const list = (byOld.get(r.src) ?? []).map((p) => {
        const lines = linesFrom(m, p.segs, p.text);
        const raw = p.raw_segs || p.raw_text ? linesFrom(m, p.raw_segs, p.raw_text) : null;
        return { part: p.part, lines, raw, polished: m.iso(p.reviewed_at) ?? (lines.length ? null : "-") };
      });
      const state = STATE[r.status] ?? "queued";
      // 沒做成的那幾支是舊程式的問題（檔案太大就當掉、請不動 Mux），聲音已經拿到的再給一次機會。
      const again = state === "failed" && r.file_key;
      rows.set(src, {
        src, state: again ? "queued" : state, lane: "batch", prio: r.prio ?? 0, parts: r.parts_total ?? 0, have_json: addParts(src, list), note: state === "queued" || again ? "" : (r.note ?? ""), tries: state === "failed" && !again ? (r.tries ?? 0) : 0,
        by_id: m.member(r.by_sub) ?? "", raw_view: r.review_view === "raw", polish_micro: r.review_micro ?? 0, told: state === "done" && list.length > 0,
        created_at: m.iso(r.created_at) ?? m.now, updated_at: m.iso(r.updated_at) ?? m.now, done_at: state === "done" ? (m.iso(r.done_at) ?? m.iso(r.updated_at) ?? m.now) : null,
      });
    }

    // ── 會員雲端檔案的逐字稿：和課程同一支影片的，用同一份 ──
    const files = new Map(m.now_all("learn", "SELECT id, owner_id, kind, file_key, url FROM locker_files").map((f) => [f.id, f]));
    const byItem = Map.groupBy(learn.rows("locker_transcript_parts"), (r) => r.item_id);
    const on = new Map();
    let lost = 0;
    for (const r of learn.all("SELECT * FROM locker_transcripts ORDER BY created_at")) {
      const f = files.get(r.item_id);
      const src = f ? srcOfFile(f) : "";
      if (!src) {
        // 檔案庫自己的檔案不在會員的雲端檔案裡；沒有字的也不用留。
        if (byItem.has(r.item_id)) m.problem(`雲端檔案 ${r.item_id} 的逐字稿找不到檔案`);
        else m.skip("雲端檔案的逐字稿", r.item_id, "", "上次就沒有轉成功，裡面沒有字");
        lost++;
        continue;
      }
      on.set(r.item_id, { file_id: r.item_id, src, owner_id: f.owner_id, shown: r.enabled ? 1 : 0, created_at: m.iso(r.created_at) ?? m.now });
      const had = rows.get(src);
      if (r.summary && had && !had.summary) had.summary = r.summary;
      if (had && (had.state === "done" || r.status !== "done")) continue;
      const list = (byItem.get(r.item_id) ?? []).map((p) => ({ part: p.part, lines: linesFrom(m, p.segs, p.text), raw: p.raw ? linesFrom(m, null, p.raw) : null, polished: "-" }));
      // 原始聽稿沒有自己的時間；字和現在的一樣就不用另外存。
      for (const p of list) if (p.raw && plain(p.raw.map((x) => x[2]).join("")) === plain(p.lines.map((x) => x[2]).join(""))) p.raw = null;
      const state = r.status === "done" ? "done" : r.status === "failed" ? "failed" : "stopped";
      if (had) for (let i = parts.length - 1; i >= 0; i--) if (parts[i].src === src) parts.splice(i, 1);
      rows.set(src, {
        src, state, lane: "file", prio: 0, parts: r.parts_total ?? 0, have_json: addParts(src, list), note: state === "stopped" ? "搬家以前先停下來了，按「接著轉」就會繼續" : (r.note ?? ""), tries: 0, pay_id: f.owner_id, by_id: m.member(r.member_sub) ?? f.owner_id,
        raw_view: 0, polish_micro: 0, summary: r.summary ?? "", told: state === "done", created_at: m.iso(r.created_at) ?? m.now, updated_at: m.iso(r.updated_at) ?? m.now, done_at: state === "done" ? (m.iso(r.updated_at) ?? m.now) : null,
      });
    }
    m.put("learn", "transcripts", [...rows.values()]);
    m.put("learn", "transcript_parts", parts);
    m.put("learn", "transcript_files", [...on.values()]);
    m.same("雲端檔案的逐字稿", on.size + lost, learn.count("locker_transcripts"));
    const waits = [...rows.values()].filter((r) => r.state === "queued").length;
    if (waits) m.note(`${waits} 支影片還在排隊等轉文字：照原本的順序，用每天的免費額度慢慢轉，不用重新登記`);

    // ── 一模一樣的聲音只轉一次的紀錄：文字還在的才有用 ──
    const has = new Set(parts.map((p) => `${p.src}#${p.part}`));
    m.put("learn", "ai_speech", learn.all("SELECT hash, ref, part, at FROM ai_speech WHERE state = 'done'").flatMap((r) => {
      const src = srcFrom(r.ref);
      return has.has(`${src}#${r.part}`) ? [{ hash: r.hash, state: "done", src, part: r.part, at: m.iso(r.at) ?? m.now }] : [];
    }));
    // 這個月校稿花了多少（校稿有自己的每月上限，不能歸零）。
    for (const r of learn.all("SELECT substr(day, 1, 7) AS month, SUM(review_micro) AS n FROM media_tr_usage GROUP BY 1 HAVING n > 0")) {
      m.now_all("learn", "INSERT INTO ai_spend (month, micro_usd, polish_micro) VALUES (?1, ?2, ?2) ON CONFLICT(month) DO UPDATE SET polish_micro = ?2, micro_usd = MAX(micro_usd, ?2)", r.month, r.n);
    }

    // ── 詞庫：同一個詞兩筆的合在一起 ──
    const words = new Map();
    const word = (r, owner) => {
      const term = String(r.term ?? "").trim();
      if (!term) return;
      const key = `${owner}\n${term}`;
      const wrongs = m.json(r.aliases, []).map((x) => String(x).trim()).filter((x) => x && x !== term);
      const had = words.get(key);
      if (had) had.wrongs_json = [...new Set([...had.wrongs_json, ...wrongs])];
      else words.set(key, { id: r.id, owner_id: owner, term, kind: r.kind || "other", wrongs_json: [...new Set(wrongs)], hint: r.hint ? 1 : 0, note: r.note ?? "", by_id: m.member(r.updated_by) ?? owner, created_at: m.iso(r.updated_at) ?? m.now, updated_at: m.iso(r.updated_at) ?? m.now });
    };
    for (const r of learn.all("SELECT * FROM tr_glossary ORDER BY updated_at")) word(r, "");
    for (const r of learn.all("SELECT * FROM tr_glossary_mine ORDER BY updated_at")) {
      const id = m.member(r.sub);
      if (id) word(r, id);
      else m.skip("會員自己的關鍵字", r.id, r.term, "這位會員已經不在了");
    }
    m.put("learn", "glossary", [...words.values()]);

    // ── 改錯字的紀錄 ──
    m.put("learn", "transcript_fixes", learn.rows("tr_edits").flatMap((r) => {
      const f = on.get(r.item_id);
      if (!f) return m.skip("改錯字的紀錄", r.id, String(r.after ?? "").slice(0, 30), "那一份逐字稿已經不在了"), [];
      const by = m.member(r.by_sub) ?? "";
      return [{
        id: r.id, src: f.src, part: r.part ?? 0, from_sec: (r.part ?? 0) * PART, to_sec: ((r.part ?? 0) + 1) * PART, kind: r.kind === "auto" ? (by === f.owner_id ? "owner" : "admin") : "member",
        state: { auto: "auto", approved: "yes", rejected: "no" }[r.status] ?? "wait", before: r.before ?? "", after: r.after ?? "", ai: r.ai === "failed" ? "fail" : r.ai === "done" ? "done" : "wait", terms_json: m.json(r.terms, []), added_json: m.json(r.added, []),
        at_kind: "file", at_id: r.item_id, by_id: by, created_at: m.iso(r.created_at) ?? m.now, decided_at: m.iso(r.decided_at), decided_by: m.member(r.decided_by),
      }];
    }));

    // ── YouTube 的聲音檔（檔案留在原地，永遠不刪）和取聲音的紀錄（算這個月用了幾次）──
    const videoOf = (r) => {
      if (String(r.item_id).startsWith("youtube:")) return r.item_id.slice(8);
      const f = files.get(r.item_id);
      return f && srcOfFile(f).startsWith("yt:") ? srcOfFile(f).slice(3) : "";
    };
    const log = learn.all("SELECT id, at, item_id, ok, provider, note, ms, calls FROM yt_audio_log ORDER BY id").filter((r) => WAYS.has(r.provider)).map((r) => ({ ...r, video: videoOf(r) }));
    const wayOf = new Map(log.filter((r) => r.ok && r.video).map((r) => [r.video, r.provider]));
    const mb = (note) => Math.round(Number(/([\d.]+)\s*MB/.exec(note ?? "")?.[1] ?? 0) * 1024 * 1024);
    m.put("learn", "yt_audio_log", log.map((r) => ({ id: r.id, video: r.video, way: r.provider, ok: r.ok ? 1 : 0, note: r.ok ? "" : String(r.note ?? "").slice(0, 200), ms: r.ms ?? 0, calls: r.calls ?? 0, bytes: r.ok ? mb(r.note) : 0, at: m.iso(r.at) ?? m.now })));
    m.put("learn", "yt_audio", learn.rows("yt_audio_files").map((r) => ({ video: r.video_id, audio_key: r.r2_key, bytes: r.bytes ?? 0, seconds: r.seconds ?? 0, way: wayOf.get(r.video_id) ?? "", created_at: m.iso(r.created_at) ?? m.now })));
  },
  check(m) {
    const { learn } = m.old;
    m.same("做好的逐字稿（課程）", m.count("learn", "transcripts", "lane = 'batch' AND state = 'done'"), learn.all("SELECT COUNT(*) n FROM media_tr WHERE status = 'done'")[0].n);
    m.same("改錯字的紀錄", m.count("learn", "transcript_fixes"), learn.count("tr_edits"));
    m.same("YouTube 聲音檔", m.count("learn", "yt_audio"), learn.count("yt_audio_files"));
    // 每一分鐘的字都還在：新的和舊的一個字一個字比（標點、空白不算）。
    const now = new Map(m.now_all("learn", "SELECT src, part, lines_json AS j, raw_json AS r FROM transcript_parts").map((r) => [`${r.src}#${r.part}`, r]));
    let bad = 0;
    for (const p of learn.rows("media_tr_parts")) {
      const got = now.get(`${srcFrom(p.src)}#${p.part}`);
      const said = got && plain(m.json(got.j, []).map((x) => x[2]).join(""));
      // 舊的有 12 分鐘時間倒著排（校稿時對錯了）：新的照講話的先後排，核對也照時間比。
      const was = m.json(p.segs, []).sort((a, b) => a[0] - b[0]);
      if (said !== plain(was.length ? was.map((x) => x[2]).join("") : p.text)) bad++;
      else if (p.raw_text && !plain(p.raw_text) !== !plain(m.json(got.r ?? got.j, []).map((x) => x[2]).join(""))) bad++;
    }
    m.same("字和舊的不一樣的有幾分鐘", bad, 0);
    m.same("講到的時間往回跑的有幾分鐘", m.now_all("learn", "SELECT COUNT(*) n FROM transcript_parts p WHERE EXISTS (SELECT 1 FROM json_each(p.lines_json) x WHERE json_extract(x.value, '$[1]') < json_extract(x.value, '$[0]'))")[0].n, 0);
    // 逐字稿一定要接得到影片；接不到的不會不見，只是畫面上找不到。
    const lost = m.now_all("learn", "SELECT COUNT(*) n FROM transcripts t WHERE t.state = 'done' AND t.lane = 'batch' AND NOT EXISTS (SELECT 1 FROM lessons l WHERE l.media_id = t.src)")[0].n;
    if (lost) m.note(`${lost} 份做好的逐字稿，影片已經沒有放在任何一門課裡：字留著，影片放回來就看得到`);
  },
};
