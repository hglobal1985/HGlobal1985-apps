/** 新增清單：發布時順便建系列、網址預覽用的資料、也放進課程檔案下載、把 Google 雲端的原始檔案搬進來。 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { type DepotFiles, type DepotHome, type FileDoc, type OriginalsGuess, type OriginalsState, type StudioCourse, type StudioDoc, type UrlInfo, blankDoc, blankLesson, diff, newSeries, studioId } from "../../../packages/shared/src/index.ts";
import { net } from "../src/kernel/net.ts";
import { type Client, world } from "./world.ts";

const real = net.fetch;
afterEach(() => void (net.fetch = real));
const env = { GOOGLE_DRIVE_API_KEY: "k" };
const link = (name: string, url: string): FileDoc => ({ id: studioId("f"), main: true, name, kind: "link", type: "", key: null, hash: null, url, size: 0, mime: "" });
const slides = (n: number) => `https://docs.google.com/presentation/d/demoSlides00${n}/edit`;
const drive = (n: number) => `https://drive.google.com/file/d/demoFile0000${n}/view`;

/** 新增一份清單；edit 改內容。 */
const create = (as: Client, edit: (d: StudioDoc) => void, id = studioId("c")) => {
  const doc = structuredClone(blankDoc({ kind: "list", title: "白金下載", head: "amway" }));
  edit(doc);
  return as.post("/studio/courses", { id, edits: diff(blankDoc(), doc) });
};
const change = async (as: Client, id: string, edit: (d: StudioDoc) => void) => {
  const was = (await as.get<StudioCourse>(`/studio/courses/${id}`)).body.doc;
  const doc = structuredClone(was);
  edit(doc);
  return as.post(`/studio/courses/${id}/publish`, { edits: diff(was, doc) });
};
const put = (d: StudioDoc, files: FileDoc[]) => {
  for (const f of files) {
    const l = blankLesson(studioId("l"), { title: f.name, files: [f] });
    d.lessons[l.id] = l;
    d.order.push(l.id);
  }
};

test("發布時順便建系列：一起成功；放在選的那一區；復原就一起收回，回收桶裡的卡拿得回來", async () => {
  const w = await world();
  const s = w.as("super");
  const r = await create(s, (d) => void (d.course.series = newSeries("示範下載專區", "gold")));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = w.one("SELECT id, name FROM series WHERE name = '示範下載專區'");
  assert.deepEqual([r.body.course.doc.course.series, r.body.course.doc.course.head, r.body.course.path], [row.id, "amway", "/gold/1"]);
  // 再開一張、打同一個名字：用原本那一個，不會有兩個。
  const two = await create(s, (d) => void ((d.course.title = "第二份"), (d.course.series = newSeries("示範下載專區"))));
  assert.deepEqual([two.body.course.doc.course.series, two.body.course.path], [row.id, "/gold/2"]);
  assert.equal(w.one("SELECT COUNT(*) n FROM series WHERE name = '示範下載專區'").n, 1);
  // 還有別的卡在用：復原第一張，系列留著；兩張都復原才收回。
  await s.post(`/undo/${two.body.undo.id}`);
  assert.equal(w.one("SELECT COUNT(*) n FROM series WHERE id = ?", row.id).n, 1);
  const back = await s.post(`/undo/${r.body.undo.id}`);
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.deepEqual([w.one("SELECT COUNT(*) n FROM series WHERE id = ?", row.id).n, w.one("SELECT COUNT(*) n FROM slugs WHERE slug = 'gold'").n], [0, 0]);
  assert.equal((await s.post(`/studio/trash/${r.body.course.id}/back`)).status, 200);
  assert.equal((await s.get(`/studio/courses/${r.body.course.id}`)).status, 200);
});

test("新系列：原本的卡也可以改放；斷線重送不會說撞到；沒有權限、英文網址有人用了都不會留下空系列", async () => {
  const w = await world();
  const s = w.as("super");
  const was = (await s.get<StudioCourse>("/studio/courses/c-night")).body.doc;
  const edits = diff(was, { ...was, course: { ...was.course, series: newSeries("夜間新系列") } });
  assert.equal((await s.post("/studio/courses/c-night/publish", { edits })).status, 200);
  assert.equal((await s.post("/studio/courses/c-night/publish", { edits })).status, 200, "同一份再送一次");
  const n = () => w.one("SELECT COUNT(*) n FROM series").n;
  const before = n();
  const bad = await create(s, (d) => void (d.course.series = newSeries("撞到網址", "night")));
  assert.deepEqual([bad.status, bad.body.error.code, bad.body.error.problems[0].path], [400, "check", "c.series"]);
  assert.equal((await create(w.as("president"), (d) => void ((d.course.head = "courses"), (d.course.series = newSeries("會長的系列"))))).status, 403);
  assert.equal(n(), before);
});

test("網址預覽：和發布後真的一樣；同系列用過的都列出來；新系列的英文網址先檢查", async () => {
  const w = await world();
  const s = w.as("super");
  const ask = async (q: string) => (await s.get<UrlInfo>(`/studio/urls?${q}`)).body;
  const a = await ask("series=s-night&title=x");
  assert.equal(a.series!.slug, "night");
  assert.ok(a.series!.used.includes("2026"));
  const made = await create(s, (d) => void ((d.course.title = "x"), (d.course.series = "s-night")));
  assert.equal(made.body.course.path, `/night/${a.series!.auto}`);
  const mine = await ask("id=c-night&series=s-night");
  assert.ok(!mine.series!.used.includes("2026"), "自己的不算別人用過");
  assert.deepEqual((await ask(`series=${encodeURIComponent(newSeries("新", "gold"))}`)).series, { slug: "gold", auto: "1", used: [] });
  assert.match((await ask(`series=${encodeURIComponent(newSeries("新", "night"))}`)).slugWhy, /有人用/);
  const plain = await ask("title=y");
  assert.equal(plain.fresh, true);
  const next = await create(s, (d) => void (d.course.title = "y"));
  assert.equal(next.body.course.path, plain.series ? `/${plain.series.slug}/${plain.series.auto}` : plain.plain, "沒有系列的：預估的號碼就是發布後的");
  const center = await ask("series=s-night&unit=u1");
  assert.match(center.center!.path, /^\/\w+\/\d+$/);
  assert.equal((await w.as("consumer").get("/studio/urls?id=c-night")).status, 403);
  // 每一筆教材的號碼：和真的分享出去的一樣；新加的一筆發布後就是預估的那一號。
  const it = (await s.get<StudioCourse>("/studio/courses/c-night")).body.doc;
  assert.ok(it.order.filter((x) => !x.startsWith("#")).some((x) => mine.nos[x]));
  const now = structuredClone(it);
  const fresh = blankLesson(studioId("l"), { title: "新的一筆", media: "yt:demoVideo04" });
  now.lessons[fresh.id] = fresh;
  now.order.unshift(fresh.id);
  assert.equal((await s.post("/studio/courses/c-night/publish", { edits: diff(it, now) })).status, 200);
  const next2 = await ask("id=c-night&series=s-night");
  assert.equal(next2.nos[fresh.id], mine.last + 1);
});

test("後台取短網址：有沒有人用打字當下就問得到；新增系列可以一起取", async () => {
  const w = await world();
  const s = w.as("super");
  const why = async (q: string) => (await s.get<{ why: string }>(`/studio/slugs/why?${q}`)).body.why;
  assert.match(await why("kind=series&id=&slug=NIGHT"), /有人用/);
  assert.deepEqual([await why("kind=series&id=s-night&slug=night"), await why("kind=series&id=&slug=brandnew")], ["", ""]);
  assert.equal((await w.as("president").get("/studio/slugs/why?slug=x")).status, 403);
  const made = await s.post("/studio/series", { name: "有網址的系列", slug: "Withurl" });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.equal((await s.get(`/studio/series/${made.body.id}`)).body.path, "/withurl");
  assert.equal((await s.post("/studio/series", { name: "撞到的系列", slug: "night" })).status, 409);
  assert.equal(w.one("SELECT COUNT(*) n FROM series WHERE name = '撞到的系列'").n, 0);
});

test("也放進課程檔案下載：變成同名的資料夾，誰打得開跟著清單；影片網站不列；關掉就拿回來", async () => {
  const w = await world();
  const s = w.as("super");
  const total = async () => (await s.get<DepotHome>("/depot")).body.total;
  const before = await total();
  const r = await create(s, (d) => put(d, [link("一月簡報", slides(1)), link("二月簡報", slides(2)), link("影片", "https://vimeo.com/123456")]));
  const id = r.body.course.id as string;
  assert.equal(await total(), before, "預設不放");
  assert.equal((await change(s, id, (d) => void ((d.course.inDepot = true), (d.course.scope = "hglobal")))).status, 200);
  const home = (await s.get<DepotHome>("/depot")).body;
  assert.deepEqual([home.total, home.lists.map((x) => [x.id, x.name, x.n]), home.folders.length], [before + 2, [[`c:${id}`, "白金下載", 2]], 0]);
  const list = (await w.as("partner").get<DepotFiles>(`/depot/files?folder=c:${id}`)).body;
  assert.deepEqual([list.items.map((f) => f.name).sort(), list.way], [["一月簡報", "二月簡報"], [{ id: `c:${id}`, name: "白金下載" }]]);
  const one = list.items.find((f) => f.name === "一月簡報")!;
  assert.deepEqual([one.link, one.from], [slides(1), "course"]);
  assert.equal((await w.as("partner").post(`/depot/files/${one.id}/open`, { play: true })).body.url, slides(1));
  // 消費者看不到寰宇夥伴限定的：不給網址，也打不開。
  const no = (await w.as("consumer").get<DepotFiles>(`/depot/files?folder=c:${id}`)).body;
  assert.deepEqual([no.items.length, no.items.every((f) => !f.link && f.lock)], [2, true]);
  assert.equal((await w.as("guest").get<DepotHome>("/depot")).body.lists.length, 1, "訪客也看得到有這個資料夾");
  assert.notEqual((await w.as("consumer").post(`/depot/files/${one.id}/open`, {})).status, 200);
  assert.equal((await change(s, id, (d) => void (d.course.inDepot = false))).status, 200);
  assert.deepEqual([await total(), (await s.get(`/depot/files?folder=c:${id}`)).status], [before, 404]);
  assert.equal((await w.as("president").post("/studio/courses/c-new/publish", { edits: { "c.inDepot": [false, true] } })).status, 403, "只有超級管理員可以開");
});

/** 假的 Google 雲端：01 簡報、02 不給下載、03 PDF、04 影片、05 沒開放、06 一直壞。 */
function google() {
  const n = { all: 0, bad: 0, got: 0 };
  const file = (text: string, type: string) => new Response(text, { headers: { "content-type": type } });
  net.fetch = (async (input: string) => {
    const u = new URL(input);
    n.all++;
    const id = /(demo\w+)/.exec(u.pathname)?.[1] ?? "";
    if (u.hostname === "docs.google.com" || u.searchParams.get("alt") === "media") n.got++;
    if (u.hostname === "docs.google.com") return id === "demoSlides001" ? file("簡報內容", "application/vnd.openxmlformats-officedocument.presentationml.presentation") : file("<html>登入</html>", "text/html; charset=utf-8");
    if (u.searchParams.get("alt") === "media") return file("PDF 內容", "application/pdf");
    if (id === "demoFile00006") return n.bad++, new Response("", { status: 500 });
    const about: Record<string, object> = {
      demoSlides001: { name: "一月", mimeType: "application/vnd.google-apps.presentation", capabilities: { canDownload: true } },
      demoSlides002: { name: "二月", mimeType: "application/vnd.google-apps.presentation", capabilities: { canDownload: false } },
      demoFile00003: { name: "三月.pdf", mimeType: "application/pdf", size: "2000000" },
      demoFile00004: { name: "四月.mp4", mimeType: "video/mp4", size: "900" },
    };
    return about[id] ? Response.json(about[id]) : new Response("{}", { status: 404 });
  }) as typeof net.fetch;
  return n;
}

test("把原始檔案搬進來：先說多少錢；搬好換成檔案、原本網址記著；搬不動的維持連結寫原因，不會一直重試", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const n = google();
  const guess = (await s.post<OriginalsGuess>("/studio/originals", { urls: [slides(1), slides(2), drive(3), drive(4), drive(5), "https://example.com/a.pdf"] })).body;
  assert.deepEqual([guess.n, guess.native, guess.bytes, guess.no], [2, 1, 2_000_000, 3]);
  assert.ok(guess.usd > 0 && guess.usd < 0.1);
  assert.equal((await w.as("president").post("/studio/originals", { urls: [] })).status, 403);

  const r = await create(s, (d) => put(d, [link("一月簡報", slides(1)), link("二月簡報", slides(2)), link("三月文件", drive(3)), link("四月影片", drive(4)), link("別的網站", "https://example.com/a.pdf")]));
  const id = r.body.course.id as string;
  const state = async () => (await s.get<OriginalsState>(`/studio/courses/${id}/originals`)).body;
  n.all = 0;
  await w.drain(true);
  assert.deepEqual([n.all, n.got], [4, 0], "預設維持連結：只問一次檔案多大，不會下載");
  assert.equal((await change(s, id, (d) => void (d.course.ownFiles = true))).status, 200);
  await w.drain(true);
  const doc = (await s.get<StudioCourse>(`/studio/courses/${id}`)).body.doc;
  const by = Object.fromEntries(Object.values(doc.lessons).map((l) => [l.title, l.files[0]!]));
  assert.deepEqual([by["一月簡報"]!.kind, by["一月簡報"]!.name, by["一月簡報"]!.type, by["一月簡報"]!.url], ["file", "一月簡報.pptx", "ppt", slides(1)]);
  assert.deepEqual([by["三月文件"]!.name, by["三月文件"]!.type], ["三月文件.pdf", "pdf"]);
  assert.ok(await w.env.MEDIA.head(by["一月簡報"]!.key!));
  assert.deepEqual([by["二月簡報"]!.kind, by["四月影片"]!.kind, by["別的網站"]!.kind], ["link", "link", "link"]);
  const now = await state();
  assert.deepEqual([now.done, now.left, now.stuck.map((x) => x.name).sort()], [2, 0, ["二月簡報", "四月影片"].sort()]);
  assert.match(now.stuck.find((x) => x.name === "二月簡報")!.why, /不能下載/);
  // 再發布別的地方：搬好的還在，也不會又去問搬不動的。
  n.all = 0;
  assert.equal((await change(s, id, (d) => void (d.course.about = "說明"))).status, 200);
  await w.drain(true);
  assert.deepEqual([n.all, (await state()).done], [0, 2]);
  // 複製一份：回到原本的連結。
  const copy = (await s.get<StudioCourse>(`/studio/new?copy=${id}`)).body.doc;
  assert.deepEqual([copy.course.ownFiles, Object.values(copy.lessons).filter((l) => l.files[0]?.kind === "link").length], [false, 5]);
});

test("Google 一直連不上：最多試三次就停，按「再試一次」才重來", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const n = google();
  const r = await create(s, (d) => (put(d, [link("壞掉的", drive(6))]), void (d.course.ownFiles = true)));
  const id = r.body.course.id as string;
  for (let i = 0; i < 6; i++) {
    w.env.DB.raw.prepare("UPDATE jobs SET run_at = '2020-01-01T00:00:00.000Z' WHERE status = 'wait'").run();
    await w.jobs.send({ job: `originals:${id}` });
    await w.drain(true);
  }
  assert.equal(n.bad, 3);
  assert.equal((await s.get<OriginalsState>(`/studio/courses/${id}/originals`)).body.stuck.length, 1);
  assert.equal((await s.post<OriginalsState>(`/studio/courses/${id}/originals`)).body.left, 1);
});

test("在預覽版選了要搬：先排著、說清楚上線後才開始，不會讓還不認得的正式版去做", async () => {
  const w = await world({ env: { ...env, PREVIEW: "1" } });
  const s = w.as("super");
  const n = google();
  const r = await create(s, (d) => (put(d, [link("一月簡報", slides(1))]), void (d.course.ownFiles = true)));
  n.all = 0;
  await w.drain(true);
  const x = (await s.get<OriginalsState>(`/studio/courses/${r.body.course.id}/originals`)).body;
  assert.deepEqual([n.all, x.left, x.later], [0, 1, true]);
  assert.equal(w.one("SELECT status FROM jobs WHERE key = ?", `originals:${r.body.course.id}`).status, "wait");
});
