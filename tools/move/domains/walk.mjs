/** 中心、課表、照片、停車場，和這一區的設定（負責：6 走）。圖片檔案都留在原本的儲存空間，鑰匙不變。 */
const TAB = { schedule: "schedule", album: "edm", list: "replay", files: "files", photos: "album" };
const HEAD = { success: "mine", hglobal: "courses", centers: "centers", files: "files", space: "cloud", amway_material: "amway", amway_brand: "brands", recipe: "recipes", album: "albums", homework: "homework" };
/** 「我的」最前面那幾格（舊代號 → 新的格子；兩種學習現在是同一頁的兩個分頁）。「我的名片」現在在個人頁上，不是一格；沒排到的照原本順序接在後面。 */
const TILE = { learning: "history", finished: "history", badges: "badges", lists: "lists", locker: "space", space: "space", invite: "invite", likes: "likes", stage: "stage" };
const QUICK = { partner: "meQuickAmway", consumer: "meQuickNewcomer", outsider: "meQuickNon", guest: "meQuickAll" };
const NEAR = { course: "Course", lesson: "Lesson", section: "Section", series: "Series", center: "Center", intro: "Intro", edm: "Edm", photo: "Photo" };
const RIGHTS = "誰可以上傳照片：現在照職務（會長、音控、小編、總部），不用另外一個一個設定";
const FOLDERS = "相簿裡自己建的分類、資料夾：現在相簿照中心、課程自動分好，不用自己整理";
const NOTICE = "中心公告、輪播文字：公告功能在 2026-12-21 已經拿掉";

export default {
  name: "walk",
  after: ["people", "catalog", "settings"],
  takes: ["learn.center_info", "learn.center_art", "learn.center_schedules", "learn.parking_lists", "learn.cover_media", "learn.search_synonyms"],
  skips: {
    "learn.center_cover_cfg": "每個中心自己的分頁設定：現在全部中心共用一份（後台「中心頁分頁」），舊的一筆都沒有",
    "learn.center_broadcasts": NOTICE,
    "learn.center_broadcast_cfg": NOTICE,
    "learn.announcements": "首頁公告：公告功能在 2026-12-21 已經拿掉",
    "learn.custom_albums": FOLDERS,
    "learn.album_folders": FOLDERS,
    "learn.album_slugs": FOLDERS,
    "learn.album_permissions": RIGHTS,
    "learn.member_art_rights": RIGHTS,
  },
  skipSettings: {
    "ui_config.app.albumScope": "相簿照片現在一律存成 AVIF（和原本選的「全部相簿」一樣），不用再選範圍",
    "ui_config.sortGroups": "清單照「能不能報名」分段排：現在一律照日期排，最新的在最上面，不能看的蓋鎖頭",
    "ui_config.app.freshDays": "幾天內算「新上架」：現在直接列最新上架的，不用再算天數",
    "ui_config.app.blurStrength": "不能看的封面要多模糊：現在改成蓋鎖頭，不再模糊",
  },
  run(m) {
    settings(m);
    const { learn } = m.old;
    const unitOf = (key, what, id) => {
      const u = m.unit(key);
      if (!u) m.skip(what, id, key ?? "", "會員中心已經沒有這個中心", "中心名單改好以後，到那個中心的頁面重新上傳");
      return u;
    };

    // ── 停車場清單、地址 ──
    const spots = (text) =>
      String(text ?? "").split("\n").map((l) => l.split("｜").map((x) => x.trim())).filter((x) => x[0] || x[1])
        .map(([name, url, min]) => ({ name: name ?? "", url: /^https:\/\//.test(url ?? "") ? url : "", min: Number(min) >= 1 && Number(min) <= 60 ? Math.round(Number(min)) : null })).slice(0, 10);
    m.put("learn", "parking_lists", learn.rows("parking_lists").map((r) => ({ id: String(r.id), name: r.name ?? "", spots_json: spots(r.entries).map((s) => ({ ...s, min: null })), pos: r.sort ?? 0, updated_at: m.iso(r.updated_at) ?? m.now })));
    const lists = new Set(learn.rows("parking_lists").map((r) => String(r.id)));
    const info = new Map();
    for (const r of learn.rows("center_info")) {
      const unit = unitOf(r.center_key, "中心的地址和停車", r.center_key);
      if (unit) info.set(unit, { unit_id: unit, address: r.address ?? "", map_url: r.address_url ?? "", parking_json: spots(r.parking), parking_list_id: lists.has(String(r.parking_list)) ? String(r.parking_list) : null, updated_at: m.iso(r.updated_at) ?? m.now });
    }
    m.put("learn", "center_info", [...info.values()]);

    // ── 每月課表 ──
    const months = new Map();
    for (const r of learn.all("SELECT * FROM center_schedules ORDER BY updated_at")) {
      const unit = unitOf(r.center_key, "每月課表", `${r.center_key} ${r.ym}`);
      if (unit) months.set(`${unit}|${r.ym}`, { unit_id: unit, ym: r.ym, pic_key: r.image_key, ver: r.version ?? 1, by_id: m.member(r.edited_by) ?? "", at: m.iso(r.updated_at) ?? m.now });
    }
    m.put("learn", "center_schedules", [...months.values()]);

    // ── 照片、海報、圖上的字 ──
    const texts = new Map();
    const photos = [];
    const views = [];
    const recipes = new Set(learn.has("recipes") ? learn.rows("recipes").map((r) => r.id) : []);
    for (const r of learn.all("SELECT * FROM cover_media ORDER BY created_at")) {
      const key = r.kind === "video" ? r.poster_key : r.r2_key;
      const poster = r.scope === "edm";
      if (key) texts.set(key, textOf(m, r, key, poster));
      // 課程的海報：圖本來就在那門課裡，這裡只搬圖上的字和活動日期。
      if (r.owner_kind === "center" && r.course_id && poster) continue;
      const rcp = String(r.owner_key ?? "").startsWith("rcp:") ? r.owner_key.slice(4) : null;
      const at = r.owner_kind === "center" ? { kind: "center", target_id: unitOf(r.center_key, "中心的照片", r.id), use: poster ? "edm" : "cover" } : rcp && recipes.has(rcp) ? { kind: "recipe", target_id: rcp, use: "photo" } : null;
      if (!at?.target_id) {
        if (!at) m.skip("封面輪播的照片", r.id, r.owner_key || r.center_key || "", "課程、系列現在只放一張封面，不再輪播好幾張", "到那門課的編輯頁換封面");
        continue;
      }
      const meta = m.json(r.meta, {});
      const x = meta.exif ?? {};
      const extra = Object.fromEntries(Object.entries({ name: meta.file?.name, taken: x.DateTimeOriginal ?? x.CreateDate, make: x.Make, model: x.Model, lat: x.latitude, lng: x.longitude }).filter(([, v]) => v !== undefined && v !== null && v !== ""));
      photos.push({ id: r.id, ...at, pos: r.position ?? 0, file_key: key ?? r.r2_key, width: r.width ?? 0, height: r.height ?? 0, bytes: r.bytes ?? 0, video_key: r.kind === "video" ? r.r2_key : null, seconds: Math.round(r.duration_sec ?? 0), info_json: extra, by_id: r.created_by === "migration" ? "" : (m.member(r.created_by) ?? ""), created_at: m.iso(r.created_at) ?? m.now });
      if (r.views > 0) views.push({ kind: "photo", target_id: r.id, views: r.views });
    }
    // 還沒有封面照片的中心：以前設定的那一張封面（或海報）拿來用。
    const have = new Set(photos.filter((p) => p.kind === "center" && p.use === "cover").map((p) => p.target_id));
    for (const r of learn.rows("center_art")) {
      const unit = m.unit(r.center_key);
      const key = r.cover_key || r.edm_key;
      if (!unit || !key || have.has(unit)) continue;
      photos.push({ id: m.idOf("ph-", `art:${unit}`), kind: "center", target_id: unit, use: "cover", pos: 0, file_key: key, created_at: m.iso(r.updated_at) ?? m.now });
      if (!texts.has(key)) texts.set(key, { image: key, kind: "photo", state: "wait", at: m.now });
    }
    m.put("learn", "photos", photos);
    m.put("learn", "image_texts", [...texts.values()]);
    m.put("learn", "counts", views);

    m.put("learn", "search_words", learn.all("SELECT * FROM search_synonyms ORDER BY id").map((r, i) => ({ id: `sw-${r.id}`, words_json: m.json(r.terms, []), pos: i })));
  },
  check(m) {
    const was = (table, where = "1 = 1", what = "COUNT(*)") => m.old.learn.one(`SELECT ${what} n FROM ${table} WHERE ${where}`).n;
    m.same("每月課表", m.count("learn", "center_schedules"), was("center_schedules"));
    m.same("中心的地址", m.count("learn", "center_info"), was("center_info"));
    m.same("中心的活動海報（不含課程的）", m.count("learn", "photos", "kind = 'center' AND use = 'edm'"), was("cover_media", "owner_kind = 'center' AND scope = 'edm' AND course_id IS NULL"));
    m.same("食譜的照片", m.count("learn", "photos", "kind = 'recipe'"), was("cover_media", "owner_key LIKE 'rcp:%'"));
    const ours = "image NOT IN (SELECT file_key FROM locker_files WHERE file_key IS NOT NULL)"; // 雲端檔案的照片也在同一張表，由 locker.mjs 核對
    m.same("海報上讀到的字", m.count("learn", "image_texts", `text <> '' AND ${ours}`), was("cover_media", "ocr_text <> ''", "COUNT(DISTINCT r2_key)"));
    m.same("海報的活動日期", m.count("learn", "image_texts", `happened_on IS NOT NULL AND ${ours}`), was("cover_media", "event_date <> ''", "COUNT(DISTINCT r2_key)"));
    m.same("同義詞", m.count("learn", "search_words"), was("search_synonyms"));
  },
};
function settings(m) {
  const app = (k, def) => m.setting(`ui_config.app.${k}`, def);
  // 相簿的分類順序：海報、食譜、封面 → 新的分類（食譜現在有自己的頁）。
  const order = m.setting("ui_config.albumOrder", []).flatMap((k) => (k === "edm" ? ["edm", "schedule"] : k === "cover" ? ["cover", "series", "course", "block", "person"] : []));
  m.putSetting("album", { photoSec: app("coverSec", 2), videoSec: app("videoMaxSec", 60), videoMb: app("videoMaxMb", 25), ...(order.length ? { groups: order.map((key) => ({ key })) } : {}) });
  // 系列卡的順序：以前記「s:系列名稱」「c:清單編號」，品牌卡的順序另外存在品牌上。
  const tiles = m.setting("ui_config.seriesOrder", []).map((k) => (k.startsWith("s:") ? m.maps.seriesId(k.slice(2)) : k.startsWith("c:") ? k.slice(2) : null)).filter(Boolean);
  if (tiles.length) m.putSetting("tiles", { list: tiles });
  const tabs = m.setting("ui_config.centerTabs", []);
  if (tabs.length) m.putSetting("center_tabs", { list: tabs.filter((t) => TAB[t.key]).map((t) => ({ key: TAB[t.key], label: t.label, hidden: !!t.hidden })) });
  const heads = m.setting("ui_config.bandOrder", []).map((k) => HEAD[k]).filter(Boolean);
  if (heads.length) m.putSetting("heads", { list: heads.map((key) => ({ key })) });
  m.putSetting("me_tiles", Object.fromEntries(Object.entries(QUICK).map(([who, k]) => [who, [...new Set(app(k, []).map((x) => TILE[x]).filter(Boolean))]]).filter(([, list]) => list.length)));
  // 搜尋：同名的照搬；「意思相近」每一種來源的開關、加分、順序收在 near 裡。
  const s = m.setting("search_settings", {});
  const near = Object.fromEntries(Object.entries(NEAR).map(([k, n]) => [k, { on: s[`semSrc${n}`] !== false, boost: s[`semBoost${n}`], prio: s[`semPrio${n}`] }]));
  m.putSetting("search", { ...Object.fromEntries(Object.entries(s).filter(([k]) => !/^(sem(Src|Boost|Prio)|ai[A-Z]|edm|photoOcr)/.test(k))), near });
  m.note("搜尋設定裡和 AI 讀圖有關的（一批幾張、先讀哪一種、每張最多讀多少字）沒有搬：現在由 AI 中心統一排隊，照每天的免費額度做");
}
/** 圖上的字、照欄位整理好的字、看圖說是什麼場面、活動日期。沒讀過的排隊等 AI。 */
function textOf(m, r, key, poster) {
  const f = m.json(r.ocr_fields, null);
  const done = r.ocr_status === "done" || r.ocr_status === "skip" || r.scene_status === "done" || !!r.ocr_text;
  return {
    image: key, kind: poster ? "poster" : "photo", state: done ? "done" : r.ocr_status === "fail" ? "fail" : "wait", text: r.ocr_text ?? "",
    fields_json: Array.isArray(f?.f) ? f.f.filter((x) => x?.[1]) : null, more: f?.o ?? "", scene: r.scene_text ?? "", happened_on: r.event_date || null, note: r.ocr_model || r.scene_model || "", at: m.iso(r.ocr_at || r.scene_at || r.created_at) ?? m.now,
  };
}
