/**
 * 雲端檔案（以前叫 Line 儲存櫃）：每一位的設定、資料夾、檔案、分享編號、讚、留言、點閱、動態牆看過哪些。
 * 檔案本身不動，只換資料庫裡的記法；檔案庫（課程檔案下載）的 81 筆在 library.mjs。
 */
import { createHash } from "node:crypto";
import { sameUrl } from "../../../apps/learn/src/domains/locker/save.ts";
import { httpsUrl, kindOfFile, kindOfUrl } from "../../../packages/shared/src/links.ts";
import { LOCKER_LEVELS, cleanRule } from "../../../packages/shared/src/locker.ts";

/** 檔案庫借用雲端檔案的表，主人寫這個。 */
export const LIBRARY = "fm-library";
const guest = (sub) => /^guest:[\w-]{4,64}$/.test(sub ?? "");
const LETTERS = "23456789fhkmrtwxy";
/** 還沒有分享編號的（以前第一次有人打開那一櫃才配）：照檔案編號算出來，重搬一次一樣。 */
function* codesFor(id, year) {
  const bytes = createHash("sha256").update(id).digest();
  for (let len = 3; ; len++) for (let i = 0; i + len <= bytes.length; i++) yield `${year}-${[...bytes.subarray(i, i + len)].map((b) => LETTERS[b % LETTERS.length]).join("")}`;
}

/** 誰看得到：舊的條件寫中心的名字，新的寫中心的編號。創辦人的一律「寰宇白金以上」。 */
export function levelOf(m, r, founders, owner) {
  if (founders.has(owner)) return { level: "platinum", rule_json: null };
  const level = LOCKER_LEVELS.includes(r.level) ? r.level : r.public ? "public" : "private";
  if (level !== "custom") return { level, rule_json: null };
  const old = m.json(r.level_rule, {});
  const units = (old.centers ?? []).map((x) => m.unit(x)).filter(Boolean);
  if (units.length < (old.centers ?? []).length) m.note(`「${r.name}」自訂了誰看得到，其中有中心不在會員中心的清單上，那個中心的人先看不到`);
  return { level, rule_json: cleanRule({ members: old.members, rank: old.minRank, units, people: (old.people ?? []).map((p) => m.member(p.sub)).filter(Boolean), sameCenter: old.sameCenter, sameGroup: old.sameAmg }) };
}

/** 視頻號帶進來的說明、作者、當時的互動數。以前時間寫台灣幾點，現在存世界時間。 */
function originOf(m, r) {
  const x = m.json(r.src_meta, null);
  if (!x) return null;
  const at = Date.parse(`${String(x.publishedAt ?? "").trim().replace(" ", "T")}+08:00`);
  return { url: x.url || r.url || "", ...(x.caption ? { caption: x.caption } : {}), ...(x.author ? { author: x.author } : {}), ...(Number.isNaN(at) ? {} : { at: new Date(at).toISOString() }), ...(x.counts?.length ? { counts: x.counts } : {}), ...(x.extra?.length ? { extra: x.extra } : {}) };
}
export const kindOf = (r) => {
  if (r.kind === "image" || r.kind === "video") return r.kind;
  const u = r.kind === "link" ? httpsUrl(r.url) : null;
  return u ? kindOfUrl(u) : r.kind === "link" ? "web" : kindOfFile(r.name ?? "", r.mime ?? "").kind;
};
/** 擋重複：有網址的看網址（下載成影片的視頻號也是），其他看內容。 */
export const sameOf = (r) => {
  const u = httpsUrl(r.url);
  return u ? sameUrl(u) : r.content_hash || r.blob_hash || (r.url ?? "");
};

export default {
  name: "locker",
  after: ["people", "catalog", "settings", "walk"],
  takes: ["learn.lockers", "learn.locker_folders", "learn.locker_items", "learn.locker_share_alias", "learn.locker_quota_overrides", "learn.locker_item_likes", "learn.locker_comments", "learn.file_blobs", "learn.file_trash", "learn.space_events"],
  skips: {
    "learn.locker_share_seq": "以前的流水號發到第幾號；現在的編號是隨機的，不用記",
    "learn.locker_members": "共同協作：2026-12-16 已經拿掉",
    "learn.locker_item_photos": "一則多張照片：做到一半沒有上線的功能，一筆都沒有",
    "learn.space_hides": "動態牆的「不想看」：2026-12-16 已經拿掉，一筆都沒有",
    "learn.space_saves": "動態牆的「稍後看」：改成放進我的最愛，一筆都沒有",
    "learn.locker_wechat_members": "用微信傳檔案的試用名單：微信那條路已經停用",
    "learn.locker_bind_requests": "用微信傳檔案的綁定申請：微信那條路已經停用，一筆都沒有",
    "learn.wechat_state": "微信的通行證和 QR 碼，已經過期；微信那條路已經停用",
  },
  skipSettings: {
    "ui_config.app.lockerVideoMaxHeight": "以前會把影片壓小；現在保留原本的影片，不壓",
    "ui_config.app.lockerVideoKbps": "同上（影片壓縮的設定）",
    "ui_config.app.lockerVideoFps": "同上（影片壓縮的設定）",
    "ui_config.app.lockerLevelTitles": "自己改「誰看得到」的名稱：從來沒有改過，整個拿掉",
    "ui_config.app.lockerQuotaGb": "更早一版「每個人一樣多」的容量，已經被「照獎銜」取代",
    locker_platinum_badge: "白金獎章圖的暫存網址，新網站自己重新抓",
    locker_duration_cursor: "以前補影片長度的背景工作做到哪裡，已經做完",
    locker_tr_job: "以前轉逐字稿的背景工作做到哪裡，是空的",
  },
  run(m) {
    const { learn } = m.old;
    const founders = new Set(m.setting("founders", []).map((x) => m.member(x)).filter(Boolean));
    const lost = { files: 0, codes: 0 };

    // ── 同一份內容只存一份：以前縮圖有的記在檔案上、有的記在這裡，現在都記在這裡 ──
    const thumbs = new Map();
    for (const r of learn.all("SELECT blob_hash h, thumb_key t FROM locker_items WHERE blob_hash <> '' AND thumb_key <> '' ORDER BY created_at")) if (!thumbs.has(r.h)) thumbs.set(r.h, r.t);
    const blobs = new Map(learn.rows("file_blobs").map((r) => [r.hash, { hash: r.hash, key: r.r2_key, thumb_key: r.thumb_key || thumbs.get(r.hash) || null, bytes: r.bytes ?? 0, type: r.mime ?? "", by_id: m.member(r.created_by) ?? "", created_at: m.iso(r.created_at) ?? m.now }]));
    m.put("learn", "blobs", [...blobs.values()]);

    // ── 每一位的設定：以前每個人登入就有一列，現在用到才有 ──
    const prefs = new Map(learn.all("SELECT member_sub, locker_scope, locker_terms FROM member_prefs").map((r) => [m.member(r.member_sub), r]));
    const quota = new Map(learn.rows("locker_quota_overrides").map((r) => [m.member(r.member_sub), r]));
    const own = new Map();
    const choice = (v) => {
      const x = m.json(v, null);
      return x?.level ? { level: x.level, ...(x.level === "custom" ? { rule: levelOf(m, { level: "custom", level_rule: JSON.stringify(x.rule ?? {}), name: "新檔案的預設" }, new Set(), "").rule_json } : {}) } : null;
    };
    for (const r of learn.all("SELECT * FROM lockers ORDER BY created_at")) {
      const id = m.member(r.owner_sub);
      if (!id) continue;
      const p = prefs.get(id);
      const q = quota.get(id);
      const was = own.get(id);
      own.set(id, {
        member_id: id, slug: was?.slug || r.slug || null, code_ok: was?.code_ok || r.code_ok ? 1 : 0, terms: p?.locker_terms ?? 0, def_line_json: choice(r.def_line) ?? was?.def_line_json ?? null, def_upload_json: choice(r.def_upload) ?? was?.def_upload_json ?? null,
        scope: p?.locker_scope === "all" ? "all" : "mine", quota_gb: q?.gb ?? null, quota_note: q?.note ?? "", created_at: was?.created_at ?? m.iso(r.created_at) ?? m.now,
      });
    }
    // 沒有打開過雲端檔案、但看過使用規則或被指定過容量的人。
    for (const id of [...prefs.keys(), ...quota.keys()]) {
      const [p, q] = [prefs.get(id), quota.get(id)];
      if (id && !own.has(id) && (p?.locker_terms || p?.locker_scope === "all" || q)) own.set(id, { member_id: id, slug: null, code_ok: 0, terms: p?.locker_terms ?? 0, def_line_json: null, def_upload_json: null, scope: p?.locker_scope === "all" ? "all" : "mine", quota_gb: q?.gb ?? null, quota_note: q?.note ?? "", created_at: m.now });
    }
    m.put("learn", "lockers", [...own.values()]);

    // ── 資料夾 ──
    const dirs = new Map();
    for (const r of learn.rows("locker_folders")) {
      const owner = m.member(r.owner_sub);
      if (!owner) m.skip("雲端檔案的資料夾", r.id, r.name, "主人已經不是會員");
      else dirs.set(r.id, { id: r.id, owner_id: owner, parent_id: r.parent_id ?? "", name: r.name, slug: r.slug || null, ...levelOf(m, r, founders, owner), by_id: m.member(r.created_by) ?? owner, created_at: m.iso(r.created_at) ?? m.now });
    }
    // 「聊天檔案」固定私密；上一層已經不在的放到最外層。
    for (const d of dirs.values()) {
      if (d.id.startsWith("chat-")) Object.assign(d, { level: "private", rule_json: null });
      if (d.parent_id && dirs.get(d.parent_id)?.owner_id !== d.owner_id) d.parent_id = "";
    }
    m.put("learn", "locker_folders", [...dirs.values()]);

    // ── 檔案（回收桶裡的也搬，30 天內還拿得回來）──
    const tagName = new Map([...learn.all("SELECT id, name FROM brand_logos"), ...learn.all("SELECT id, name FROM file_cats")].map((r) => [r.id, r.name]));
    const tags = Map.groupBy(learn.all("SELECT item_id, brand_id FROM file_brands ORDER BY sort_at"), (r) => r.item_id);
    const binned = learn.rows("file_trash").filter((r) => r.owner_sub !== LIBRARY).map((r) => ({ ...m.json(r.row, {}), trash: r }));
    const files = new Map();
    const codes = new Map();
    const refs = new Set();
    const counts = [];
    let fixed = 0;
    for (const r of [...learn.all("SELECT * FROM locker_items WHERE owner_sub <> ? ORDER BY created_at", LIBRARY), ...binned]) {
      const owner = m.member(r.owner_sub);
      const u = r.r2_key ? null : httpsUrl(r.url);
      if (!owner || (!r.r2_key && !u)) {
        lost.files++;
        m.skip("雲端檔案", r.id, r.name, owner ? "沒有檔案也沒有網址，舊網站也打不開" : "主人已經不是會員");
        continue;
      }
      const at = m.iso(r.created_at) ?? m.now;
      const blob = blobs.get(r.blob_hash);
      const level = levelOf(m, r, founders, owner);
      if (founders.has(owner) && r.level !== "platinum") fixed++;
      const origin = originOf(m, r);
      const marks = [...new Set([...(m.json(r.src_meta, {})?.tags ?? []), ...(tags.get(r.id) ?? []).map((t) => tagName.get(t.brand_id))].filter(Boolean))];
      let code = r.share_code?.toLowerCase();
      if (!code || codes.has(`${owner}|${code}`)) for (code of codesFor(r.id, m.twDay(at).slice(0, 4))) if (!codes.has(`${owner}|${code}`)) break;
      codes.set(`${owner}|${code}`, r.id);
      const ref = r.src_ref && !refs.has(`${owner}|${r.src_ref}`) ? r.src_ref : null;
      if (ref) refs.add(`${owner}|${ref}`);
      const lostGrab = r.grab === "wait" || r.grab === "work";
      files.set(r.id, {
        id: r.id, owner_id: owner, folder_id: dirs.get(r.folder_id)?.owner_id === owner ? r.folder_id : "", kind: kindOf(r), name: r.name || "檔案",
        file_key: r.r2_key ? (blob?.key ?? r.r2_key) : null, hash: blob ? r.blob_hash : null, thumb_key: r.r2_key && blob ? null : r.thumb_key || null, same: sameOf(r), url: r.url || null, embed_url: r.embed_url || null,
        mime: r.mime ?? "", bytes: r.bytes ?? 0, bytes_in: r.bytes_before || r.bytes || 0, width: r.width ?? 0, height: r.height ?? 0, seconds: Math.round(r.duration_sec ?? 0),
        ...level, pending: r.level_pending && !founders.has(owner) ? 1 : 0, source: r.source === "line" ? "line" : r.source === "chat" || String(r.folder_id).startsWith("chat-") ? "chat" : "upload", src_ref: ref, code, taken_on: r.taken_at ? m.twDay(r.taken_at) : null,
        // 以前補過的不再重做（不花 AI）；只有預覽圖還掛在別人網站上的連結，重新抓一張存在自己這裡。
        todo: u && !r.thumb_key && r.ext_thumb ? "p" : "",
        grab: r.grab === "fail" || lostGrab ? "fail" : "", grab_note: lostGrab ? "搬家的時候還沒下載完，請按「重新下載」" : (r.grab_note ?? ""),
        told: 1, by_id: m.member(r.created_by) ?? owner, created_at: at, updated_at: at, deleted_at: r.trash ? (m.iso(r.trash.deleted_at) ?? m.now) : null, deleted_by: r.trash ? (m.member(r.trash.by_sub) ?? owner) : null,
        origin_json: origin, tags_json: marks.length ? marks : null, body: r.body || [origin?.caption, origin?.author].filter(Boolean).join("\n").slice(0, 20_000),
      });
    }
    if (fixed) m.note(`寰宇創辦人的 ${fixed} 個舊檔案（規定還沒定案以前存的）一起改成「寰宇白金以上」`);
    m.put("learn", "locker_files", [...files.values()]);

    // ── 分享編號：發出去過的每一種都要打得開（現在的、五個字的、最早的流水號）──
    const late = new Map(learn.all("SELECT owner_sub, share_no no, id FROM locker_items WHERE share_no <> '' AND owner_sub <> ?", LIBRARY).map((r) => [`${m.member(r.owner_sub)}|${r.no.toLowerCase()}`, r.id]));
    for (const r of learn.rows("locker_share_alias")) {
      const owner = m.member(r.owner_sub);
      const waiting = r.item_id.startsWith("L") && learn.one("SELECT 1 x FROM line_inbox WHERE message_id = ? AND status NOT IN ('done', 'skip')", r.item_id.slice(1));
      if (owner && (files.has(r.item_id) || waiting)) late.set(`${owner}|${r.code.toLowerCase()}`, r.item_id);
      else lost.codes++, m.skip("雲端檔案的分享網址", r.code, r.code, "那個檔案已經刪除，舊網站也打不開");
    }
    for (const [k, id] of late) if (!codes.has(k) && (files.has(id) || id.startsWith("L"))) codes.set(k, id);
    m.put("learn", "locker_codes", [...codes].map(([k, file_id]) => ({ owner_id: k.slice(0, k.lastIndexOf("|")), code: k.slice(k.lastIndexOf("|") + 1), file_id })));

    // ── 圖上的字（以前 AI 讀過的，不用再花一次）──
    const had = new Set(m.now_all("learn", "SELECT image FROM image_texts").map((r) => r.image));
    const texts = new Map();
    for (const r of learn.all("SELECT * FROM locker_items WHERE kind = 'image' AND ocr_status IN ('done', 'skip') AND owner_sub <> ?", LIBRARY)) {
      const image = files.get(r.id)?.file_key;
      if (image && !had.has(image)) texts.set(image, { image, kind: "poster", state: "done", text: r.ocr_text ?? "", happened_on: r.event_date || null, at: m.iso(r.ocr_at) ?? m.now });
    }
    m.put("learn", "image_texts", [...texts.values()]);

    // ── 讚、留言、點閱 ──
    const likes = new Map();
    for (const r of learn.rows("locker_item_likes")) {
      const who = m.member(r.member_sub);
      if (who && files.has(r.item_id)) likes.set(`${r.item_id}|${who}`, { kind: "file", target_id: r.item_id, member_id: who, at: m.iso(r.created_at) ?? m.now });
    }
    m.put("learn", "likes", [...likes.values()]);
    const said = new Map();
    for (const r of learn.all("SELECT * FROM locker_comments ORDER BY created_at")) {
      const who = guest(r.member_sub) ? r.member_sub : m.member(r.member_sub);
      if (!files.has(r.item_id)) continue; // 檔案庫的在 library.mjs
      if (!who || (r.parent_id && !said.has(r.parent_id))) {
        m.skip("雲端檔案的留言", r.id, r.body, who ? "原本的留言已經不在" : "留言的人已經不是會員");
        continue;
      }
      const marks = m.json(r.mentions, []).filter((x) => typeof x === "string").map((name) => ({ name, ...(m.maps.personOf(name) ? { p: m.maps.personOf(name) } : {}) }));
      said.set(r.id, { id: r.id, kind: "file", target_id: r.item_id, parent_id: r.parent_id, member_id: who, guest_name: guest(r.member_sub) ? (r.member_name ?? "") : "", body: r.body, mentions_json: marks, net_hash: r.net_hash ?? "", created_at: m.iso(r.created_at) ?? m.now, edited_at: m.iso(r.edited_at) });
    }
    m.put("learn", "comments", [...said.values()]);
    const of = (list) => Map.groupBy(list, (x) => x.target_id);
    const [liked, talked] = [of([...likes.values()]), of([...said.values()])];
    const seen = new Map(learn.all("SELECT id, views, guest_likes g FROM locker_items WHERE owner_sub <> ?", LIBRARY).map((r) => [r.id, r]));
    for (const id of files.keys()) {
      const x = { kind: "file", target_id: id, likes: liked.get(id)?.length ?? 0, guest_likes: seen.get(id)?.g ?? 0, comments: talked.get(id)?.length ?? 0, views: seen.get(id)?.views ?? 0 };
      if (x.likes || x.guest_likes || x.comments || x.views) counts.push(x);
    }
    m.put("learn", "counts", counts);

    // ── 動態牆：每個人每一則只留「停最久的一次、有沒有點進去、最後一次」（推薦用；超過 90 天的本來就會清掉）──
    const since = new Date(Date.parse(m.now) - 90 * 86_400_000).toISOString();
    const walls = new Map();
    for (const r of learn.all("SELECT * FROM space_events")) {
      const [who, at] = [m.member(r.sub), m.iso(r.at) ?? ""];
      if (!who || !files.has(r.item_id) || at < since) continue;
      const k = `${who}|${r.item_id}`;
      const x = walls.get(k) ?? { member_id: who, file_id: r.item_id, sec: 0, opened: 0, at: "" };
      walls.set(k, { ...x, sec: Math.max(x.sec, r.kind === "dwell" ? (r.sec ?? 0) : 0), opened: x.opened || r.kind === "open" ? 1 : 0, at: x.at > at ? x.at : at });
    }
    m.put("events", "channel_seen", [...walls.values()]);

    // ── 設定 ──
    const app = (k, def) => m.setting(`ui_config.app.${k}`, def);
    m.putSetting("locker", {
      minRank: app("lockerMinRank", "Percent_3"), tiers: app("lockerTiers", []), bonus: app("lockerLevelBonus", []), fileMaxMb: app("lockerFileMaxMb", 200), menu: app("lockerMenuOrder", []),
      photo: { format: app("lockerImgFormat", "avif"), quality: app("lockerImgQuality", 60), maxSide: app("lockerImgMaxSide", 4096) },
    });
    Object.assign(m.maps, { lockerFiles: files, lockerLost: lost });
  },
  check(m) {
    const { learn } = m.old;
    const was = (table, where = "1 = 1", what = "COUNT(*)") => learn.one(`SELECT ${what} n FROM ${table} WHERE ${where}`).n;
    const mine = `owner_sub <> '${LIBRARY}'`;
    const { lockerLost: lost } = m.maps;
    m.same("雲端檔案", m.count("learn", "locker_files", "owner_id <> 'depot'"), was("locker_items", mine) + was("file_trash", mine) - lost.files);
    m.same("分享編號（五個字的）", m.count("learn", "locker_codes", "length(code) = 10"), was("locker_share_alias") - lost.codes);
    m.same("檔案庫的檔案", m.count("learn", "blobs"), was("file_blobs"));
    m.same("找不到檔案的（應該是 0）", m.count("learn", "locker_files", "file_key IS NOT NULL AND hash IS NULL"), was("locker_items", `${mine} AND r2_key <> '' AND COALESCE(blob_hash, '') = ''`));
    m.same("沒有縮圖的照片（應該和以前一樣多）", m.now_all("learn", "SELECT COUNT(*) n FROM locker_files f LEFT JOIN blobs b ON b.hash = f.hash WHERE f.kind = 'image' AND f.deleted_at IS NULL AND COALESCE(f.thumb_key, b.thumb_key) IS NULL")[0].n, was("locker_items", `${mine} AND kind = 'image' AND COALESCE(thumb_key, '') = ''`));
    m.same("點閱數", m.now_all("learn", "SELECT COALESCE(SUM(views), 0) n FROM counts WHERE kind = 'file'")[0].n, lost.files ? m.now_all("learn", "SELECT COALESCE(SUM(views), 0) n FROM counts WHERE kind = 'file'")[0].n : was("locker_items", mine, "COALESCE(SUM(views), 0)"));
    m.same("創辦人的檔案不是「寰宇白金以上」的（應該是 0）", m.now_all("learn", "SELECT COUNT(*) n FROM locker_files WHERE level <> 'platinum' AND owner_id IN (SELECT value FROM json_each(?))", JSON.stringify(m.setting("founders", []).map((x) => m.member(x))))[0].n, 0);
    m.same("會再叫 AI 讀一次的（應該是 0）", m.count("learn", "locker_files", "todo LIKE '%d%'"), 0);
    m.same("會再通知訂閱者的（應該是 0）", m.count("learn", "locker_files", "told = 0"), 0);
  },
};
