/** Google 雲端的檔案：真正多大、哪一種；線上文件不混進來；捷徑換成真的檔案；以前就在站上的一輪補 50 個。 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { blankLesson, blankSync, type CoursePage, type DepotFiles, type FileDoc, type FoundList, type Probe, type StudioCourse, type SyncDone, studioId } from "../src/shared.ts";
import { net } from "../src/kernel/net.ts";
import { type World, world } from "./world.ts";

const real = net.fetch;
afterEach(() => void (net.fetch = real));
const env = { GOOGLE_DRIVE_API_KEY: "k" };
const [PPTX, DOC, SHORT, FOLDER] = ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/vnd.google-apps.document", "application/vnd.google-apps.shortcut", "application/vnd.google-apps.folder"];
const MB12 = 12_582_912;
type About = { id: string; name: string; mimeType: string; size?: string; webViewLink?: string; createdTime?: string; shortcutDetails?: { targetId: string; targetMimeType: string } };
/** 簡報檔的網址長得和 Google 簡報一樣（真的 Google 就是這樣回）。 */
const pptx = (id: string, name: string, size = MB12): About => ({ id, name, mimeType: PPTX, size: String(size), webViewLink: `https://docs.google.com/presentation/d/${id}/edit?usp=drivesdk&rtpof=true&sd=true`, createdTime: "2026-12-26T01:00:00Z" });
const TREE: Record<string, About[]> = {
  demoFolder000001: [
    pptx("demoPptx00001", "2026-12-21 | 產品培訓.pptx"),
    { id: "demoDocs00001", name: "2026-12-21 | 公告內容 PPT", mimeType: DOC, size: "1024", webViewLink: "https://docs.google.com/document/d/demoDocs00001/edit", createdTime: "2026-12-26T01:00:00Z" },
    { id: "demoShort0001", name: "十一月講義.pdf", mimeType: SHORT, shortcutDetails: { targetId: "demoPdf000001", targetMimeType: "application/pdf" }, createdTime: "2026-12-26T01:00:00Z" },
    { id: "demoShort0002", name: "2026-12-21 | 產品培訓.pptx", mimeType: SHORT, shortcutDetails: { targetId: "demoPptx00001", targetMimeType: PPTX } },
    { id: "demoShort0003", name: "沒開放的.pdf", mimeType: SHORT, shortcutDetails: { targetId: "demoShut00001", targetMimeType: "application/pdf" }, createdTime: "2026-12-26T01:00:00Z" },
    { id: "demoShort0004", name: "回上一層", mimeType: SHORT, shortcutDetails: { targetId: "demoFolder000001", targetMimeType: FOLDER } },
    { id: "demoShort0005", name: "公告捷徑", mimeType: SHORT, shortcutDetails: { targetId: "demoDocs00001", targetMimeType: DOC } },
  ],
};
const ONE: Record<string, About> = {
  demoPdf000001: { id: "demoPdf000001", name: "原本的檔名.pdf", mimeType: "application/pdf", size: "2097152", webViewLink: "https://drive.google.com/file/d/demoPdf000001/view", createdTime: "2026-11-02T01:00:00Z" },
};
for (const f of TREE.demoFolder000001!) ONE[f.id] = f;
/** 假的 Google 雲端；回傳問過哪幾個檔案。 */
function google(answer: (id: string) => About | number = (id) => ONE[id] ?? 404): string[] {
  const asked: string[] = [];
  net.fetch = (async (input: string) => {
    const u = new URL(input);
    if (u.pathname === "/drive/v3/files") return Response.json({ files: TREE[/'(\w+)' in parents/.exec(u.searchParams.get("q") ?? "")?.[1] ?? ""] ?? [] });
    const id = u.pathname.split("/").at(-1)!;
    if (id === "demoFolder000001") return Response.json({ name: "白金下載" });
    asked.push(id);
    const got = answer(id);
    return typeof got === "number" ? new Response("{}", { status: got }) : Response.json(got);
  }) as typeof net.fetch;
  return asked;
}
async function cron(w: World): Promise<void> {
  await w.app.queue({ messages: [{ id: "", body: { cron: "media.sizes" }, attempts: 1, timestamp: new Date(), ack() {}, retry() {} }] } as never, w.env, w.exec);
  await w.drain(true);
}
const URL_OF = "https://drive.google.com/drive/folders/demoFolder000001";
const linkTo = (name: string, url: string): FileDoc => ({ id: studioId("f"), main: true, name, kind: "link", type: "", key: null, hash: null, url, size: 0, mime: "" });
/** 課程頁上每一個檔案多大。 */
const shown = async (w: World, id: string) => Object.fromEntries((await w.as("super").get<CoursePage>(`/courses/${id}`)).body.lessons.map((l) => [l.title, l.files[0]!]));

test("匯入雲端資料夾：線上文件不混進來、捷徑換成真的檔案，大小、日期照真的；發布後課程頁、檔案下載、編輯頁都看得到", async () => {
  const w = await world({ env });
  const s = w.as("super");
  google();
  const got = (await s.post<FoundList>("/imports/read", { url: URL_OF })).body;
  assert.deepEqual(
    got.items.map((x) => [x.title, x.what, x.file!.size, x.on]),
    [
      ["2026-12-21 | 產品培訓", "ppt", MB12, "2026-12-21"],
      ["2026-12-21 | 公告內容 PPT", "google_docs", 0, "2026-12-21"],
      ["十一月講義", "pdf", 2_097_152, "2026-11-02"],
      ["沒開放的", "pdf", 0, "2026-12-26"],
    ],
    "同一個檔案又放捷徑只算一個；指回自己的資料夾不會一直繞",
  );
  assert.equal(got.items[2]!.file!.url, "https://drive.google.com/file/d/demoPdf000001/view");
  const made = (await s.post<SyncDone>("/imports/syncs", { url: URL_OF, course: "c-new", label: "", block: "", rule: blankSync(), every: 7, weekday: null, skip: [] })).body;
  assert.equal(made.added, 3, "什麼都沒挑：線上文件一樣不加");
  const x = (await s.get<StudioCourse>("/studio/courses/c-new")).body;
  const l = Object.values(x.doc.lessons).find((v) => v.title === "2026-12-21 | 產品培訓")!;
  assert.deepEqual([l.on, l.files[0]!.type, x.sizes], ["2026-12-21", "ppt", { demoPptx00001: MB12, demoPdf000001: 2_097_152 }], "標題的日期留著，哪一天也照它");
  assert.equal(Object.values(x.doc.lessons).some((v) => v.title.includes("公告")), false);
  assert.equal(w.one("SELECT happened_on FROM lessons WHERE id = ?", l.id).happened_on, "2026-12-21");
  assert.equal(((await s.post<SyncDone>(`/imports/syncs/${made.item.id}/run`, {})).body).added, 0, "以後自動檢查也不加");
  const page = await shown(w, "c-new");
  assert.deepEqual([page["2026-12-21 | 產品培訓"]!.size, page["2026-12-21 | 產品培訓"]!.type, page["沒開放的"]!.size], [MB12, "ppt", 0]);
  await s.post("/studio/courses/c-new/publish", { edits: { "c.inDepot": [false, true] } });
  const depot = (await s.get<DepotFiles>("/depot/files?folder=c:c-new")).body.items;
  assert.equal(depot.find((f) => f.name === "2026-12-21 | 產品培訓")!.size, MB12);
});

test("貼上一個雲端檔案：名稱、種類、大小照 Google 說的；發布後不用等就看得到", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const asked = google();
  const p = (await s.post<Probe>("/studio/probe", { url: "https://docs.google.com/presentation/d/demoPptx00001/edit" })).body;
  assert.deepEqual([p.title, p.on, p.file!.type, p.file!.size], ["2026-12-21 | 產品培訓", "2026-12-21", "ppt", MB12]);
  const doc = (await s.post<Probe>("/studio/probe", { url: "https://docs.google.com/document/d/demoDocs00001/edit" })).body;
  assert.deepEqual([doc.file!.type, doc.file!.size], ["google_docs", 0], "線上文件回的 1 KB 不是真的大小");
  // 沒有先讀過就放進來的（從別的地方帶進來的連結）：發布後馬上去問。
  const was = (await s.get<StudioCourse>("/studio/courses/c-new")).body.doc;
  const put = [blankLesson(studioId("l"), { title: "貼的", files: [p.file!] }), blankLesson(studioId("l"), { title: "沒讀過", files: [linkTo("講義", "https://drive.google.com/file/d/demoPdf000001/view")] })];
  assert.equal((await s.post("/studio/courses/c-new/publish", { edits: { ...Object.fromEntries(put.map((l) => [`l:${l.id}`, [null, l]])), order: [was.order, [...put.map((l) => l.id), ...was.order]] } })).status, 200);
  assert.equal((await shown(w, "c-new"))["貼的"]!.size, MB12);
  asked.length = 0;
  await w.drain(true);
  assert.deepEqual(asked, ["demoPdf000001"], "問過的不重複問");
  assert.equal((await shown(w, "c-new"))["沒讀過"]!.size, 2_097_152);
});

test("以前就在站上的連結：一輪最多問 50 個，問到的、沒開放的、線上文件都記住；Google 沒回答的最多問三次", async () => {
  const w = await world({ env });
  const les = w.one("SELECT id FROM lessons WHERE course_id = 'c-new' LIMIT 1").id;
  const add = (n: number, id: string) => w.env.DB.raw.exec(`INSERT INTO attachments (id, lesson_id, main, pos, name, kind, type, url, size, by_id, created_at) VALUES ('old${n}', '${les}', 0, ${n + 10}, '舊的${n}', 'link', 'ppt', 'https://docs.google.com/presentation/d/${id}/edit', 0, 'super', '2026-01-01')`);
  const idOf = (n: number) => `demoOld${String(n).padStart(6, "0")}`;
  for (let i = 0; i < 60; i++) add(i, idOf(i));
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1 WHERE k = 'catalog'");
  const asked = google((id) => (id === idOf(0) ? 404 : id === idOf(1) ? { id, name: "線上", mimeType: DOC, size: "1024" } : id === idOf(2) ? 500 : pptx(id, "舊簡報.pptx")));
  await cron(w);
  assert.equal(asked.length, 50);
  await cron(w);
  assert.equal(new Set(asked).size, 60);
  assert.equal(asked.length, 60);
  await cron(w);
  assert.equal(asked.length, 60, "都記住了，不再問");
  const kinds = Object.fromEntries(w.all("SELECT kind, COUNT(*) n FROM drive_files GROUP BY kind").map((r) => [r.kind, r.n]));
  assert.deepEqual(kinds, { file: 57, online: 1, shut: 1, wait: 1 });
  const x = (await w.as("super").get<StudioCourse>("/studio/courses/c-new")).body;
  assert.equal(Object.keys(x.sizes).length, 57);
  // 沒回答的隔天再問，三次就停。
  for (let i = 0; i < 5; i++) {
    w.env.DB.raw.exec("UPDATE drive_files SET at = '2020-01-01T00:00:00.000Z'");
    await cron(w);
  }
  assert.equal(asked.filter((id) => id === idOf(2)).length, 3);
  assert.equal(asked.length, 62);
});

test("沒有設定金鑰：什麼都不問，也不算次數", async () => {
  const w = await world();
  const asked = google();
  await cron(w);
  assert.deepEqual([asked.length, w.one("SELECT COUNT(*) n FROM drive_files").n], [0, 0]);
});
