/**
 * 文件的封面、每一頁的字、插圖上的字：已經做好的直接拿來用，不用重做一次（插圖是花錢請 Claude 讀的）。
 * 舊的記在「哪一個檔案」上，新的記在「檔案內容的指紋」上：同一份檔案放在好幾個地方，只有一份。
 */
import { extOfName } from "../../../packages/shared/src/links.ts";
import { extFor, readsAs } from "../../../apps/learn/src/domains/previews/kinds.ts";

export default {
  name: "previews",
  after: ["locker", "catalog", "media"],
  takes: ["learn.doc_pages", "learn.doc_imgs", "learn.ocr_cache"],
  skips: {
    "learn.file_text": "整份文件合成一大段的字：新網站直接用每一頁的字（已經搬過去），不用再存一份",
    "learn.file_scan": "把舊檔案整理進檔案庫時的盤點紀錄，早就整理完了",
  },
  run(m) {
    const { learn } = m.old;
    // 新的檔案清單（雲端檔案那一區已經搬好，縮圖也記在上面）。
    const blobs = m.now_all("learn", "SELECT hash, key, type, thumb_key FROM blobs");
    const there = new Set(blobs.map((b) => b.hash));
    // 舊檔案的位置沒有副檔名：從檔名看。
    const names = new Map();
    for (const r of learn.all("SELECT blob_hash AS h, name FROM locker_items WHERE blob_hash <> '' UNION ALL SELECT blob_hash, name FROM lesson_attachments WHERE blob_hash <> ''")) if (extOfName(r.name ?? "") && !names.has(r.h)) names.set(r.h, r.name);
    const read = new Map(learn.all("SELECT blob_hash AS h, MAX(dtext = 1) AS ok, MAX(dtext_pages) AS pages FROM locker_items WHERE blob_hash <> '' AND kind = 'file' GROUP BY 1").map((r) => [r.h, r]));
    const hashOf = new Map(learn.all("SELECT id, blob_hash AS h FROM locker_items WHERE blob_hash <> ''").map((r) => [r.id, r.h]));

    // ── 每一份檔案做到哪裡：以前沒做成的，換新的方法再試一次 ──
    const rows = blobs.map((b) => {
      const ext = extFor(names.get(b.hash) ?? b.key, b.type);
      const had = read.get(b.hash);
      return { hash: b.hash, ext, cover: ext && !b.thumb_key ? 0 : 1, text: readsAs(ext) && !had?.ok ? 0 : 1, pages: had?.pages ?? 0, at: m.now };
    });
    m.put("learn", "previews", rows);

    // ── 每一頁的字、每一頁有哪幾張插圖：同一份檔案有兩個人放的，用第一個 ──
    const from = new Map();
    const mine = (id) => {
      const h = hashOf.get(id);
      if (!h || !there.has(h)) return null;
      if (!from.has(h)) from.set(h, id);
      return from.get(h) === id ? h : null;
    };
    m.put("learn", "preview_pages", learn.all("SELECT item_id, page, text FROM doc_pages ORDER BY item_id, page").flatMap((r) => {
      const hash = mine(r.item_id);
      return hash ? [{ hash, page: r.page, text: r.text ?? "" }] : [];
    }));
    const at = new Map();
    const pics = learn.all("SELECT item_id, page, hash FROM doc_imgs ORDER BY item_id, page, rowid").flatMap((r) => {
      const hash = mine(r.item_id);
      if (!hash) return [];
      const key = `${hash}#${r.page}`;
      at.set(key, (at.get(key) ?? -1) + 1);
      return [{ hash, page: r.page, pos: at.get(key), pic: r.hash }];
    });
    m.put("learn", "preview_pics", pics);
    // ── 插圖上的字：讀過的 1,471 張全部留著 ──
    const used = new Set(pics.map((p) => p.pic));
    m.put("learn", "pic_texts", learn.rows("ocr_cache").filter((r) => used.has(r.hash)).map((r) => ({ pic: r.hash, state: r.status === "done" ? "done" : "queued", text: r.text ?? "", tries: r.tries ?? 0, at: m.iso(r.at) ?? m.now })));
    const left = rows.filter((r) => r.ext && !r.cover).length;
    if (left) m.note(`${left} 個檔案還沒有封面，上線以後會自動在背景補（每天有上限，不會多花錢）`);
  },
  check(m) {
    const { learn } = m.old;
    m.same("檔案", m.count("learn", "previews"), m.count("learn", "blobs"));
    // 每一頁的字一個都不能少：用舊的檔案一頁一頁對。
    const now = new Map(m.now_all("learn", "SELECT hash, page, text FROM preview_pages").map((r) => [`${r.hash}#${r.page}`, r.text]));
    const old = learn.all("SELECT i.blob_hash AS h, p.page, p.text FROM doc_pages p JOIN locker_items i ON i.id = p.item_id WHERE i.blob_hash <> ''");
    m.same("字和舊的不一樣的有幾頁", old.filter((r) => now.get(`${r.h}#${r.page}`) !== (r.text ?? "")).length, 0);
    m.same("讀過字的插圖", m.count("learn", "pic_texts", "state = 'done'"), learn.all("SELECT COUNT(*) n FROM ocr_cache WHERE status = 'done' AND hash IN (SELECT d.hash FROM doc_imgs d JOIN locker_items i ON i.id = d.item_id WHERE i.blob_hash <> '')")[0].n);
  },
};
