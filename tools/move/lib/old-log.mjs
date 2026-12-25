/**
 * 舊的操作紀錄怎麼換成新的樣子：動作代碼、對哪一個做的、說明改成中文。
 * 只有給機器看的說明（檔案鑰匙、編號）拿掉；沒有人會回頭看的（系統自動補的、已經拿掉的功能）不搬，寫清楚是哪一類。
 */
import { clip, fpText, HEAD_LABEL, isFp } from "../../../packages/shared/src/index.ts";

/** 欄位代碼 → 中文。好幾個欄位說的是同一件事就用同一個名字。 */
const FIELD = {
  title: "標題", subtitle: "副標", description: "說明", category: "分類", categories: "分類", series: "系列", status: "上架狀態", theme: "顏色", location: "地點", location_none: "地點", is_online: "線上",
  teacher: "講師", teacher_title: "講師的獎銜", teacher_rank: "講師的獎銜", no_speaker: "不顯示講師", event_start: "日期", event_end: "日期", event_date: "日期", show_lesson_dates: "教材顯示日期",
  host_unit: "主辦單位", host_center_key: "主辦單位", hostUnit: "主辦單位", center_course: "主辦單位", guidance_unit: "指導單位", guidanceUnit: "指導單位",
  view_scope: "誰看得到", viewScope: "誰看得到", is_public: "誰看得到", min_rank_code: "獎銜限制", minRankCode: "獎銜限制", allow_president: "會長不受獎銜限制", allowPresident: "會長不受獎銜限制",
  invite_only: "指定邀請", inviteOnly: "指定邀請", invite_code: "邀請碼", inviteCode: "邀請碼", price_twd: "費用", priceTwd: "費用", price_tba: "費用", early_bird: "早鳥價", early_price_twd: "早鳥價", early_until: "早鳥價",
  diamond_free: "鑽石免費", diamondFree: "鑽石免費", free_from: "免費看的期間", free_until: "免費看的期間", review_group_id: "誰審核報名",
  is_shorts: "短片", is_package: "清單類型", isPackage: "清單類型", list_type: "清單類型", isOnline: "線上", hide_home: "在找課頁隱藏", hide_guests: "不顯示來賓", show_full: "標示完整版",
  brand_id: "品牌", brand_ids: "品牌", brandId: "品牌", chapter_covers: "教材顯示封面", block_photos: "區塊顯示照片", cover_rect: "封面位置", edm_view_y: "封面位置", url_name: "網址", mat_url: "網址",
  sheetStrip: "清單上的字", name: "名稱", bg_color: "底色", bg_color_dark: "底色",
  media_type: "影片", media_ref: "影片", start_seconds: "開始和結束的時間", end_seconds: "開始和結束的時間", duration_minutes: "長度", run_id: "哪一場", open_new: "開新視窗", in_sheet: "出現在系列清單",
  sharer: "分享人", extra_sharers: "分享人", sharer_rank: "分享人的獎銜", sharer_title: "分享人的獎銜", is_speaker: "主講", is_lead: "主講", is_summary: "總結", auto_cover: "封面", face_sharer: "封面",
};
/** 打開影片時系統自己補的，不是人改的。 */
const AUTO = new Set(["duration_minutes", "yt_checked_at"]);
/** 「title,event_start,event_end」→「改了標題、日期」。 */
export function fieldsText(detail) {
  const parsed = /^\{/.test(detail) ? Object.keys(safe(detail) ?? {}) : String(detail ?? "").split("｜")[0].split(",");
  const names = [...new Set(parsed.map((x) => FIELD[x.trim()]).filter(Boolean))];
  return names.length ? `改了${names.slice(0, 6).join("、")}${names.length > 6 ? `等 ${names.length} 項` : ""}` : "";
}
/** 教材編號的前半就是課程編號；區塊的寫成 blk-課程編號。 */
const courseOf = (id) => id.replace(/^blk-/, "").split("-")[0];
const isAuto = (detail) => String(detail ?? "").split(",").every((x) => AUTO.has(x.trim()));
const safe = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/** 不搬的：開頭是這些的動作 → 屬於哪一類。 */
const GONE = [
  ["webhook.", "會員中心傳來的更新通知"],
  [["member.", "usage.owner_nets"], "刪除帳號、清掉資料（會員中心自己有紀錄，那些人也已經不在）"],
  [["announcement.", "broadcast.", "center.broadcast"], "公告、輪播文字（已經拿掉的功能）"],
  [["order.payment"], "繳費（已經拿掉的功能）"],
  [["group.", "run."], "審核群組、場次（現在不用另外建）"],
  [["album.", "custom_album.", "center.name_", "sync.reorder"], "相簿資料夾、中心另外取的名字、同步的順序（現在不用另外設）"],
  [["recompress.", "course_url.", "ai.run_now", "drive.", "sharer.import_rest", "sharer.people_import", "sharer.hg_system_once", "sharer.defaults_clear"], "以前一次性的整批整理"],
  [["lesson.audio_upload", "sharer.photo_original"], "同一次上傳記了兩筆的另一筆"],
];
export const goneWhy = (action) => GONE.find(([list]) => [list].flat().some((x) => action.startsWith(x)))?.[1] ?? null;

const PICS = { cover_upload: "換了封面", cover_remove: "拿掉封面", cover_rect: "改了封面位置", edm_upload: "換了 EDM", edm_remove: "拿掉 EDM", poster_upload: "換了海報", poster_remove: "拿掉海報" };
const LESSON = {
  "lesson.create": (t) => `新增教材${t}`, "material.create": (t) => `新增教材${t}`, "material.audio_create": (t) => `新增教材${t}`, "material.file_upload": (t) => `新增教材${t}`, "material.drive_import": (t) => `新增教材${t}`,
  "lesson.duplicate": (t) => `複製教材${t}`, "lesson.delete": (t) => `刪除教材${t}`, "material.update": (t) => `${t || "教材"}改了內容`, "lesson.media": (t) => `${t || "教材"}換了影片`,
  "lesson.link_add": (t) => `${t || "教材"}加了附件`, "lesson.extra_link": (t) => `${t || "教材"}加了附件`, "lesson.extra_file": (t) => `${t || "教材"}加了附件`,
  "lesson.extra_delete": (t) => `${t || "教材"}拿掉附件`, "lesson.attachment_delete": (t) => `${t || "教材"}拿掉附件`,
};
const ORDER = {
  submit: "ask", register: "ask", register_free: "join", claim_free: "join", join_invite: "code", cancel: "cancel", approve: "ok", paid: "ok", vip: "ok", reject: "back", revoke: "out", view_legal_name: "name",
};
const HEAD = { success: "mine", hglobal: "courses", centers: "centers", files: "files", space: "cloud", amway_material: "amway", amway_brand: "brands", recipe: "recipes", album: "albums", homework: "homework" };
/** 後台設定頁：舊的 → 新的設定鍵、說明。 */
const SETTING = {
  "ai_models.set": ["ai", ""], "search_settings.save": ["search", ""], "schedule_remind.update": ["schedule_remind", ""], "files.settings": ["locker", ""], "block_order.set": ["", "課程裡區塊的順序"],
};
const CONFIG = { app: "數值設定", seriesOrder: "找課頁卡片的順序", bandOrder: "首頁色帶的順序", albumOrder: "相簿的順序", share: "", sortGroups: "清單的排列方式", ribbons: "緞帶" };

/**
 * 一筆舊紀錄 → { action, kind, target_id, detail }；不搬的回「屬於哪一類」的字。
 * x：{ course(編號)→{id,title}|null、lesson(編號)→標題、series(名字) unit(名字) person(名字) member(編號)→新編號|null、brand(編號)→還在不在、order(編號)→還在不在、recipe(編號)→標題、sync(編號)→課程編號 }
 */
export function logOf(r, x) {
  const why = goneWhy(r.action);
  if (why) return why;
  const [area, what] = [r.action.split(".")[0], r.action.split(".").slice(1).join(".")];
  const [id, text] = [String(r.target_id ?? ""), String(r.detail ?? "")];
  const row = (action, kind, target_id, detail = "") => ({ action, kind, target_id: target_id ?? "", detail: clip(String(detail).replace(/\s+/g, " ").trim(), 300) });
  /** 課程：還在就連過去；已經刪掉的至少寫得出名字。 */
  const course = (cid, action, detail) => {
    const c = x.course(cid);
    return row(action, "course", c?.id ?? "", c?.id ? detail : [c?.title && `「${c.title}」`, detail].filter(Boolean).join("："));
  };
  if (r.action === "lesson.reorder") return course(id, "course.update", "調整順序");
  if (r.action === "lesson.update" && isAuto(text)) return "影片打開時系統自己補的長度";
  if (area === "lesson" || area === "material") {
    const title = x.lesson(id);
    const t = title ? `「${title}」` : "";
    const say = LESSON[r.action] ? LESSON[r.action](t) : PICS[what] ? `${t || "教材"}${PICS[what]}` : `${t || "教材"}${fieldsText(text) || "改了內容"}`;
    return course(courseOf(id), "course.update", say);
  }
  switch (area) {
    case "course": {
      if (what === "delete") return row("course.erase", "course", "", safe(text)?.title ?? "");
      if (what === "create") return course(id, "course.create", "");
      if (what === "reviewer_invite") return course(id, "helper.invite", "");
      return course(id, "course.update", what === "update" ? fieldsText(text) : what === "convert_to_list" ? "改成清單" : PICS[what] ?? text);
    }
    case "thumb_badge":
      return x.course(id)?.id ? course(id, "course.update", "改了縮圖上的角標") : row("series.settings", "series", x.series(id), "改了縮圖上的角標");
    case "cover_media": {
      const act = what === "delete" ? "photo.remove" : "photo.add";
      if (r.target_type === "center") return row(act, "center", x.unit(id), "");
      if (id.startsWith("rcp:")) return row(act, "recipe", id.slice(4), x.recipe(id.slice(4)) ?? "");
      return course(courseOf(id), act, x.lesson(id) ? `「${x.lesson(id)}」` : "");
    }
    case "roster":
      return what === "export" ? course(id, "roster.export", `${Number(text) || 0} 位`) : x.order(id) ? row("order.out", "order", id) : "已經不在的報名";
    case "series": {
      if (what === "hide") return course(id, "course.update", `在系列頁隱藏：${text === "hide" ? "開" : "關"}`);
      const sid = x.series(id);
      const name = sid ? "" : `「${id}」`;
      if (what === "order") return row("series.order", "series", sid, `${name}手動排序`);
      if (what === "apply") return row("series.apply", "series", sid, [name, fieldsText(text)].filter(Boolean).join(""));
      return row("series.settings", "series", sid, name + (PICS[what] ?? (fieldsText(text) || "改了設定")));
    }
    case "brand":
      if (what === "create") return row("brand.add", "brand", x.brand(id) ? id : "", x.brand(id) ? "" : text);
      return row("brand", "brand", x.brand(id) ? id : "", what === "logo_upload" ? "換了標誌" : fieldsText(text));
    case "center": {
      const unit = x.unit(id);
      const name = unit ? "" : `「${id}」`;
      if (what === "schedule_upload") return row("center.schedule", "center", unit, name + text);
      if (what === "schedule_remove") return row("center.schedule.remove", "center", unit, name + text);
      const pic = { cover_upload: ["photo.add", "cover", "封面"], edm_upload: ["photo.add", "edm", "EDM"], edm_remove: ["photo.remove", "edm", "EDM"] }[what];
      if (pic) return row(pic[0], "center", unit, unit ? pic[1] : name + pic[2]);
      return row("center.info", "center", unit, name + ({ address_set: "地址", parking_set: "停車場", parking_sync: "停車場（同一個地址的中心一起改）", cover_rect: "封面位置" }[what] ?? ""));
    }
    case "order":
      if (!ORDER[what]) break;
      return x.order(id) ? row(`order.${ORDER[what]}`, "order", id) : "已經不在的報名";
    case "recipe":
      return row({ save: "recipe.edit", author: "recipe.author", delete: "recipe.remove" }[what] ?? "recipe.edit", "recipe", id, x.recipe(id) ?? "");
    case "sharer": {
      const pid = x.person(id) ?? x.person(text.split(" → ")[1] ?? "");
      const say = { link: "person.link", unlink: "person.unlink", merge: "person.merge", rename: "person.rename", photo_cover: "person.photo", photo_remove: "person.photo.remove", defaults: "person.edit" }[what];
      if (say) return row(say, "person", pid, what === "rename" ? text : pid ? "" : id);
      break;
    }
    case "editor":
      return row("editor.set", "member", x.member(id), text.replace(":", "："));
    case "list_bg":
      return row(what === "delete" ? "backdrop.remove" : "backdrop.add", "list", id);
    case "filecat":
      return row("file.kind.add", "file", id, text);
    case "keyword":
      return row(`term.${what}`, "term", "", `${{ category: "分類", series: "系列", location: "場地", venue: "場地" }[id] ?? "名稱"}「${text.replaceAll(" → ", "」→「")}」`);
    case "short_link": {
      const [name, to] = text.split(" → ");
      const target = id === "series" ? x.series(name) : id === "center" ? x.unit(name) : null;
      const say = `「${name}」${to ? `的短網址改成 ${to}` : "拿掉短網址"}`;
      return row("slug", target ? id : id === "category" ? "term" : id === "center" ? "center" : "series", target, say);
    }
    case "search_synonyms":
      return row("search.words", "search", "words", `搜尋關聯詞 ${Number(text) || 0} 組`);
    case "ui_config": {
      const keys = text.split(",");
      if (keys[0] === "share") return row("setting", "setting", "share");
      return row("setting", "setting", "", [...new Set(keys.map((k) => CONFIG[k]).filter(Boolean))].join("、") || "後台設定");
    }
    case "zone": {
      const head = HEAD[id] ?? "";
      return row("zone.move", "zone", head, `${Number(text) || 0} 張卡搬到${HEAD_LABEL[head] ?? "別的專區"}`);
    }
    case "achievement":
      return row("badge.draw", "badge", "", `抽選影片徽章 ${Number(text.replace("added=", "")) || 0} 枚`);
    case "usage":
      return row("stats.own", "device", isFp(text) || isFp(id) ? (isFp(id) ? id : text) : "", what === "owner_device.remove" ? `把${isFp(text) ? fpText(text) : "一台裝置"}拿掉，照算` : `把${isFp(text) ? fpText(text) : "一台裝置"}算成自己的，不列入統計`);
    case "youtube_sync":
    case "drive_sync": {
      const from = area === "drive_sync" ? "Google 雲端資料夾" : "YouTube 播放清單";
      const act = what === "create" ? "import.add" : what.startsWith("delete") ? "import.remove" : "import.edit";
      return course(x.sync(id) ?? "", act, `${from}${act === "import.remove" && Number(text) ? `（連同 ${Number(text)} 筆教材）` : ""}`);
    }
  }
  const s = SETTING[r.action];
  if (s) return row("setting", "setting", s[0], s[1]);
  return "看不懂的舊動作";
}

/** 同一個人十分鐘內對同一個東西做同一件事（拖順序、一直存）：只留最後一筆。list 照時間排好。 */
export function squash(list, minutes = 10) {
  const last = new Map();
  const out = [];
  for (const r of list) {
    const k = [r.by_id, r.action, r.kind, r.target_id, r.detail].join("|");
    const had = last.get(k);
    if (had && Date.parse(r.at) - Date.parse(had.at) <= minutes * 60_000) had.at = r.at;
    else {
      last.set(k, r);
      out.push(r);
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
