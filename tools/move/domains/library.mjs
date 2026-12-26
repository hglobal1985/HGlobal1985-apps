/**
 * 課程檔案下載（檔案庫）：每個檔案以前的編號、標籤（永久編號、圖示、短網址）、看過和下載幾次、備註、資料夾、操作紀錄。
 * 檔案庫裡的檔案都是課程教材用到的，檔案本身跟著課程搬（catalog.mjs），這裡只搬「另外加上去的」；
 * 不在任何課程裡的，才搬成直接放進檔案庫的檔案。
 */
import { httpsUrl } from "../../../packages/shared/src/links.ts";
import { LIBRARY, kindOf, levelOf, sameOf } from "./locker.mjs";

const OWNER = "depot";
/** 舊的操作 → 新的說法（packages/shared/src/log.ts）。 */
const ACTION = {
  upload: "add", link: "add", version: "swap", revert: "swap", trash: "bin", restore: "restore", purge: "purge", move: "move", brands: "tags", aud: "level",
  folder_new: "folder.add", folder_edit: "folder.edit", folder_del: "folder.remove",
};

export default {
  name: "library",
  after: ["catalog", "locker", "people"],
  takes: [
    "learn.file_uses", "learn.file_meta", "learn.file_brands", "learn.file_cats", "learn.file_tag_links", "learn.file_folders", "learn.file_versions", "learn.file_stat_days", "learn.file_log", "learn.tag_requests", "learn.keywords",
  ],
  skips: {
    "learn.file_legacy": "以前盤點出來的重複檔案放在哪裡；新網站每天自己對一次有沒有沒人用的檔案",
    "learn.file_uploads": "傳到一半的檔案，重新傳就好",
    "learn.file_upload_parts": "傳到一半的檔案，重新傳就好",
  },
  run(m) {
    const { learn } = m.old;
    const founders = new Set(m.setting("founders", []).map((x) => m.member(x)).filter(Boolean));
    const blobs = new Map(m.now_all("learn", "SELECT hash, key FROM blobs").map((r) => [r.hash, r.key]));

    // ── 舊編號 → 現在是哪一筆教材的檔案（主要教材優先）──
    const alive = new Set(m.now_all("learn", "SELECT id FROM attachments WHERE kind = 'file'").map((r) => r.id));
    const at = new Map();
    for (const r of learn.all("SELECT item_id, ref_id FROM file_uses WHERE kind IN ('attachment', 'extra') ORDER BY kind, created_at")) if (alive.has(r.ref_id) && !at.has(r.item_id)) at.set(r.item_id, r.ref_id);
    const all = learn.all("SELECT * FROM locker_items WHERE owner_sub = ? ORDER BY created_at", LIBRARY);
    const binned = learn.rows("file_trash").filter((r) => r.owner_sub === LIBRARY).map((r) => ({ ...m.json(r.row, {}), trash: r }));
    m.put("learn", "depot_old", all.filter((r) => at.has(r.id)).map((r) => ({ id: r.id, file_id: at.get(r.id) })));

    // ── 資料夾 ──
    const meta = new Map(learn.rows("file_meta").map((r) => [r.item_id, r]));
    const dirs = new Map(learn.rows("file_folders").map((r) => [r.id, { id: r.id, owner_id: OWNER, parent_id: r.parent_id ?? "", name: r.name, slug: null, ...allowed(levelOf(m, r, new Set(), "")), by_id: m.member(r.created_by) ?? "", created_at: m.iso(r.created_at) ?? m.now }]));
    for (const d of dirs.values()) if (d.parent_id && !dirs.has(d.parent_id)) d.parent_id = "";
    m.put("learn", "locker_folders", [...dirs.values()]);
    const dirOf = (id) => (dirs.has(meta.get(id)?.folder_id) ? meta.get(id).folder_id : "");

    // ── 不在任何課程裡的：直接放進來的檔案 ──
    const own = new Map();
    let broken = 0;
    for (const r of [...all.filter((x) => !at.has(x.id)), ...binned]) {
      const u = r.r2_key ? null : httpsUrl(r.url);
      if (!r.r2_key && !u) {
        broken++;
        m.skip("檔案庫的檔案", r.id, r.name, "沒有檔案也沒有網址，舊網站也打不開");
        continue;
      }
      const [when, by] = [m.iso(r.created_at) ?? m.now, m.member(r.created_by) ?? ""];
      const hash = blobs.has(r.blob_hash) ? r.blob_hash : null;
      own.set(r.id, {
        id: r.id, owner_id: OWNER, folder_id: dirOf(r.id), kind: kindOf(r), name: r.name || "檔案", file_key: r.r2_key ? (blobs.get(r.blob_hash) ?? r.r2_key) : null, hash, thumb_key: hash ? null : r.thumb_key || null,
        same: sameOf(r), url: r.url || null, embed_url: r.embed_url || null, mime: r.mime ?? "", bytes: r.bytes ?? 0, bytes_in: r.bytes_before || r.bytes || 0, width: r.width ?? 0, height: r.height ?? 0, seconds: Math.round(r.duration_sec ?? 0),
        ...(founders.has(by) ? { level: "platinum", rule_json: null } : allowed(levelOf(m, r, new Set(), ""))), source: "upload", told: 1, by_id: by, created_at: when, updated_at: when,
        deleted_at: r.trash ? (m.iso(r.trash.deleted_at) ?? m.now) : null, deleted_by: r.trash ? (m.member(r.trash.by_sub) ?? by) : null,
      });
    }
    m.put("learn", "locker_files", [...own.values()]);
    const versions = learn.rows("file_versions").filter((r) => own.has(r.item_id) && blobs.has(r.blob_hash));
    m.put("learn", "depot_versions", versions.map((r) => ({ file_id: r.item_id, v: r.ver, name: r.name, kind: kindOf({ name: r.name, mime: r.mime, kind: "file" }), file_key: blobs.get(r.blob_hash), hash: r.blob_hash, mime: r.mime ?? "", bytes: r.bytes ?? 0, by_id: m.member(r.by_sub) ?? "", created_at: m.iso(r.uploaded_at) ?? m.now })));
    if (learn.count("file_versions") > versions.length) m.note(`檔案庫以前換掉的舊版本，有 ${learn.count("file_versions") - versions.length} 個是課程裡的檔案（或檔案已經不在），沒有搬：課程的檔案看課程自己的版本紀錄`);

    // ── 每個檔案另外記的：備註、資料夾、看過和下載幾次 ──
    const now = (id) => at.get(id) ?? (own.has(id) ? id : null);
    const seen = new Map();
    for (const r of [...all, ...binned]) {
      const [id, x] = [now(r.id), meta.get(r.id)];
      if (!id) continue;
      const had = seen.get(id) ?? { file_id: id, folder_id: "", note: "", views: 0, downloads: 0 };
      seen.set(id, { ...had, folder_id: at.has(r.id) ? dirOf(r.id) || had.folder_id : "", note: x?.note || had.note, views: had.views + (r.views ?? 0), downloads: had.downloads + (x?.downloads ?? 0) });
    }
    m.put("learn", "depot_files", [...seen.values()].filter((x) => x.folder_id || x.note || x.views || x.downloads));

    // ── 標籤：編號照舊（/tag/12 印在紙上也不會壞）。以前手動加的分類、關鍵字管理裡的分類也都有標籤 ──
    const cats = new Map(learn.rows("file_cats").map((r) => [r.id, r]));
    const tags = [];
    const [noOf, catNo] = [new Map(), new Map()];
    const put = (no, id, r, link) => {
      const c = cats.get(id);
      // 同名的分類只留先建的那一個；另一個編號打開的也是它。
      const twin = c && catNo.get(c.name);
      noOf.set(id, no);
      if (c && !twin) catNo.set(c.name, no);
      const lost = !c && !m.maps.brandIds.has(id); // 已經刪掉的：編號留著不給別人用，打不開（和以前一樣）
      tags.push({
        no, kind: c || lost ? "cat" : "brand", ref: c ? (twin ? `${c.name}（${id}）` : c.name) : id, slug: link?.slug || null, emoji: link?.emoji ?? "", logo_key: c?.logo_key || null, bg_key: c?.bg_key || null, bg_color: c?.bg_color ?? "", art_ver: c?.art_version ?? 0,
        same_no: twin ?? (lost ? -1 : null), old_id: c ? id : null, created_at: m.iso(c?.created_at) ?? m.now,
      });
    };
    const links = learn.all("SELECT * FROM file_tag_links ORDER BY no");
    for (const r of links) put(r.no, r.id, r, r);
    let last = links.at(-1)?.no ?? 0;
    for (const id of cats.keys()) if (!noOf.has(id)) put(++last, id);
    for (const r of learn.all("SELECT value FROM keywords WHERE kind = 'category' ORDER BY rowid")) {
      const name = r.value?.trim();
      if (!name || catNo.has(name)) continue;
      catNo.set(name, ++last);
      tags.push({ no: last, kind: "cat", ref: name, slug: null, emoji: "", logo_key: null, bg_key: null, bg_color: "", art_ver: 0, same_no: null, old_id: null, created_at: m.now });
    }
    m.put("learn", "depot_tags", tags);

    // 貼過的標籤（會員檔案上的在 locker.mjs；brand_id 空白＝「看過了、不用標籤」）。
    const marks = learn.all("SELECT b.item_id, b.brand_id FROM file_brands b JOIN locker_items i ON i.id = b.item_id WHERE i.owner_sub = ? AND b.brand_id <> ''", LIBRARY);
    const stuck = new Map();
    let off = 0;
    for (const r of marks) {
      const [id, no] = [now(r.item_id), noOf.get(r.brand_id)];
      if (id && no && !stuck.has(`${id}|${no}`)) stuck.set(`${id}|${no}`, { file_id: id, tag_no: no });
      else off++;
    }
    m.put("learn", "depot_file_tags", [...stuck.values()]);

    // ── 申請新標籤 ──
    const ms = (n) => (n ? new Date(n).toISOString() : null);
    m.put("learn", "depot_asks", learn.rows("tag_requests").filter((r) => m.member(r.by_sub)).map((r) => ({
      id: r.id, kind: r.kind === "brand" ? "brand" : "cat", name: r.name, member_id: m.member(r.by_sub), state: { pending: "wait", approved: "ok" }[r.status] ?? "no", by_id: m.member(r.decided_by) ?? "", created_at: ms(r.created_at) ?? m.now, done_at: ms(r.decided_at),
    })));

    // ── 操作紀錄：交給 admin.mjs 和其他紀錄照時間排在一起 ──
    const log = learn.all("SELECT * FROM file_log ORDER BY at, id").flatMap((r) => {
      const by = m.member(r.by_sub);
      return by && ACTION[r.action] ? [{ at: m.iso(r.at) ?? m.now, by_id: by, action: `depot.${ACTION[r.action]}`, kind: "file", target_id: now(r.item_id) ?? "", detail: [r.name, r.detail].filter(Boolean).join("：") }] : [];
    });
    m.maps.fileLog = log;
    if (log.length < learn.count("file_log")) m.note(`檔案庫的操作紀錄有 ${learn.count("file_log") - log.length} 筆沒有搬：做的人已經不是會員`);
    m.maps.library = { broken, off, own: own.size };
  },
  check(m) {
    const { learn } = m.old;
    const now = (sql, ...args) => m.now_all("learn", sql, ...args)[0].n ?? 0;
    const was = (sql, ...args) => learn.one(sql, ...args).n ?? 0;
    const x = m.maps.library;
    m.same("檔案庫的每個舊編號都找得到檔案", m.count("learn", "depot_old") + m.count("learn", "locker_files", "owner_id = 'depot'") + x.broken, was("SELECT COUNT(*) n FROM locker_items WHERE owner_sub = ?", LIBRARY) + was("SELECT COUNT(*) n FROM file_trash WHERE owner_sub = ?", LIBRARY));
    m.same("舊編號對到的檔案不在課程裡的（應該是 0）", now("SELECT COUNT(*) n FROM depot_old WHERE file_id NOT IN (SELECT id FROM attachments)"), 0);
    m.same("檔案看過幾次", now("SELECT SUM(views) n FROM depot_files"), was("SELECT SUM(views) n FROM locker_items WHERE owner_sub = ?", LIBRARY));
    m.same("檔案下載幾次", now("SELECT SUM(downloads) n FROM depot_files"), was("SELECT SUM(downloads) n FROM file_meta WHERE item_id IN (SELECT id FROM locker_items WHERE owner_sub = ?)", LIBRARY));
    m.same("標籤的編號和以前一樣", now("SELECT COUNT(*) n FROM depot_tags WHERE no IN (SELECT value FROM json_each(?))", JSON.stringify(learn.all("SELECT no FROM file_tag_links").map((r) => r.no))), learn.count("file_tag_links"));
    m.same("貼在檔案上的標籤", m.count("learn", "depot_file_tags") + x.off, was("SELECT COUNT(*) n FROM file_brands b JOIN locker_items i ON i.id = b.item_id WHERE i.owner_sub = ? AND b.brand_id <> ''", LIBRARY));
    const cats = new Set(m.now_all("learn", "SELECT ref FROM depot_tags WHERE kind = 'cat'").map((r) => r.ref));
    m.same("沒有標籤的分類（應該是 0）", learn.all("SELECT value FROM keywords WHERE kind = 'category'").filter((r) => !cats.has(r.value.trim())).length, 0);
    m.same("檔案庫的操作紀錄", m.count("learn", "audit", "kind = 'file' AND action LIKE 'depot.%'"), m.maps.fileLog.length);
    // 「關鍵字管理」裡的系列名稱：新網站的系列本身就是清單，名稱都要在。
    const series = new Set(m.now_all("learn", "SELECT name FROM series").map((r) => m.norm(r.name)));
    const gone = learn.all("SELECT value FROM keywords WHERE kind = 'series'").filter((r) => !series.has(m.norm(r.value)));
    if (gone.length) m.note(`有 ${gone.length} 個以前先建好名稱、還沒有課程在用的系列沒有搬：${gone.map((r) => r.value).join("、")}（要用的時候在後台新增系列就好）`);
  },
};
/** 檔案庫沒有「我的團隊」和「有連結的人」這兩種（檔案沒有主人）：換成登入的會員都看得到。 */
const allowed = (x) => (x.level === "team" || x.level === "link" ? { level: "custom", rule_json: { members: true } } : x);
