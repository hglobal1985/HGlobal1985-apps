/** 匯入和重複的影片：設好的播放清單、雲端資料夾、網頁檔案；還沒決定、決定過的重複影片。 */
import { cleanSync, listLink } from "../../../packages/shared/src/imports.ts";
import { mediaId } from "./catalog.mjs";

const PLACE = { date_desc: "date", num_asc: "number", top: "top", bottom: "end" };
const DAY = 86_400_000;
/** 當初貼的是影片網址（後面帶著清單編號）之類的：換成那份清單、那個資料夾自己的網址。 */
const whole = (kind, ref) => (kind === "drive" ? `https://drive.google.com/drive/folders/${ref}` : `https://www.youtube.com/playlist?list=${ref}`);

export default {
  name: "studio",
  after: ["catalog", "settings"],
  takes: ["learn.youtube_syncs", "learn.drive_syncs", "learn.page_syncs", "learn.video_dups"],
  skips: {
    "learn.import_jobs": "2026 年 11 月一次性搬進來的影片，早就做完了",
    "learn.import_progress": "匯入跑到第幾筆的暫存，現在是空的",
    "learn.drive_link": "「共用的 Google 雲端硬碟」拿掉了；要放雲端的檔案，改成自己登入挑選",
    "learn.drive_oauth_state": "登入 Google 途中的一次性暗號，幾分鐘就過期",
  },
  skipSettings: {
    "ui_config.app.fileMaxMb": "大檔案現在會自動切成一段一段傳，最大 4 GB，不用再設上限",
    block_order: "以前編輯課程各個區塊的上下順序；新的編輯畫面改成分頁，沒有這個順序了",
  },
  run(m) {
    const { learn } = m.old;
    const lessons = new Set(m.now_all("learn", "SELECT id FROM lessons").map((r) => r.id));
    const blocks = new Set(m.now_all("learn", "SELECT id FROM blocks").map((r) => r.id));
    const names = new Map(m.now_all("learn", "SELECT id, title FROM courses").map((r) => [r.id, r.title]));
    // 上線那天不要全部擠在一起檢查：最快隔天，每一份錯開十分鐘。
    let n = 0;
    const next = (last, days) => (days < 1 ? null : new Date(Math.max(Date.parse(last ?? "") + days * DAY || 0, Date.parse(m.now) + DAY + n++ * 600_000)).toISOString());
    const syncs = [];
    const add = (kind, r, ref, rule, more = {}) => {
      if (!m.maps.courseIds.has(r.course_id)) return m.skip("自動匯入", r.id, r.label, "原本要放進去的那張卡已經刪掉了");
      if (r.block_id && !blocks.has(r.block_id)) m.note(`自動匯入「${r.label || names.get(r.course_id)}」指定的區塊已經不在了，改成放在整張卡`);
      const every = more.every ?? 7;
      syncs.push({
        id: `sy${r.id}`, kind, ref, url: kind !== "page" && listLink(r.url)?.ref !== ref ? whole(kind, ref) : r.url, label: r.label || "", course_id: r.course_id, block_id: blocks.has(r.block_id) ? r.block_id : "", rule_json: cleanSync(rule), every, weekday: more.weekday ?? null, pos: syncs.length,
        next_at: next(r.last_synced_at, every), last_at: m.iso(r.last_synced_at), last_added: r.last_imported ?? 0, last_total: r.last_total ?? 0, last_note: r.last_note ?? "", fails: 0, by_id: "", created_at: m.iso(r.created_at) ?? m.now, ver: "1",
      });
    };
    const auto = m.setting("sync_auto", null);
    for (const r of learn.rows("youtube_syncs").sort((a, b) => a.sort_order - b.sort_order)) {
      const monthly = r.split_monthly === 1;
      add("list", r, r.playlist_id, {
        // 每月一門課的那一份：教材名稱就是「銅章會議2026年12月」。
        name: monthly ? `${r.title_prefix}{年}年{月}月` : r.title_format || `{年}年{月}月 ${r.title_prefix}（主持{主持}）`,
        only: m.splitList(r.include_text), drop: m.splitList(r.strip_text), digits: r.arabic_num === 1, inApp: r.use_app_player !== 0, place: PLACE[r.sort_mode] ?? "date", split: "", monthly,
      }, { every: auto === false || r.auto_sync === 0 ? 0 : (r.sync_days || 7), weekday: r.sync_weekday >= 0 ? r.sync_weekday : null });
    }
    for (const r of learn.rows("drive_syncs")) add("drive", r, r.folder_id, { name: r.title_format || "{標題}", place: "date" });
    for (const r of learn.rows("page_syncs")) add("page", r, r.url, { place: "top" });
    m.put("learn", "syncs", syncs);

    // ── 重複的影片 ──
    const dups = [];
    const never = new Map();
    for (const r of learn.rows("video_dups")) {
      const [a, b] = [r.lesson_a, r.lesson_b];
      const state = r.status === "open" ? "open" : r.status === "merged" && r.keep_id === a ? "a" : r.status === "merged" && r.keep_id === b ? "b" : "both";
      // 決定不要的那一支：以後自動檢查播放清單也不會再加回來。
      if (r.drop_video && r.drop_course) never.set(`${r.drop_course}|${r.drop_video}`, { course_id: r.drop_course, ref: mediaId(/^1/.test(r.drop_video) && r.drop_video.length >= 20 ? "mux" : "youtube", r.drop_video), sync_id: "", lesson_id: null, name: "", at: m.iso(r.decided_at) ?? m.now });
      if (state === "open" && (!lessons.has(a) || !lessons.has(b))) {
        m.skip("重複的影片", r.id, "", "其中一筆教材已經刪掉了，不用再決定");
        continue;
      }
      dups.push({ id: [a, b].sort().join("|"), a, b, why: { same: "same", thumbs: "stills", stills: "stills", title: "title" }[r.why] ?? "stills", state, note: r.note ?? "", created_at: m.iso(r.created_at) ?? m.now, decided_at: m.iso(r.decided_at), by_id: m.member(r.decided_by) ?? "" });
    }
    m.put("learn", "dups", dups);
    m.put("learn", "sync_items", [...never.values()]);
  },
  check(m) {
    const { learn } = m.old;
    const old = learn.count("youtube_syncs") + learn.count("drive_syncs") + learn.count("page_syncs");
    const gone = learn.rows("youtube_syncs").concat(learn.rows("drive_syncs"), learn.rows("page_syncs")).filter((r) => !m.maps.courseIds.has(r.course_id)).length;
    m.same("自動匯入", m.count("learn", "syncs"), old - gone);
    for (const s of m.now_all("learn", "SELECT s.id, s.kind, s.ref, s.url FROM syncs s")) if (s.kind !== "page" && listLink(s.url)?.ref !== s.ref) m.problem(`自動匯入 ${s.id} 的網址認不出來：${s.url}`);
  },
};
