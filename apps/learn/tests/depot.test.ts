/** 檔案下載（檔案庫）：課程裡的檔案自動列進來、直接放進來的、標籤、資料夾、版本、誰看得到、通知、後台。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DepotAdded, DepotAdmin, DepotFiles } from "../src/shared.ts";
import { gramsOf } from "../src/domains/speech/find.ts";
import { pic, start } from "./locker-world.ts";

async function depot() {
  const w = await start();
  const shelf = async (who: string | null, q = ""): Promise<DepotFiles> => (await w.as(who ?? "guest").get(`/depot/files${q}`)).body;
  const names = async (who: string | null, q = ""): Promise<string[]> => (await shelf(who, q)).items.map((f) => f.name);
  /** 放一個檔案進檔案庫；回整個回應。 */
  const drop = async (who: string, name: string, o: Record<string, unknown> = {}, data?: Uint8Array | string) =>
    w.as(who).post<DepotAdded>("/depot/files", { items: [{ hash: await w.upload(who, name, data ?? `檔案庫/${name}`), name }], ...o });
  const undo = (who: string, r: { body: any }) => w.as(who).post(`/undo/${r.body.undo.id}`, {});
  return Object.assign(w, { shelf, names, drop, undoing: undo });
}

test("課程裡的檔案自動列進來：連結和聲音不列；標籤帶課程的分類；打不開的列出來寫原因，數字每個人一樣", async () => {
  const w = await depot();
  const [mine, guest] = [await w.shelf("partner"), await w.shelf(null)];
  assert.deepEqual(mine.items.map((f) => f.name).sort(), ["活動簡章.pdf", "十一月講義.pdf"].sort());
  // 每個人看到的清單一樣（杜杜龍 2026-12-27）；訪客打不開的寫原因。
  assert.deepEqual(guest.items.map((f) => f.name).sort(), mine.items.map((f) => f.name).sort());
  // 看得到課的就打得開（沒登入也是）；「下載」照樣看得到，寫著原因。
  const free = guest.items.find((f) => f.name === "活動簡章.pdf")!;
  assert.deepEqual([free.lock, free.save!.why], [undefined, "login"]);
  assert.match(free.save!.title, /以上才能下載/);
  assert.equal((await w.as("guest").post(`/depot/files/${free.id}/open`, { play: true })).status, 200);
  assert.equal((await w.as("guest").post(`/depot/files/${free.id}/open`, {})).status, 401);
  assert.equal(guest.items.find((f) => f.name === "十一月講義.pdf")!.lock!.why, "login");
  assert.equal((await w.as("guest").get("/depot")).body.total, 2);
  const nov = mine.items.find((f) => f.name === "十一月講義.pdf")!;
  assert.deepEqual([nov.from, nov.kind, nov.lock, nov.lesson!.course], ["course", "pdf", undefined, "成功之夜 2026"]);
  assert.match(nov.lesson!.path, /^\//);
  const home = (await w.as("partner").get("/depot")).body;
  const tag = home.tags.find((t: any) => t.name === "成功之夜");
  assert.deepEqual([tag.kind, tag.n, nov.tags.includes(tag.no), home.edit, home.total], ["cat", 1, true, false, 2]);
  assert.equal(tag.path, `/tag/${tag.no}`);
  assert.deepEqual((await w.names("partner", `?tag=${tag.no}`)), ["十一月講義.pdf"]);
  // 找課頁的標題列用同一個數字。
  const heads = (await w.as("partner").get("/find")).body.heads;
  assert.equal(heads.find((h: any) => h.key === "files").count, 2);
  // 打開和下載：看得到就給一次性的網址，看過幾次會加一。
  const got = await w.as("partner").post(`/depot/files/${nov.id}/open`, { play: true });
  assert.deepEqual([got.status, got.body.name], [200, "十一月講義.pdf"]);
  assert.match(got.body.url, /\/api\/v2\/media\/dl\?t=pl-/);
  await w.drain(true);
  assert.equal((await w.shelf("partner")).items.find((f) => f.id === nov.id)!.views, 1);
  assert.equal((await w.as("guest").post(`/depot/files/${nov.id}/open`, {})).status, 401);
  assert.equal((await w.as("partner").get(`/depot/files/${nov.id}`)).status, 403, "紀錄只有管理員能看");
});

test("標籤：編號永遠不變；自己貼的可以拿掉也可以復原，課程帶來的拿不掉；分類改名、合併、刪掉，標籤跟著走", async () => {
  const w = await depot();
  const book = async () => (await w.as("super").get("/depot/tags")).body.items as { no: number; name: string; kind: string; ref: string }[];
  const before = await book();
  const no = (name: string) => before.find((t) => t.name === name)!.no;
  const nov = (await w.shelf("super")).items.find((f) => f.name === "十一月講義.pdf")!;
  assert.equal((await w.as("partner").post("/depot/tags", { files: [nov.id], add: [no("示範保養")] })).status, 403);
  const add = await w.as("super").post("/depot/tags", { files: [nov.id], add: [no("示範保養")], drop: [no("成功之夜")] });
  assert.equal(add.body.n, 1);
  const tagsNow = async () => (await w.shelf("super")).items.find((f) => f.id === nov.id)!.tags;
  assert.deepEqual((await tagsNow()).sort(), [no("示範保養"), no("成功之夜")].sort(), "課程自己的分類要到課程裡改");
  await w.undoing("super", add);
  assert.deepEqual(await tagsNow(), [no("成功之夜")]);
  await w.as("super").post("/depot/tags", { files: [nov.id], add: [no("示範保養")] });
  assert.deepEqual(await w.names("super", "?tag=b-skin"), ["十一月講義.pdf"], "品牌編號也認得（舊連結 /files?brand=）");
  // 全站改名：同一個編號，名字換了。
  const rename = await w.as("super").post("/admin/terms", { kind: "cat", from: "成功之夜", to: "成功夜" });
  assert.equal(rename.status, 200, JSON.stringify(rename.body));
  assert.equal((await book()).find((t) => t.no === no("成功之夜"))!.name, "成功夜");
  await w.undoing("super", rename);
  assert.equal((await book()).find((t) => t.no === no("成功之夜"))!.name, "成功之夜");
  // 合併：舊編號打開的是新的那一個。
  const both = await w.as("super").post("/admin/terms", { kind: "cat", from: "成功之夜", to: "公益" });
  assert.equal(both.status, 200);
  assert.equal((await w.shelf("super", `?tag=${no("成功之夜")}`)).tag!.name, "公益");
  assert.ok(!(await book()).some((t) => t.name === "成功之夜"));
  await w.undoing("super", both);
  assert.equal((await w.shelf("super", `?tag=${no("成功之夜")}`)).tag!.name, "成功之夜");
  // 刪掉：標籤不見；又有課程用同一個名字，回到原本的編號。
  const gone = await w.as("super").post("/admin/terms", { kind: "cat", from: "成功之夜", to: null });
  assert.equal(gone.status, 200, JSON.stringify(gone.body));
  assert.equal((await w.as("super").get(`/depot/files?tag=${no("成功之夜")}`)).status, 404);
  await w.undoing("super", gone);
  assert.equal((await book()).find((t) => t.name === "成功之夜")!.no, no("成功之夜"));
});

test("直接放進來：沒選就是全部會員；一樣的不存兩份；訪客看到鎖頭；誰看得到、資料夾、刪掉和拿回來用雲端檔案那一套", async () => {
  const w = await depot();
  assert.equal((await w.drop("partner", "不行.pdf")).status, 403);
  const tags = (await w.as("super").get("/depot/tags")).body.items as { no: number; name: string }[];
  const food = tags.find((t) => t.name === "示範營養品")!.no;
  const r = await w.drop("super", "產品圖.png", { tags: [food], note: "印刷用" }, pic("depot"));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [f] = r.body.items;
  assert.deepEqual([f!.from, f!.kind, f!.level, f!.tags, f!.note], ["own", "image", "custom", [food], "印刷用"]);
  assert.deepEqual((await w.drop("super", "另一個名字.png", {}, pic("depot"))).body.had.map((x) => x.where), ["檔案下載"]);
  assert.equal(((await w.drop("super", "錄音.mp3")).body as any).error?.code, "no_audio");
  assert.ok((await w.names("consumer")).includes("產品圖.png"));
  const seen = (await w.shelf(null)).items.find((x) => x.id === f!.id)!;
  assert.deepEqual([seen.lock!.why, seen.note], ["login", undefined]);
  assert.equal((await w.see("consumer", f!.id)), 200);
  assert.equal((await w.as("guest").get(`/locker/files/${f!.id}`)).status, 401);
  assert.equal((await w.as("consumer").get(`/locker/files/${f!.id}`)).body.who.name, "檔案下載");
  // 只有管理員：別人看不到、數字也不算；公開：訪客也能下載。
  const level = (who: string, to: Record<string, unknown>) => w.as(who).post("/locker/level", { files: [f!.id], owner: "depot", ...to });
  assert.equal((await level("partner", { level: "public" })).status, 403);
  await level("super", { level: "private" });
  assert.ok(!(await w.names("consumer")).includes("產品圖.png"));
  assert.equal((await w.as("consumer").get("/depot")).body.total, 2);
  assert.equal((await w.as("super").get("/depot")).body.total, 3);
  assert.equal((await level("super", { level: "link" })).status, 400, "檔案庫沒有「有連結的人」");
  await level("super", { level: "public" });
  assert.match((await w.as("guest").post(`/depot/files/${f!.id}/open`, { play: true })).body.url, /locker\/raw/);
  assert.equal((await w.as("guest").post(`/depot/files/${f!.id}/open`, {})).status, 401, "下載照全站的預設：白金以上");
  // 資料夾：課程的和直接放進來的一起搬；刪資料夾不刪檔案。
  const dir = (await w.as("super").post("/locker/folders", { name: "講義", owner: "depot" })).body.folder;
  const nov = (await w.shelf("super")).items.find((x) => x.name === "十一月講義.pdf")!;
  const move = await w.as("super").post("/depot/move", { files: [f!.id, nov.id], to: dir.id });
  assert.equal(move.body.n, 2);
  assert.deepEqual((await w.names("partner", `?folder=${dir.id}`)).sort(), ["十一月講義.pdf", "產品圖.png"].sort());
  assert.deepEqual((await w.as("partner").get("/depot")).body.folders.map((x: any) => [x.name, x.n]), [["講義", 2]]);
  const cut = await w.as("super").del(`/locker/folders/${dir.id}`);
  assert.deepEqual((await w.shelf("super")).items.map((x) => x.folder), ["", "", ""]);
  await w.undoing("super", cut);
  assert.equal((await w.shelf("super", `?folder=${dir.id}`)).total, 2);
  // 刪掉進回收桶；同一個檔案再放一次就拿回來；永久刪除只有管理員。
  await w.as("super").post("/locker/delete", { files: [f!.id], owner: "depot" });
  assert.ok(!(await w.names("super")).includes("產品圖.png"));
  assert.equal((await w.drop("super", "產品圖.png", {}, pic("depot"))).body.items[0]!.id, f!.id);
  await w.as("super").post("/locker/delete", { files: [f!.id], owner: "depot" });
  assert.equal((await w.as("super").post("/depot/purge", { files: [nov.id, f!.id] })).body.n, 1, "課程的檔案不會被這裡刪掉");
  assert.equal(w.all("SELECT 1 FROM depot_file_tags WHERE file_id = ?", f!.id).length, 0);
});

test("換內容留最近三版，隨時換回去；教材裡用連結貼著的也算在用；每一步都有紀錄", async () => {
  const w = await depot();
  const f = (await w.drop("super", "手冊.pdf", {}, "第一版")).body.items[0]!;
  const swap = async (n: string) => w.as("super").post(`/locker/files/${f.id}/replace`, { hash: await w.upload("super", `手冊${n}.pdf`, n), name: `手冊${n}.pdf` });
  const second = await swap("第二版");
  assert.equal(second.status, 200, JSON.stringify(second.body));
  const about = async () => (await w.as("super").get(`/depot/files/${f.id}`)).body;
  assert.deepEqual((await about()).versions.map((v: any) => v.v), [1]);
  await w.undoing("super", second);
  assert.deepEqual((await about()).versions, [], "復原以後就沒有舊版本");
  for (const n of ["二", "三", "四", "五"]) await swap(n);
  assert.deepEqual((await about()).versions.map((v: any) => v.v), [4, 3, 2]);
  const back = await w.as("super").post(`/depot/files/${f.id}/versions/2`, {});
  assert.equal(back.status, 200, JSON.stringify(back.body));
  const now = await about();
  assert.equal(now.file.name, "手冊.pdf", "名稱照舊");
  assert.ok(now.log.some((x: any) => x.say === "更換檔案的內容") && now.log.some((x: any) => x.say === "放檔案進檔案庫"));
  assert.equal((await w.as("partner").post(`/depot/files/${f.id}/versions/3`, {})).status, 403);
  const log = (await w.as("super").get("/admin/depot/log")).body;
  assert.ok(log.items.length >= 6 && log.items.every((x: any) => x.by === "超級管理員範例" || x.by));
});

test("搜尋：檔名、標籤、課名都找得到；類型、排序、未分類", async () => {
  const w = await depot();
  await w.drop("super", "企業介紹.pptx");
  assert.deepEqual(await w.names("partner", `?q=${encodeURIComponent("講義")}`), ["十一月講義.pdf"]);
  assert.deepEqual(await w.names("partner", `?q=${encodeURIComponent("官方")}`), ["活動簡章.pdf"], "用分類也找得到");
  assert.equal((await w.shelf("partner", `?q=${encodeURIComponent("完全沒有這個東西")}`)).how, "none");
  assert.deepEqual(await w.names("partner", "?type=ppt"), ["企業介紹.pptx"]);
  assert.deepEqual((await w.shelf("partner")).types, { all: 3, doc: 2, ppt: 1 });
  assert.deepEqual(await w.names("super", "?tag=none"), ["企業介紹.pptx"]);
  assert.equal((await w.as("partner").get("/depot/files?tag=none")).status, 403);
  assert.deepEqual((await w.names("partner", "?sort=old")).at(-1), "企業介紹.pptx");
});

test("訂閱標籤：有新檔案時通知看得到的人，一個人只收一則；放的人自己不通知；申請新標籤由超級管理員決定", async () => {
  const w = await depot();
  const tags = (await w.as("super").get("/depot/tags")).body.items as { no: number; name: string; ref: string }[];
  const [food, good] = [tags.find((t) => t.name === "示範營養品")!, tags.find((t) => t.name === "公益")!];
  assert.equal((await w.as("consumer").post("/follow", { kind: "tag", id: String(good.no), on: true })).status, 200);
  assert.equal((await w.as("consumer").post("/follow", { kind: "tag", id: "9999", on: true })).status, 404);
  await w.as("consumer").post("/follow", { kind: "brand", id: food.ref, on: true });
  await w.as("newbie").post("/follow", { kind: "brand", id: food.ref, on: true });
  await w.as("super").post("/follow", { kind: "brand", id: food.ref, on: true });
  const page = await w.shelf("consumer", `?tag=${good.no}`);
  assert.deepEqual([page.tag!.follow, page.tag!.sub], [{ on: true, n: 1 }, { kind: "tag", id: String(good.no) }]);
  await w.due();
  const seen = async (who: string) => ((await w.as(who).get("/notices")).body.items as any[]).filter((n) => n.type === "brand_new").map((n) => [n.title, n.body, n.link]);
  await w.drop("super", "新品.pdf", { tags: [food.no, good.no] });
  await w.drop("super", "白金.pdf", { tags: [food.no], level: "platinum" });
  await w.drop("super", "只給管理員.pdf", { tags: [food.no], level: "private" });
  await w.due();
  assert.deepEqual(await seen("consumer"), [["「示範營養品」有新檔案", "新品.pdf", food.no ? `/tag/${food.no}` : ""]], "兩個標籤都訂閱，也只收一則；看不到的不說");
  assert.deepEqual(await seen("newbie"), [["「示範營養品」有新檔案", "新品.pdf", `/tag/${food.no}`]]);
  assert.deepEqual(await seen("super"), []);
  // 申請：總部秘書送出 → 超級管理員的待辦 → 通過就新增並貼上，通知申請的人。
  const f = (await w.shelf("super")).items.find((x) => x.name === "新品.pdf")!;
  assert.equal((await w.as("secretary").post("/depot/tags/new", { kind: "cat", name: "海報" })).status, 403);
  assert.equal((await w.as("secretary").post("/depot/tags/ask", { kind: "cat", name: "公益" })).body.state, "have");
  assert.equal((await w.as("secretary").post("/depot/tags/ask", { kind: "cat", name: "海報", file: f.id })).body.state, "sent");
  assert.equal((await w.as("secretary").post("/depot/tags/ask", { kind: "cat", name: "海報" })).body.state, "waiting");
  const todo = (await w.as("super").get("/todos")).body;
  const item = JSON.stringify(todo).includes("新的分類「海報」");
  assert.ok(item, "超級管理員的待辦看得到");
  const [ask] = (await w.as("super").get("/admin/depot/asks")).body.items;
  assert.deepEqual([ask.name, ask.file.name, ask.state], ["海報", "新品.pdf", "wait"]);
  assert.equal((await w.as("secretary").post(`/admin/depot/asks/${ask.id}`, { ok: true })).status, 403);
  const ok = await w.as("super").post(`/admin/depot/asks/${ask.id}`, { ok: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(await w.names("super", `?q=${encodeURIComponent("海報")}`), ["新品.pdf"]);
  await w.due();
  assert.ok(((await w.as("secretary").get("/notices")).body.items as any[]).some((n) => n.title === "你申請的標籤新增好了"));
});

test("標籤的樣子：短網址、圖示；分享卡寫標籤名稱和幾個檔案；後台統計；以前的 /f/編號 轉到教材", async () => {
  const w = await depot();
  const tags = (await w.as("super").get("/admin/depot/tags")).body.items as { no: number; name: string; kind: string }[];
  const [night, good] = [tags.find((t) => t.name === "成功之夜")!, tags.find((t) => t.name === "公益")!];
  const set = (no: number, body: Record<string, unknown>) => w.as("super").put(`/admin/depot/tags/${no}`, body);
  assert.equal((await set(night.no, { slug: "night", emoji: "🌙" })).status, 200);
  assert.equal((await set(good.no, { slug: "night" })).status, 409);
  assert.equal((await set(good.no, { slug: "9ab" })).status, 400);
  assert.equal((await set(good.no, { emoji: "字" })).status, 400);
  const page = await w.shelf("partner", "?tag=night");
  assert.deepEqual([page.tag!.path, page.tag!.emoji, page.items.length], ["/tag/night", "🌙", 1]);
  assert.equal((await w.shelf("partner", `?tag=${encodeURIComponent(`night/${good.no}`)}`).then((x) => x.tag!.name)), "公益", "短網址後面有編號時以編號為準");
  const html = await (await w.app.fetch(new Request("https://learn.test/tag/night", { headers: { "user-agent": "facebookexternalhit/1.1" } }), w.env, w.exec)).text();
  assert.match(html, /成功之夜 🌙 檔案下載/);
  assert.match(html, /共 1 個檔案/);
  const admin = (await w.as("super").get("/admin/depot")).body;
  assert.equal(admin.total.n, 2);
  assert.ok(admin.types.find((t: any) => t.key === "doc").n === 2);
  assert.equal((await w.as("partner").get("/admin/depot")).status, 403);
  const nov = page.items[0]!;
  w.env.DB.raw.prepare("INSERT INTO depot_old (id, file_id) VALUES ('oldfile001', ?)").run(nov.id);
  const old = await w.as("partner").get("/locker/files/oldfile001");
  assert.deepEqual([old.status, old.body.error.code, old.body.error.to ?? old.body.error.more?.to], [404, "moved", nov.lesson!.path]);
  const at = await w.as("partner").get("/at?path=/f/oldfile001");
  assert.equal(at.body.to, nov.lesson!.path);
});

test("可能重複：檔名一樣的列成一組；按「不是重複」以後不再列，復原又回來；又多一個一樣的就是新的一組", async () => {
  const w = await depot();
  const twins = async () => (await w.as("super").get<DepotAdmin>("/admin/depot")).body.twins;
  assert.deepEqual(await twins(), []);
  await w.drop("super", "招募海報.png", {}, "第一張");
  await w.drop("super", "招募海報.PNG", {}, "第二張");
  const [t] = await twins();
  assert.deepEqual([t!.why, t!.files.length], ["name", 2]);
  assert.equal((await w.as("super").post("/admin/depot/fine", { key: "沒有這一組" })).status, 404);
  assert.equal((await w.as("partner").post("/admin/depot/fine", { key: t!.key })).status, 403);
  const r = await w.as("super").post("/admin/depot/fine", { key: t!.key });
  assert.deepEqual(await twins(), []);
  await w.undoing("super", r);
  assert.equal((await twins()).length, 1);
  await w.as("super").post("/admin/depot/fine", { key: t!.key });
  await w.drop("super", "招募海報.png", {}, "第三張");
  assert.deepEqual((await twins()).map((x) => x.files.length), [3]);
});

test("搜尋：檔名沒寫到、文件裡面有寫的也找得到，附上那一小段；打不開的檔案不說裡面有什麼", async () => {
  const w = await depot();
  const nov = (await w.shelf("super")).items.find((f) => f.name === "十一月講義.pdf")!;
  await w.drop("super", "只給主管.pdf", { level: "private" });
  let id = 0;
  const wrote = (name: string, text: string) => {
    // 示範課程的檔案沒有登記底層檔案：補上。
    w.env.DB.raw.exec("INSERT OR IGNORE INTO blobs (key, hash, created_at) SELECT file_key, 'demo-' || file_key, '' FROM attachments WHERE file_key IS NOT NULL");
    const { hash } = w.one<{ hash: string }>("SELECT b.hash FROM blobs b LEFT JOIN attachments a ON a.file_key = b.key LEFT JOIN locker_files f ON f.file_key = b.key WHERE a.name = ?1 OR f.name = ?1", name)!;
    w.env.DB.raw.prepare("INSERT OR REPLACE INTO previews (hash, ext, text, pages, at) VALUES (?, 'pdf', 1, 12, '2026-12-01T00:00:00.000Z')").run(hash);
    w.env.DB.raw.prepare("INSERT INTO preview_find (rowid, words) VALUES (?, ?)").run(++id, gramsOf(text).join(" "));
    w.env.DB.raw.prepare("INSERT INTO preview_pages (hash, page, text, find_id) VALUES (?, 3, ?, ?)").run(hash, text, id);
  };
  wrote("十一月講義.pdf", "第三頁：蜂膠要放在陰涼的地方，打開以後三個月內吃完。");
  wrote("只給主管.pdf", "蜂膠的進貨數量");
  const got = await w.shelf("partner", `?q=${encodeURIComponent("蜂膠要放在")}`);
  assert.deepEqual([got.items.map((f) => f.id), got.how, got.items[0]!.pages], [[nov.id], "exact", 12]);
  assert.match(got.items[0]!.inText!, /蜂膠要放在陰涼/);
  assert.deepEqual(await w.names("partner", `?q=${encodeURIComponent("蜂膠的進貨")}`), []);
  assert.deepEqual(await w.names(null, `?q=${encodeURIComponent("蜂膠要放在")}`), []);
  assert.deepEqual(await w.names("super", `?q=${encodeURIComponent("蜂膠的進貨")}`), ["只給主管.pdf"]);
  // 檔名就有的照原本的排法，不用再說裡面有什麼。
  assert.equal((await w.shelf("partner", `?q=${encodeURIComponent("講義")}`)).items[0]!.inText, undefined);
});
