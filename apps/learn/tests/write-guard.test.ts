/**
 * 寫入的護欄：每一個會改東西的網址，用九種身分各打一次（場景在 write-stage.ts，誰可以在 write-doors.ts）。
 * 壞掉的時候會說是哪一個網址、哪一種人、動到哪一張表。新增一個寫入的網址沒有登記誰可以，也會在這裡說。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { IdError, RosterDown } from "../../../packages/member-kit/src/index.ts";
import { canPage } from "../src/shared.ts";
import { pic } from "./line-world.ts";
import { type Door, doors, sample } from "./write-doors.ts";
import { type Change, NOW, PEOPLE, WHO, type Who, stage } from "./write-stage.ts";

const s = await stage();
const table = doors(s.id);
const MEMBERS = WHO.filter((w) => w !== "guest");
const onPage = (who: Who, page: string): boolean => canPage(s.cards.find((x) => x.id === PEOPLE[who])!, page);

type Way = { key: string; url: string; method: string; need: string };
const ways: Way[] = ([["", "/api/v3", s.app.v3], ["v2 ", "/api/v2", s.app.v2], ["其他 ", "", s.app.site]] as const).flatMap(([name, at, r]) =>
  r.routes.filter((x) => x.method !== "GET").map((x) => ({ key: `${name}${x.method} ${x.path}`, url: at + sample(x.path), method: x.method, need: x.need })),
);
const rowsOf = (key: string): Door[] => [table[key] ?? []].flat();
const allowed = (d: Door): Set<Who> => new Set(d.can === "all" ? WHO : d.can === "members" ? MEMBERS : d.can === "nobody" ? [] : (d.can.split(" ") as Who[]));

const FILES = {
  image: [pic("新的照片"), "image/png"],
  jpeg: [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(40).fill(1)]), "image/jpeg"],
  video: [new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 1, 2, 3]), "video/mp4"],
} as const;
type Sent = { status: number; code: string; text: string };
async function hit(who: Who, method: string, url: string, d: Pick<Door, "body" | "file"> & { raw?: string } = {}, headers: Record<string, string> = {}): Promise<Sent> {
  const [body, type] = d.file ? FILES[d.file] : [d.raw ?? JSON.stringify(d.body ?? {}), "application/json"];
  const res = await s.as(PEOPLE[who]).raw(url, { method, headers: { "content-type": type, ...headers }, body: body as BodyInit });
  const text = await res.text();
  return { status: res.status, text, code: /"code":"(\w+)"/.exec(text)?.[1] ?? "" };
}
const urlOf = (w: Way, d: Door): string => (w.key.startsWith("v2 ") ? "/api/v2" : "/api/v3") + d.to;
const touched = (list: readonly Change[], lost: readonly string[]): string => [...list.map((x) => x.table), ...(lost.length ? ["檔案"] : [])].join("、");
/** 全部看完再一起說，一次修好。 */
const none = (bad: readonly string[]) => assert.equal(bad.length, 0, `\n${bad.slice(0, 40).join("\n")}\n（一共 ${bad.length} 個）`);

/** 不用登入就能送的只有這些。要多一個，請先想清楚會不會被拿來洗資料、花錢，再加進來。 */
const NO_LOGIN = [
  "DELETE /comments/:id", "POST /ask/:kind/:id", "POST /centers/:id/files/:fid/open", "POST /channel/events", "POST /client-errors", "POST /comments", "POST /courses/:id/open", "POST /depot/files/:id/open", "POST /depot/nas", "POST /depot/nas/gone", "POST /depot/nas/todo", "POST /id/*",
  "POST /invite/click", "POST /lessons/:id/broken", "POST /lessons/:id/played", "POST /lessons/:id/save", "POST /like", "POST /lists/:id/hit", "POST /materials/:id/open", "POST /push/renew", "POST /reels/events", "POST /reels/frame", "POST /session/end", "POST /session/redeem",
  "POST /session/upgrade", "POST /shared", "POST /speed", "POST /track", "POST /view", "PUT /comments/:id", "PUT /depot/nas/:id/cover",
  "v2 POST /client-errors", "v2 POST /internal/notices", "v2 POST /line/webhook", "v2 POST /mail/unsub", "v2 POST /push/renew",
];
/** 沒有登入也不看從哪裡送來的：不是靠登入的 Cookie 認人，自己有證明（簽章、密語、舊網址），或只是加一格次數。 */
const NO_COOKIE = ["POST /depot/nas", "POST /depot/nas/gone", "POST /depot/nas/todo", "PUT /depot/nas/:id/cover", "POST /client-errors", "POST /speed", "POST /push/renew", "v2 POST /client-errors", "v2 POST /internal/notices", "v2 POST /line/webhook", "v2 POST /mail/unsub", "v2 POST /push/renew"];

test("每一個寫入的網址都登記了誰可以；不用登入就能送的只有這幾個", () => {
  const keys = new Set(ways.map((w) => w.key));
  const own = ways.filter((w) => {
    if (w.need === "super" || w.need === "internal") return false;
    // 後台有幾頁中心的人也進得去：哪幾筆輪得到他，要一筆一筆寫
    return !w.need.startsWith("page:") || onPage("desk", w.need.slice(5)) || onPage("chief", w.need.slice(5));
  });
  assert.deepEqual(own.filter((w) => !rowsOf(w.key).length).map((w) => w.key), [], "請在 write-doors.ts 寫上這幾個網址誰可以");
  assert.deepEqual(Object.keys(table).filter((k) => !keys.has(k)), [], "這幾個網址已經沒有了，請從 write-doors.ts 拿掉");
  assert.deepEqual(ways.filter((w) => w.need === "open" || w.need === "guest").map((w) => w.key).sort(), NO_LOGIN);
});

test("沒登入、已經停用、身分不夠、別的網站送來的、用別人的身分看的：一律進不去，也不會動到任何東西", async () => {
  const bad: string[] = [];
  const boss = s.cards.find((x) => x.id === PEOPLE.boss)!;
  const reach = new Set<Who>(["helper", "editor", "chief", "hq", "boss"]);
  for (const w of ways) {
    const page = w.need.startsWith("page:") ? w.need.slice(5) : null;
    const knock = async (who: Who, want: number, code: string, say: string, headers?: Record<string, string>) => {
      const r = await s.once(() => hit(who, w.method, w.url, {}, headers));
      const did = touched(r.changes.filter((x) => boss.state === "ok" || x.table !== "sessions"), r.lostFiles); // 停用的人：只有他的登入會跟著結束
      if (r.out.status !== want || r.out.code !== code || did) bad.push(`${w.key}｜${who} ${say}：要回 ${want} ${code}，回了 ${r.out.status} ${r.out.code}${did && `，動到 ${did}`}`);
    };
    if (w.need === "internal") {
      await knock("boss", 404, "not_found", "從外面送");
      continue;
    }
    if (!NO_COOKIE.includes(w.key)) await knock("boss", 403, "bad_origin", "別的網站送來", { origin: "https://example.org" });
    if (w.need === "open" || w.need === "guest") continue;
    await knock("guest", 401, "login_required", "沒登入");
    boss.state = "off";
    await knock("boss", 401, "login_required", "已經停用");
    boss.state = "ok";
    await knock("boss", 403, "view_only", "用別人的身分看", { "x-view-as": "member:partner" });
    const may = (who: Who): boolean => (w.need === "super" ? who === "boss" : w.need === "editor" ? reach.has(who) : !page || onPage(who, page));
    for (const who of MEMBERS) if (!may(who)) await knock(who, 403, "forbidden", "身分不夠");
  }
  none(bad);
});

/** 大家共用的數字和背景工作：誰按都會動到同一列，本來就這樣。 */
const SHARED = new Set(["counts", "versions", "jobs"]);
test("換一個人送一樣的要求：不是他的東西，一筆都不會變；是他的，真的有用", async () => {
  const bad: string[] = [];
  for (const w of ways) {
    for (const d of rowsOf(w.key)) {
      const can = allowed(d);
      let real = false;
      for (const who of WHO) {
        const r = await s.once(() => hit(who, w.method, urlOf(w, d), d));
        const did = touched(r.changes, r.lostFiles);
        const at = `${w.key}（${d.to}）｜${who}`;
        if (!can.has(who)) {
          if (r.out.status !== d.no && !(r.out.status >= 400 && r.out.status < 500)) bad.push(`${at}：不可以，卻回了 ${r.out.status} ${r.out.text.slice(0, 120)}`);
          if (did) bad.push(`${at}：不可以，卻動到 ${did}`);
          continue;
        }
        if (r.out.status !== (d.says ?? 200)) bad.push(`${at}：可以，卻回了 ${r.out.status} ${r.out.text.slice(0, 120)}`);
        real ||= !!did;
        if (d.can !== "all" && d.can !== "members") continue;
        // 每一位都能按的：只動得到寫著自己名字的
        const also = (t: string): boolean => ["all", who].some((x) => (d.also?.[t] ?? "").split(" ").includes(x));
        const others = r.changes.filter((x) => !SHARED.has(x.table) && !also(x.table) && x.lost.some((row) => !row.includes(`"${PEOPLE[who]}"`)));
        if (others.length || r.lostFiles.length) bad.push(`${at}：動到別人的 ${touched(others, r.lostFiles)}`);
      }
      if (can.size && !real && !d.quiet) bad.push(`${w.key}（${d.to}）：可以的人按了也沒有任何改變，這個例子試不出東西`);
    }
  }
  none(bad);
});

test("一次送很多筆：輪不到他的那幾筆，不會跟著一起改", async () => {
  const x = s.id;
  /** 誰、哪個網址、送什麼；mine＝要真的改到的、not＝一筆都不可以動的。 */
  const list: { who: Who; to: string; method?: string; body: unknown; mine: string; not: string }[] = [
    { who: "chief", to: "/orders/review", body: { ids: [x.order, x.farOrder], ok: true }, mine: x.order, not: x.farOrder },
    { who: "desk", to: "/orders/review", body: { ids: [x.order, x.farOrder], ok: false, why: "試" }, mine: x.farOrder, not: x.order },
    { who: "chief", to: "/admin/content", body: { ids: ["c:c-two", "c:c-far"], do: "state", state: "archived" }, mine: "c-two", not: "c-far" },
    { who: "chief", to: "/admin/content", body: { ids: ["l:l-two", "l:l-far"], do: "to", course: "c-class", block: "bk-class" }, mine: "l-two", not: "l-far" },
    { who: "other", to: "/locker/delete", body: { files: [x.mine.file, x.file] }, mine: x.mine.file, not: x.file },
    { who: "other", to: "/locker/level", body: { files: [x.mine.file, x.file], level: "public" }, mine: x.mine.file, not: x.file },
    { who: "other", to: "/lists/order", method: "PUT", body: { ids: [x.list, "x1", "x2", x.mine.list] }, mine: x.mine.list, not: x.list },
    { who: "owner", to: "/notices/read", body: { ids: ["note1", "note2"] }, mine: "note1", not: "note2" },
  ];
  for (const t of list) {
    const r = await s.once(() => hit(t.who, t.method ?? "POST", `/api/v3${t.to}`, t));
    const lost = r.changes.flatMap((c) => c.lost);
    assert.ok(lost.some((row) => row.includes(`"id":"${t.mine}"`)), `${t.to}：自己的那一筆要改到，回了 ${r.out.status} ${r.out.text.slice(0, 200)}`);
    assert.ok(!lost.some((row) => row.includes(`"id":"${t.not}"`)), `${t.to}：不是他的那一筆被改了`);
  }
});

/** 亂送的內容：不是一包資料、格式不對、該是文字的地方放別的。 */
const ODD = ["null", "[]", "7", '"字"', "{", "", '{"ids":[null,{},7],"items":[null,7,"x"],"list":[null,[]],"files":[null],"events":[null,7],"edits":{"c.title":null,"x":7},"change":7,"filter":7,"id":{},"name":{},"body":[],"url":7,"to":{}}'];
const WRONG = [null, 7, "", [], {}, [null], ["constructor"], "constructor", "長".repeat(20_000)];
/** 網址裡的編號換成這些：程式語言自己的名字、解不開的符號。 */
const NAMES = ["constructor", "__proto__", "%E0%A4%A"];
test("亂送的內容只會被退回，不會當掉", async () => {
  const bad: string[] = [];
  for (const w of ways) {
    if (w.need === "internal") continue;
    const list = rowsOf(w.key);
    for (const d of list.length ? list : [{ to: "", can: "boss" } as Door]) {
      const who = [...allowed(d)].at(-1) ?? "boss";
      const url = d.to ? urlOf(w, d) : w.url;
      const bodies = [...ODD, ...(d.body ? Object.keys(d.body).flatMap((k) => WRONG.map((v) => JSON.stringify({ ...(d.body as object), [k]: v }))) : [])];
      await s.once(async () => {
        for (const raw of bodies) {
          const r = await hit(who, w.method, url, { raw });
          if (r.status >= 500 && !/busy$/.test(r.code)) bad.push(`${w.key}｜${who} 送 ${raw.slice(0, 80)}：回了 ${r.status} ${r.text.slice(0, 160)}`);
        }
      });
    }
  }
  for (const w of ways) {
    // 會員中心的路徑由會員中心自己擋
    if (w.need === "internal" || w.key === "POST /id/*") continue;
    const [parts, real] = [w.key.split(" ").at(-1)!.split("/"), (rowsOf(w.key)[0]?.to ?? w.url.replace(/^\/api\/v\d/, "")).split("?")[0]!.split("/")];
    for (const i of parts.keys()) for (const v of /^[:*]/.test(parts[i]!) ? NAMES : []) {
      const url = (w.key.startsWith("v2 ") ? "/api/v2" : "/api/v3") + real.map((p, n) => (n === i ? v : p)).join("/");
      const { out } = await s.once(() => hit("boss", w.method, url, rowsOf(w.key)[0]));
      if (out.status >= 500 && !/busy$/.test(out.code)) bad.push(`${w.key}｜網址是 ${url}：回了 ${out.status} ${out.text.slice(0, 160)}`);
    }
  }
  none(bad);
  assert.equal(s.one("SELECT COUNT(*) AS n FROM lists WHERE member_id = 'partner'").n, 1, `${NOW} 的場景要原封不動`);
});

test("會員中心沒有回答：照最後一次知道的身分做，或請他等一下；不說成沒有權限，也不會做了一半叫他重來", async () => {
  const total = (): number => [s.env.DB, s.env.CHAT, s.env.WATCH].reduce((n, d) => n + (d.raw.prepare("SELECT total_changes() AS n").get() as { n: number }).n, 0);
  /** 資料庫動過幾次以後開始不回答；-1＝從頭到尾都不回答。 */
  let from = Infinity;
  for (const [o, down] of [[s.roster, new RosterDown("測試：剛好沒有回答")], [s.center, new IdError(503, "identity_busy", "測試：剛好沒有回答")]] as const)
    for (const [k, f] of Object.entries(o as unknown as Record<string, unknown>)) if (typeof f === "function") Object.assign(o, { [k]: (...a: unknown[]) => (total() > from ? Promise.reject(down) : f.apply(o, a)) });
  const bad: string[] = [];
  for (const w of ways) for (const d of rowsOf(w.key)) {
    const can = allowed(d);
    const send = (who: Who, start: () => number) => s.once(() => ((from = start()), hit(who, w.method, urlOf(w, d), d).finally(() => (from = Infinity))));
    const say = (who: Who, what: string, r: { out: Sent; changes: Change[]; lostFiles: string[] }) => bad.push(`${w.key}（${d.to}）｜${who} ${what}：回了 ${r.out.status} ${r.out.text.slice(0, 120)}，動到 ${touched(r.changes, r.lostFiles)}`);
    for (const who of [...can].slice(-1)) {
      const all = await send(who, () => -1);
      if (all.out.status >= 500 ? touched(all.changes.filter((x) => x.table !== "errors"), all.lostFiles) : all.out.status >= 400 && all.out.status !== d.says) say(who, "可以做，會員中心一直沒回答", all);
      // 前台收到「忙碌」會自己再送兩次（packages/kit/src/data/client.ts）：已經寫進去的這樣回，就會做三次、AI 也用三次
      const late = await send(who, total);
      if (late.out.status >= 500) say(who, "寫進去以後會員中心才沒回答", late);
    }
    for (const who of MEMBERS.filter((x) => !can.has(x)).slice(0, 1)) {
      const r = await send(who, () => -1);
      if (r.changes.length || r.lostFiles.length) say(who, "不可以做，會員中心一直沒回答", r);
    }
  }
  none(bad);
});
