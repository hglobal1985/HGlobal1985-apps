/** 圖片、縮圖、下載、AI 挑的封面。圖片檔案本身留在原本的儲存空間，鑰匙不變，一個都不用搬。 */
// 縮圖的簽名直接用舊網站的程式算：算出同一組，已經做好的四千多張縮圖才能繼續用。
import { thumbFormat, thumbSig } from "../../../apps/launch/src/core/course-admin.ts";
import { normalizeThumb } from "../../../apps/launch/src/ui-config.ts";

const SHARED = "兩款 App 共用的上傳設定放在共用的儲存（KV「upload」），原地不動，不用搬";

export default {
  name: "media",
  after: ["people", "catalog", "settings"],
  takes: ["learn.image_trash", "learn.thumb_usage", "learn.cover_picks", "learn.material_downloads"],
  skips: {
    "learn.download_tickets": "一次性的下載連結，兩分鐘就過期",
    "learn.image_hashes": "每天晚上比對重複圖片用的指紋；現在改成上傳的時候就比對",
    "learn.image_dedupe_log": "以前自動整理重複圖片的紀錄",
    "learn.cover_backgrounds": "五張內建的文字封面底圖，現在的畫面已經沒有地方用到",
  },
  skipSettings: {
    thumb_health: "上一次縮圖服務出錯的紀錄",
    recompress_job: "以前整批重新壓縮圖片做到哪裡",
    ...Object.fromEntries(["imageMaxSide", "imageQuality", "centerMaxSide", "centerQuality", "edmMaxSide", "edmQuality", "videoMaxHeight", "videoKbps", "videoFps", "storeFormat"].map((k) => [`ui_config.app.${k}`, SHARED])),
    "ui_config.app.albumFormat": "相簿照片固定存成 AVIF（和原本設定的一樣）",
    "ui_config.app.albumQuality": "相簿照片的畫質跟著共用的圖片畫質（和原本一樣是 60）",
  },
  run(m) {
    const { learn } = m.old;
    // ── 設定 ──
    const t = normalizeThumb(m.setting("ui_config.app.thumb", {}));
    const format = thumbFormat(t.format);
    m.putSetting("thumbs", { on: t.enabled, format, quality: t.quality, monthly: t.quota.monthly, albumPct: t.quota.albumPct, kept: { format, quality: t.quality, sig: thumbSig(t) } });
    // AI 挑封面：以前沒改過設定就沒有這一列，用一樣的預設值。
    const ai = m.setting("cover_ai", null);
    if (ai) {
      const had = { on: ai.enabled, lessons: ai.lessons, files: ai.locker, samples: ai.samples, edge: ai.edgePct, look: ai.aiCount, person: ai.personDetect, weights: ai.weights, perRun: ai.perRun, daily: ai.dailyMax, minutes: ai.budgetMin, extra: ai.extraPrompt };
      m.putSetting("coverAi", Object.fromEntries(Object.entries(had).filter(([, v]) => v !== undefined && v !== null)));
    }
    const f = m.setting("files", {});
    m.putSetting("downloads", { ticketSec: f.ticketSec ?? 120, dailyCount: f.dailyDownloads ?? 30, dailyMb: f.dailyDownloadMb ?? 10240, importMb: f.importMaxMb ?? 300 });

    // ── 回收桶、用量、下載紀錄 ──
    m.put("learn", "file_trash", learn.rows("image_trash").map((r) => ({ key: r.r2_key, bytes: r.bytes ?? 0, reason: r.reason ?? "", by_id: m.member(r.by_sub) ?? "", at: m.iso(r.deleted_at) ?? m.now, purge_at: m.iso(r.purge_at) ?? m.now })));
    m.put("learn", "thumb_use", learn.all("SELECT month, CASE cls WHEN 'album' THEN 'album' ELSE 'cover' END kind, COUNT(*) n FROM thumb_usage GROUP BY 1, 2"));
    m.put("learn", "downloads", learn.rows("material_downloads").map((r) => ({ id: r.id, file_id: r.att_id, course_id: r.course_id ?? "", member_id: m.member(r.member_sub) ?? "", name: r.name ?? "", size: r.size ?? 0, at: m.iso(r.created_at) ?? m.now })));

    // ── AI 挑的封面 ──
    const picks = [];
    for (const r of learn.rows("cover_picks")) {
      const [kind, id] = [r.target.slice(0, r.target.indexOf(":")), r.target.slice(r.target.indexOf(":") + 1)];
      if (kind === "lesson" && !m.maps.courseOf.has(id)) {
        m.skip("AI 挑的封面候選", r.target, "", "那筆教材已經刪掉了");
        continue;
      }
      const list = m.json(r.cands, []).map((x) => ({ key: x.key, sec: x.sec, score: x.score ?? 0, why: x.reason ?? "" }));
      // 還在排隊的不搬、失敗過的當成試完了：上線那天不可以自己整批重挑（會花 AI 額度），後台「把沒挑過的也挑一挑」有人按才做。
      if (r.status !== "done" && r.status !== "fail") {
        m.skip("AI 挑的封面候選", r.target, "", "還在排隊、沒挑好");
        continue;
      }
      picks.push({ target: r.target, basis: r.basis ?? "", status: r.status, picks_json: list, chosen: r.chosen ?? 0, manual: r.manual ?? 0, tries: r.status === "fail" ? Math.max(2, r.tries ?? 0) : 0, note: r.note ?? "", at: m.iso(r.at) ?? m.now });
    }
    m.put("learn", "cover_picks", picks);

    // ── 還沒有固定縮圖的影片：搬完以後由排程慢慢補（一輪最多 20 張、每支最多試五次）──
    m.now_all("learn", "UPDATE lessons SET still_due = ?, still_src = NULL WHERE still_key IS NULL AND cover_key IS NULL AND media_id IN (SELECT id FROM media WHERE type IN ('youtube', 'mux'))", m.now);
    m.note(`${m.count("learn", "lessons", "still_due IS NOT NULL")} 支影片還沒有封面畫面，上線以後會自動慢慢補抓`);
  },
  check(m) {
    const { learn } = m.old;
    m.same("圖片回收桶", m.count("learn", "file_trash"), learn.count("image_trash"));
    m.same("下載紀錄", m.count("learn", "downloads"), learn.count("material_downloads"));
    m.same("縮圖用量", m.now_all("learn", "SELECT COALESCE(SUM(n), 0) n FROM thumb_use")[0].n, learn.count("thumb_usage"));
  },
};
