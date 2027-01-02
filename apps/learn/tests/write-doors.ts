/**
 * 每一個寫入的網址一列：拿誰的什麼東西來試、誰可以。功能頁（page:）、超級管理員（super）、內部（internal）的由 write-guard.test.ts 自動算，
 * 只有「進得去那一頁、但不是每一筆都能動」的才寫在這裡。
 * 新增一個寫入的網址，這裡沒有寫，測試就會說少了哪一個：請想清楚誰可以、別人的東西會不會被動到，再寫上去。
 */
import { firstCells } from "../src/shared.ts";
import type { Stage } from "./write-stage.ts";

export type Door = {
  to: string;
  body?: unknown;
  /** 內容不是 JSON：照片、縮圖、檔案。 */
  file?: "image" | "jpeg" | "video";
  /** 誰可以：空白隔開的身分；all＝連沒登入的都可以、members＝每一位會員（而且只動得到自己的東西）、nobody＝從外面誰都不行。 */
  can: string;
  /** 可以的人會得到的回答；沒寫就是 200。 */
  says?: number;
  /** 不可以的人會得到的回答；沒寫就是 4 開頭的都算。不管回什麼，都不可以改到任何東西。 */
  no?: number;
  /** 本來就不會改到東西的（只是問一下、算給你看）。 */
  quiet?: true;
  /** 每個人都能按的那種，另外會動到哪張表裡不是寫著他名字的列、哪些人會（all＝每一個人）。 */
  also?: Record<string, string>;
};
/** 後台的網址只試門擋不擋得住：路徑裡的編號隨便給一個真的有的。 */
const IDS: Record<string, string> = {
  "/admin/speakers": "p1", "/admin/words/lessons": "l-n1", "/studio/series": "s-new", "/speech/lesson": "l-two", "/imports/lost": "l-n1", "/depot/files": "f-l-n4", "/admin/parking-lists": "u1", "/studio/slugs": "course",
  "/admin/depot/tags": "1", "/admin/settings": "music", "/admin/health/crons": "daily", "/admin/ask/bank": "qa1", "/admin/trims": "l-n1",
};
export const sample = (path: string): string => path.replace(/\/:\w+/g, (_, at: number) => `/${IDS[path.slice(0, at)] ?? "x1"}`).replace("*", "me/x1");
const [EDITORS, STAFF, HQ] = ["editor chief hq boss", "helper editor chief hq boss", "hq boss"];
// 名單、幫手只給課程的管理者；小編沒有
const MANAGERS = "chief hq boss";
const MEMBERS = "members";

export const doors = (x: Stage["id"]): Record<string, Door | Door[]> => ({
  // ── 地基、登入、會員 ──
  "POST /undo/:id": [{ to: "/undo/undo-owner", can: "owner boss" }, { to: "/undo/site.settings:learn", can: "nobody" }],
  "POST /client-errors": { to: "/client-errors", body: { message: "試" }, can: "all" },
  "POST /session/redeem": { to: "/session/redeem", body: { code: "x", state: "y" }, can: "nobody" },
  "POST /session/upgrade": { to: "/session/upgrade", body: {}, can: MEMBERS, quiet: true }, // 已經登入了：照用現在這一個
  "POST /session/end": { to: "/session/end", body: { which: "this" }, can: "all" },
  "POST /speed": { to: "/speed", body: { list: [{ k: "open", ms: 900 }] }, can: "all" },
  "POST /id/*": { to: "/id/me/nothing", body: {}, can: "nobody" },
  "POST /invite/click": { to: "/invite/click", body: { ref: "TW1000007", path: "/", title: "首頁" }, can: "all" },
  "POST /members/device": { to: "/members/device", body: { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", w: 390, h: 844, dpr: 3 }, can: MEMBERS },
  "POST /members/picks": { to: "/members/picks", body: { lists: [x.list], courses: ["c-new"] }, can: MEMBERS },
  "PUT /members/am-card": { to: "/members/am-card", body: { img: "data:image/png;base64,iVBORw0KGgoAAAA=" }, can: MEMBERS },
  "PUT /members/am-card/text": { to: "/members/am-card/text", body: { text: "DEMO" }, can: MEMBERS, quiet: true },
  "DELETE /members/am-card": { to: "/members/am-card", can: MEMBERS },
  "POST /track": { to: "/track", body: { open: 1, list: [["course", "c-new", 1]] }, can: "all" },
  // ── 看影片、短影音、留言、讚、訂閱 ──
  "POST /courses/:id/hide": { to: "/courses/c-new/hide", body: { on: true }, can: MEMBERS },
  "POST /watch": { to: "/watch", body: { list: [{ lesson: "l-n1", key: x.ticket, cells: firstCells(50), pos: 100, long: 1000, sec: 90 }] }, can: MEMBERS }, // 憑據是「本人」的，別人送來不算
  "PUT /me/cc-style": { to: "/me/cc-style", body: { style: { size: 2 } }, can: MEMBERS },
  "POST /courses/:id/open": { to: "/courses/c-new/open", can: "all" },
  "POST /lessons/:id/played": { to: "/lessons/l-n1/played", can: "all" },
  // 影片播不出來：每個人都可以按；只會多一則給超級管理員的通知，和記下這支影片還在不在（問影片網站的結果，不是他說了算）
  "POST /lessons/:id/broken": { to: "/lessons/l-n1/broken", can: "all", also: { notices: "all", media: "all" } },
  "POST /reels/events": { to: "/reels/events", body: { events: [{ reel: "l-s1", kind: "show", sec: 3 }] }, can: "all" },
  "POST /reels/frame": { to: "/reels/frame", body: { id: "l-s1", at: "0" }, can: "all" },
  // 分享人、被回覆的人收到的那一則會接著加
  "POST /comments": [undefined, x.talk].map((parent) => ({ to: "/comments", body: { kind: "play", id: "l-n1", lesson: "l-n1", body: "謝謝", sec: 3, parent }, can: MEMBERS, also: { notices: "all" } })),
  "PUT /comments/:id": { to: `/comments/${x.comment}`, body: { body: "改掉" }, can: "owner" },
  "DELETE /comments/:id": [{ to: `/comments/${x.comment}`, can: `owner ${EDITORS}` }, { to: `/comments/${x.talk}`, can: `owner ${HQ}` }],
  "POST /comments/:id/pin": [{ to: `/comments/${x.comment}/pin`, body: { on: true }, can: EDITORS }, { to: `/comments/${x.talk}/pin`, body: { on: true }, can: `owner ${HQ}` }],
  "POST /comments/:id/block": { to: `/comments/${x.comment}/block`, body: { on: true }, can: "other helper editor desk chief hq boss" },
  "POST /comments/:id/report": { to: `/comments/${x.comment}/report`, body: { why: "試" }, can: "other helper editor desk chief hq boss" },
  "POST /comments/:id/settle": { to: `/comments/${x.comment}/settle`, body: { ok: true }, can: EDITORS },
  "POST /shared": { to: "/shared", body: { kind: "course", id: "c-new" }, can: "all" },
  "POST /view": { to: "/view", body: { kind: "center", id: "u1" }, can: "all" },
  "POST /like": { to: "/like", body: { kind: "play", id: "l-n1", on: true }, can: "all" },
  "POST /follow": { to: "/follow", body: { kind: "series", id: "s-new", on: true }, can: MEMBERS },
  // ── 編課：幫手只有那一堂的教材；小編、會長只有自己中心；總部全部 ──
  "POST /studio/probe": { to: "/studio/probe", body: { url: "https://www.youtube.com/playlist?list=PLdemoDemoDemo01" }, can: `${STAFF} owner`, quiet: true },
  "POST /studio/frames": { to: "/studio/frames", body: { media: "yt:demoVideo01", sec: 12 }, can: `${STAFF} owner` },
  "POST /studio/courses": { to: "/studio/courses", body: { edits: { "c.title": ["", "新的課"] } }, can: EDITORS },
  "POST /studio/courses/:id/publish": [
    { to: "/studio/courses/c-class/publish", body: { edits: { "c.title": ["示範一中心 領導力課程", "改掉"] } }, can: EDITORS },
    { to: "/studio/courses/c-class/publish", body: { edits: { "l:l-class1.title": ["課前影片", "改掉"] } }, can: STAFF },
    { to: "/studio/courses/c-two/publish", body: { edits: { "l:l-two.title": ["一中心的影片", "改掉"] } }, can: EDITORS },
    { to: "/studio/courses/c-far/publish", body: { edits: { "c.title": ["二中心的課", "改掉"] } }, can: HQ },
    // 自己的卡、別張卡的教材編號：改不到，也拉不過來
    { to: "/studio/courses/c-two/publish", body: { edits: { "l:l-far.title": ["二中心的影片", "改掉"] } }, can: "nobody", no: 200 },
    { to: "/studio/courses/c-two/publish", body: { edits: { "l:l-far": [{ id: "l-far", title: "二中心的影片" }, null] } }, can: "nobody", no: 200 },
    { to: "/studio/courses/c-two/publish", body: { edits: { order: [["#bk-two", "l-two"], ["#bk-two", "l-two", "l-far"]] } }, can: "nobody", no: 200 },
    // 不能把自己中心的課掛成別的中心主辦
    { to: "/studio/courses/c-two/publish", body: { edits: { "c.hosts": [[{ unit: "u1", name: "示範一中心" }], [{ unit: "u2", name: "示範二中心" }]] } }, can: HQ },
  ],
  "DELETE /studio/courses/:id": [{ to: "/studio/courses/c-two", can: EDITORS }, { to: "/studio/courses/c-draft", can: HQ }],
  "POST /studio/courses/:id/restore": [{ to: "/studio/courses/c-two/restore", body: { ver: 1 }, can: EDITORS }, { to: "/studio/courses/c-far/restore", body: { ver: 1 }, can: HQ }],
  "POST /studio/lessons/move": [
    { to: "/studio/lessons/move", body: { ids: ["l-class1"], from: "c-class", to: { course: "c-two", block: "bk-two" }, copy: false }, can: EDITORS },
    { to: "/studio/lessons/move", body: { ids: ["l-n1"], from: "c-night", to: { course: "c-two", block: "bk-two" }, copy: false }, can: HQ },
    { to: "/studio/lessons/move", body: { ids: ["l-far"], from: "c-far", to: { course: "c-two", block: "bk-two" }, copy: true }, can: HQ },
    { to: "/studio/lessons/move", body: { ids: ["l-two"], from: "c-two", to: { course: "c-far", block: "bk-far" }, copy: false }, can: HQ },
  ],
  "PUT /studio/courses/:id/helpers/:member": [
    { to: "/studio/courses/c-class/helpers/newbie", body: { review: true }, can: MANAGERS },
    { to: "/studio/courses/c-far/helpers/newbie", body: { review: true }, can: HQ },
  ],
  "DELETE /studio/courses/:id/helpers/:member": [{ to: "/studio/courses/c-class/helpers/helper", can: MANAGERS }, { to: "/studio/courses/c-far/helpers/helper", can: HQ }],
  "POST /studio/trash/:id/back": { to: "/studio/trash/c-invite/back", can: EDITORS },
  "DELETE /studio/trash/:id": { to: "/studio/trash/c-invite", can: HQ },
  "PUT /studio/editors/:member": [
    { to: "/studio/editors/sound", body: { unit: "u1", create: true }, can: "chief hq boss" },
    { to: "/studio/editors/reviewer", body: { unit: "u2", create: true }, can: HQ },
  ],
  "DELETE /studio/editors/:member": { to: "/studio/editors/editor?unit=u1", can: "chief hq boss" },
  "POST /admin/content": [
    { to: "/admin/content", body: { ids: ["c:c-two"], do: "state", state: "archived" }, can: "chief hq boss", no: 200 },
    { to: "/admin/content", body: { ids: ["c:c-far"], do: "state", state: "archived" }, can: HQ, no: 200 },
  ],
  "POST /admin/content/look": { to: "/admin/content/look", body: { ids: ["c:c-two"] }, can: "desk chief hq boss", quiet: true },
  "PUT /admin/settings/:group": [
    { to: "/admin/settings/quotes", body: { change: {} }, can: HQ },
    { to: "/admin/settings/music", body: { change: {} }, can: "boss" },
    { to: "/admin/settings/locker", body: { change: {} }, can: "nobody" },
  ],
  "POST /admin/settings/:group/back": { to: "/admin/settings/music/back", body: { id: "first" }, can: "boss" },
  // ── 圖片、匯入 ──
  "POST /images/:place": { to: "/images/cover", file: "image", can: `${STAFF} owner` },
  "POST /lessons/:id/save": { to: "/lessons/l-n1/save", body: {}, can: "nobody" }, // 這一段不是放在附件的檔案，誰都沒得下載（posters.test.ts 試能下載的）
  "POST /materials/:id/open": { to: "/materials/f-l-n4/open", body: { play: true }, can: MEMBERS },
  "POST /imports/read": { to: "/imports/read", body: { url: "https://www.youtube.com/playlist?list=PLdemoDemoDemo01", course: "c-class" }, can: STAFF },
  "POST /imports/syncs": { to: "/imports/syncs", body: { url: "https://www.youtube.com/playlist?list=PLdemoDemoDemo02", course: "c-class", rule: {} }, can: STAFF },
  "PUT /imports/syncs/:id": [{ to: "/imports/syncs/sync1", body: { ver: "v1", label: "改掉", rule: {} }, can: STAFF }, { to: "/imports/syncs/sync2", body: { ver: "v1", label: "改掉", rule: {} }, can: HQ }],
  "POST /imports/syncs/:id/run": [{ to: "/imports/syncs/sync1/run", body: {}, can: STAFF }, { to: "/imports/syncs/sync2/run", body: {}, can: HQ }],
  "POST /imports/syncs/:id/out": [{ to: "/imports/syncs/sync1/out", body: { at: "2026-12-20T02:00:00.000Z" }, can: STAFF }, { to: "/imports/syncs/sync2/out", body: { at: "2026-12-20T02:00:00.000Z" }, can: HQ }],
  "DELETE /imports/syncs/:id": [{ to: "/imports/syncs/sync1", can: STAFF }, { to: "/imports/syncs/sync2", can: HQ }],
  // ── 問 AI 講師、重點卡、逐字稿 ──
  "POST /ask/:kind/:id": { to: "/ask/lesson/l-two", body: { question: "怎麼開始？" }, can: MEMBERS },
  "POST /ask/taps": { to: "/ask/taps", body: { start: true }, can: MEMBERS },
  "POST /tap-board": { to: "/tap-board", body: { n: 5, best: 5 }, can: MEMBERS },
  "DELETE /ask/:id": { to: "/ask/ask1", can: "owner boss" },
  "PUT /ask/vote/:id": { to: "/ask/vote/qa1", body: { good: true }, can: MEMBERS, also: { ask_bank: "all" } },
  "PUT /ask/add/:id": { to: "/ask/add/qa1", body: { text: "本人補一句" }, can: "owner boss" },
  "PUT /ask/keep/:id": { to: "/ask/keep/ask1", body: { on: true, kind: "person", at: "p1" }, can: "owner boss" }, // 別人問的看不到，也收藏不走
  "PUT /ask/pin/:id": { to: "/ask/pin/p1", body: { on: true }, can: MEMBERS },
  "PUT /ask/person/:id/off": { to: "/ask/person/p1/off", body: { off: true }, can: "owner boss" },
  "POST /cards/:id": { to: "/cards/l-new1", body: {}, can: MEMBERS },
  "PUT /cards/:id": [
    { to: "/cards/l-two", body: { ver: 1, points: [{ title: "一", text: "改掉", sec: 1 }], quiz: [] }, can: EDITORS },
    { to: "/cards/l-n1", body: { ver: 1, points: [{ title: "一", text: "改掉", sec: 1 }], quiz: [] }, can: HQ },
  ],
  "PUT /speech/lesson/:id/text": { to: "/speech/lesson/l-two/text", body: { part: 0, from: 1, to: 4, before: "這是逐字稿的第一句。", after: "這是文字稿的第一句。" }, can: "boss" }, // 逐字稿只有超級管理員和他指定的人看得到、改得到
  "PUT /speech/file/:id/text": { to: `/speech/file/${x.sound}/text`, body: { part: 0, from: 1, to: 4, before: "這是逐字稿的第一句。", after: "這是文字稿的第一句。" }, can: "owner boss" },
  "POST /speech/file/:id/start": { to: `/speech/file/${x.sound}/start`, body: {}, can: "owner boss" },
  "PUT /speech/file/:id": { to: `/speech/file/${x.sound}`, body: { on: false }, can: "owner boss" },
  "PUT /speech/file/:id/summary": { to: `/speech/file/${x.sound}/summary`, body: { text: "改掉" }, can: "owner boss" },
  "POST /me/glossary": { to: "/me/glossary", body: { term: "新詞", wrongs: ["新辭"] }, can: MEMBERS },
  "PUT /me/glossary/:word": { to: `/me/glossary/${x.word}`, body: { term: "寰宇", wrongs: ["還宇"] }, can: "owner" },
  "DELETE /me/glossary/:word": { to: `/me/glossary/${x.word}`, can: "owner" },
  // ── 上傳、人物照（本人、能編課程的人；幫手只限那一堂的分享人） ──
  "POST /files/upload": { to: "/files/upload?name=a.png", file: "image", can: MEMBERS },
  "POST /files/uploads": { to: "/files/uploads", body: { name: "b.mp4", type: "video/mp4", size: 1000 }, can: MEMBERS },
  "PUT /files/uploads/:id/:part": { to: `/files/uploads/${x.upload}/1`, file: "video", can: "owner" },
  "POST /files/uploads/:id/done": { to: `/files/uploads/${x.full}/done`, can: "owner" },
  "DELETE /files/uploads/:id": { to: `/files/uploads/${x.upload}`, can: "owner" },
  "PUT /people/:id/photos": [
    { to: "/people/p1/photos", body: { id: x.face, cover: "lesson/p1/b.jpg", crop: null }, can: `${EDITORS} owner` },
    { to: "/people/p2/photos", body: { cover: "lesson/p1/b.jpg", crop: null }, can: STAFF },
    { to: "/people/p2/photos", body: { id: x.face, cover: "lesson/p1/b.jpg", crop: null }, can: "nobody" }, // 別人的照片編號
    { to: "/people/me/photos", body: { id: x.face, cover: "lesson/p1/b.jpg", crop: null }, can: "owner" },
  ],
  "PUT /people/:id/photos/:photo": [{ to: `/people/p1/photos/${x.face}`, body: { hidden: true }, can: `${EDITORS} owner` }, { to: `/people/p2/photos/${x.face}`, body: { hidden: true }, can: "nobody" }, { to: `/people/me/photos/${x.face}`, body: { hidden: true }, can: "owner" }],
  "DELETE /people/:id/photos/:photo": [{ to: `/people/p1/photos/${x.face}`, can: `${EDITORS} owner` }, { to: `/people/p2/photos/${x.face}`, can: "nobody" }, { to: `/people/me/photos/${x.face}`, can: "owner" }],
  // ── 聊天：只有聊天室裡的人；群發只有有職務的人 ──
  "POST /chat/meet": { to: "/chat/meet", body: { code: "TW1000007" }, can: "other helper editor desk chief hq boss" },
  "POST /chat/friends": { to: "/chat/friends", body: { id: "partner" }, can: "other helper editor desk chief hq boss" },
  "POST /chat/hide": { to: "/chat/hide", body: { id: "partner", on: true }, can: "editor chief hq boss" },
  "POST /chat/tag": { to: "/chat/tag", body: { id: "newbie", tab: "friend", on: true }, can: MEMBERS },
  "POST /chat/open": { to: "/chat/open", body: { to: "partner" }, can: "editor chief hq boss" },
  "POST /chat/share": [
    { to: "/chat/share", body: { to: ["partner2"], items: [{ text: "看這個" }] }, can: MEMBERS },
    { to: "/chat/share", body: { to: ["partner2"], items: [{ file: x.file }] }, can: "owner" }, // 只有自己看得到的檔案
  ],
  // 用自己的名義：15% 以上；用總部：超級管理員和指定的秘書；用中心：那個中心有職務的人、小編、總部的人
  "POST /chat/broadcast/count": [
    { to: "/chat/broadcast/count", body: { sender: "me", filter: {} }, can: "other editor desk owner chief hq boss", quiet: true },
    { to: "/chat/broadcast/count", body: { sender: "c-u1", filter: {} }, can: "editor chief hq boss", quiet: true },
  ],
  "POST /chat/broadcast/test": { to: "/chat/broadcast/test", body: { sender: "c-u1", body: "試", parts: [], filter: {} }, can: "editor chief hq boss" },
  "POST /chat/broadcast": [
    { to: "/chat/broadcast", body: { sender: "me", body: "試", parts: [], filter: {} }, can: "other editor desk owner chief hq boss" },
    { to: "/chat/broadcast", body: { sender: "hq", body: "試", parts: [], filter: {} }, can: "hq boss" },
    { to: "/chat/broadcast", body: { sender: "c-u1", body: "試", parts: [], filter: {} }, can: "editor chief hq boss" },
  ],
  "POST /chat/broadcast/:id/edit": { to: "/chat/broadcast/1/edit", body: { body: "改掉" }, can: "chief" },
  "POST /chat/broadcast/:id/erase": { to: "/chat/broadcast/1/erase", body: {}, can: "chief" },
  "POST /chat/broadcast/:id/go": { to: "/chat/broadcast/3/go", body: {}, can: "editor chief hq boss" },
  "POST /chat/broadcast/:id/hide": { to: "/chat/broadcast/2/hide", body: {}, can: "chief" },
  "POST /chat/:id/read": { to: `/chat/${x.room}/read`, body: { seq: 1 }, can: "owner chief" },
  "POST /chat/:id/send": [{ to: `/chat/${x.room}/send`, body: { items: [{ text: "插話" }] }, can: "owner chief" }, { to: `/chat/${x.room}/send`, body: { items: [{ file: x.file }] }, can: "owner" }],
  "POST /chat/:id/recall": { to: `/chat/${x.room}/recall`, body: { seq: 1 }, can: "owner" },
  "POST /chat/:id/pin": { to: `/chat/${x.room}/pin`, body: { on: true }, can: "owner chief" },
  // ── 通知、LINE ──
  "POST /notices/read": { to: "/notices/read", body: { helper: "comment", until: "9" }, can: MEMBERS },
  "PUT /notices/settings": { to: "/notices/settings", body: { mail: false }, can: MEMBERS },
  "POST /notices/homework/read": { to: "/notices/homework/read", body: { id: 1 }, can: MEMBERS, quiet: true }, // 由繳作業系統自己記
  "POST /push/devices": { to: "/push/devices", body: x.phone2, can: MEMBERS },
  "DELETE /push/devices/:id": { to: `/push/devices/${x.phone}`, can: MEMBERS },
  "POST /push/off": { to: "/push/off", body: { endpoint: x.device }, can: MEMBERS },
  "POST /push/test": { to: "/push/test", can: MEMBERS },
  "POST /push/renew": { to: "/push/renew", body: { old: "https://fcm.googleapis.com/fcm/send/guess", sub: x.phone2 }, can: "nobody", no: 204 },
  "POST /line/bind": [
    { to: "/line/bind", body: { code: "partnercode1" }, can: "owner", quiet: true }, // 已經綁在「本人」身上，別人拿到網址也綁不走
    { to: "/line/bind", body: { code: "newlinecode1" }, can: MEMBERS },
    { to: "/line/bind", body: { code: "guess0000001" }, can: "nobody" },
  ],
  "DELETE /line/bind": { to: "/line/bind", can: MEMBERS },
  "POST /line/auto": { to: "/line/auto", can: MEMBERS },
  // ── 儲存櫃：主人和超級管理員 ──
  "POST /locker/files": { to: "/locker/files", body: { owner: "partner", items: [{ hash: x.spare, name: "備用.png" }] }, can: "owner" }, // 自己傳上來的檔案才放得進去
  "POST /locker/links": { to: "/locker/links", body: { owner: "partner", url: "https://example.com/a" }, can: "owner boss" },
  "PUT /locker/files/:id": { to: `/locker/files/${x.open}`, body: { name: "改掉.png" }, can: "owner boss" },
  "PUT /locker/files/:id/thumb": { to: `/locker/files/${x.open}/thumb`, file: "jpeg", can: "owner boss" },
  "POST /locker/files/:id/replace": { to: `/locker/files/${x.open}/replace`, body: { url: "https://example.com/b" }, can: "owner boss" },
  "POST /locker/files/:id/grab": { to: `/locker/files/${x.sph}/grab`, can: "owner boss" },
  "POST /locker/files/:id/publish": [
    { to: `/locker/files/${x.open}/publish`, body: { kind: "poster", unit: "u1" }, can: "boss" },
    { to: `/locker/files/${x.mine.chief}/publish`, body: { kind: "poster", unit: "u1" }, can: "chief boss" },
    { to: `/locker/files/${x.mine.chief}/publish`, body: { kind: "poster", unit: "u2" }, can: "boss" }, // 會長只能上架到自己中心
  ],
  // 沒寫 owner＝自己的儲存櫃：拿別人的檔案編號、資料夾編號來，一樣動不到
  "POST /locker/level": [
    { to: "/locker/level", body: { owner: "partner", files: [x.file], folders: [x.folder], level: "public" }, can: "owner boss" },
    { to: "/locker/level", body: { files: [x.file], folders: [x.folder], level: "public" }, can: "owner", no: 200 },
  ],
  "POST /locker/move": [
    { to: "/locker/move", body: { owner: "partner", files: [x.file], to: x.folder }, can: "owner boss" },
    { to: "/locker/move", body: { files: [x.mine.file], to: x.folder }, can: "nobody", no: 200 },
  ],
  "POST /locker/delete": [
    { to: "/locker/delete", body: { owner: "partner", files: [x.file] }, can: "owner boss" },
    { to: "/locker/delete", body: { files: [x.file], folders: [x.folder] }, can: "owner", no: 200 },
  ],
  "POST /locker/restore": [{ to: "/locker/restore", body: { owner: "partner", files: [x.gone] }, can: "owner boss" }, { to: "/locker/restore", body: { files: [x.gone] }, can: "owner", no: 200 }],
  "POST /locker/folders": [{ to: "/locker/folders", body: { owner: "partner", name: "別人加的" }, can: "owner boss" }, { to: "/locker/folders", body: { name: "放在別人的裡面", parent: x.folder }, can: "owner" }],
  "PUT /locker/folders/:id": { to: `/locker/folders/${x.folder}`, body: { name: "改掉" }, can: "owner boss" },
  "DELETE /locker/folders/:id": { to: `/locker/folders/${x.folder}`, can: "owner boss" },
  "PUT /locker/settings": { to: "/locker/settings", body: { terms: 1 }, can: MEMBERS },
  "POST /channel/events": { to: "/channel/events", body: { events: [{ id: x.open, kind: "show" }] }, can: "all" },
  "POST /depot/files/:id/open": { to: "/depot/files/f-l-n4/open", body: { play: true }, can: MEMBERS },
  // ── 我的夥伴、澆水 ──
  "POST /home/water": { to: "/home/water", can: MEMBERS },
  // ── 中心：自己中心的會長、小編，和總部 ──
  "PUT /centers/:id/reel": [{ to: "/centers/u1/reel", body: { sec: 4 }, can: EDITORS }, { to: "/centers/u2/reel", body: { sec: 4 }, can: HQ }],
  "PUT /centers/:id/info": [{ to: "/centers/u1/info", body: { note: "改掉" }, can: EDITORS }, { to: "/centers/u2/info", body: { note: "改掉" }, can: HQ }],
  "PUT /centers/:id/schedules/:ym": [{ to: "/centers/u1/schedules/2026-12", file: "image", can: EDITORS }, { to: "/centers/u2/schedules/2026-12", file: "image", can: HQ }],
  "DELETE /centers/:id/schedules/:ym": { to: "/centers/u1/schedules/2026-12", can: EDITORS },
  "POST /centers/:id/albums": [{ to: "/centers/u1/albums", body: { title: "新的一本" }, can: EDITORS }, { to: "/centers/u2/albums", body: { title: "新的一本" }, can: HQ }],
  "PUT /centers/:id/albums/order": [{ to: "/centers/u1/albums/order", body: { ids: ["ca1"] }, can: EDITORS }, { to: "/centers/u2/albums/order", body: { ids: ["ca2"] }, can: HQ }],
  "PUT /centers/:id/albums/:aid": [{ to: "/centers/u1/albums/ca1", body: { title: "改掉" }, can: EDITORS }, { to: "/centers/u2/albums/ca1", body: { title: "改掉" }, can: "nobody" }],
  "DELETE /centers/:id/albums/:aid": [{ to: "/centers/u1/albums/ca1", can: EDITORS }, { to: "/centers/u2/albums/ca2", can: HQ }],
  "PUT /centers/:id/photos/many": [{ to: "/centers/u1/photos/many", body: { ids: [x.flat], scope: "center" }, can: EDITORS }, { to: "/centers/u2/photos/many", body: { ids: [x.flat], scope: "center" }, can: "nobody" }],
  "POST /centers/:id/photos/drop": [{ to: "/centers/u1/photos/drop", body: { ids: [x.flat] }, can: EDITORS }, { to: "/centers/u2/photos/drop", body: { ids: [x.flat] }, can: "nobody" }],
  "PUT /centers/:id/photos/order": { to: "/centers/u1/photos/order", body: { ids: [x.photo] }, can: EDITORS },
  "POST /centers/:id/photos/:use": [{ to: "/centers/u1/photos/edm", file: "image", can: EDITORS }, { to: "/centers/u2/photos/edm", file: "image", can: HQ }],
  "PUT /centers/:id/photos/:pid": [{ to: `/centers/u1/photos/${x.photo}`, body: { text: "改掉" }, can: EDITORS }, { to: `/centers/u2/photos/${x.photo}`, body: { text: "改掉" }, can: "nobody" }],
  "DELETE /centers/:id/photos/:pid": [{ to: `/centers/u1/photos/${x.photo}`, can: EDITORS }, { to: `/centers/u2/photos/${x.photo}`, can: "nobody" }],
  "POST /centers/:id/files": [{ to: "/centers/u1/files", body: { links: [{ url: "https://example.com/a" }] }, can: EDITORS }, { to: "/centers/u2/files", body: { links: [{ url: "https://example.com/a" }] }, can: HQ }],
  "PUT /centers/:id/files/:fid": [{ to: "/centers/u1/files/cf1", body: { name: "改掉" }, can: EDITORS }, { to: "/centers/u2/files/cf2", body: { name: "改掉" }, can: HQ }],
  "DELETE /centers/:id/files/:fid": [{ to: "/centers/u1/files/cf1", can: EDITORS }, { to: "/centers/u2/files/cf2", can: HQ }],
  "POST /centers/:id/files/:fid/open": { to: "/centers/u1/files/cf1/open", body: { play: true }, can: MEMBERS },
  // ── 報名、審核、幫手 ──
  "POST /orders": { to: "/orders", body: { course: "c-class" }, can: "other desk owner" },
  "POST /orders/:id/cancel": { to: `/orders/${x.order}/cancel`, can: "owner" },
  "POST /orders/review": [
    { to: "/orders/review", body: { ids: [x.order], ok: true }, can: "helper chief hq boss" },
    { to: "/orders/review", body: { ids: [x.farOrder], ok: true }, can: `desk ${HQ}` },
  ],
  "POST /orders/:id/out": [{ to: `/orders/${x.order}/out`, body: { why: "試" }, can: `helper ${MANAGERS}` }, { to: `/orders/${x.farOrder}/out`, body: { why: "試" }, can: `desk ${HQ}` }],
  "POST /courses/:id/helper-invites": [{ to: "/courses/c-class/helper-invites", body: { review: true }, can: MANAGERS }, { to: "/courses/c-far/helper-invites", body: { review: true }, can: HQ }],
  "POST /helper-invites/:token/accept": [{ to: `/helper-invites/${x.invite}/accept`, can: MEMBERS, also: { helper_invites: "all" } }, { to: "/helper-invites/nothing/accept", can: "nobody" }],
  // ── 清單 ──
  "POST /lists": { to: "/lists", body: { title: "新的" }, can: MEMBERS },
  "PUT /lists/order": { to: "/lists/order", body: { ids: [x.list] }, can: MEMBERS },
  "PUT /lists/:id": { to: `/lists/${x.list}`, body: { title: "改掉" }, can: "owner" },
  "DELETE /lists/:id": { to: `/lists/${x.list}`, can: "owner" },
  "PUT /lists/:id/items": { to: `/lists/${x.list}/items`, body: { put: true, kind: "lesson", id: "l-n2" }, can: "owner" },
  "PUT /lists/:id/items/order": [
    { to: `/lists/${x.list}/items/order`, body: { ids: [x.tile2, x.tile] }, can: "owner" },
    { to: `/lists/${x.mine.list}/items/order`, body: { ids: [x.tile2, x.tile] }, can: "nobody", no: 200 },
  ],
  "PUT /lists/:id/items/:item": [
    { to: `/lists/${x.list}/items/${x.tile}`, body: { note: "改掉" }, can: "owner" },
    { to: `/lists/${x.mine.list}/items/${x.tile}`, body: { note: "改掉" }, can: "nobody" },
  ],
  "POST /lists/:id/share": { to: `/lists/${x.list}/share`, can: "owner" },
  "POST /lists/:id/copy": { to: `/lists/${x.list}/copy`, can: MEMBERS, also: { lists: "all" } }, // 被存了幾次
  "POST /lists/:id/hit": { to: `/lists/${x.list}/hit`, body: { item: x.tile }, can: "all", also: { list_items: "all" } }, // 被按了幾次
  // ── 照片、食譜、成就 ──
  "PUT /photos/:id/video": [{ to: `/photos/${x.shot}/video?seconds=9`, file: "video", can: EDITORS }, { to: `/photos/${x.farShot}/video?seconds=9`, file: "video", can: HQ }],
  "POST /blocks/:id/photos": [{ to: "/blocks/bk-class/photos", file: "image", can: EDITORS }, { to: "/blocks/bk-far/photos", file: "image", can: HQ }],
  "PUT /blocks/:id/photos/order": [{ to: "/blocks/bk-class/photos/order", body: { ids: [x.shot] }, can: EDITORS }, { to: "/blocks/bk-far/photos/order", body: { ids: [x.farShot] }, can: HQ }],
  "DELETE /blocks/:id/photos/:pid": [
    { to: `/blocks/bk-class/photos/${x.shot}`, can: EDITORS },
    { to: `/blocks/bk-far/photos/${x.farShot}`, can: HQ },
    { to: `/blocks/bk-class/photos/${x.farShot}`, can: "nobody" },
  ],
  "POST /recipes": { to: "/recipes", can: MEMBERS },
  "PUT /recipes/:id": { to: `/recipes/${x.recipe}`, body: { title: "改掉" }, can: `owner ${HQ}` },
  "DELETE /recipes/:id": { to: `/recipes/${x.recipe}`, can: `owner ${HQ}` },
  "POST /recipes/:id/review": { to: `/recipes/${x.recipe}/review`, body: { ok: true }, can: HQ },
  "PUT /recipes/:id/author": { to: `/recipes/${x.recipe}/author`, body: { member: "newbie" }, can: HQ },
  "POST /recipes/:id/photos": { to: `/recipes/${x.recipe}/photos`, file: "image", can: `owner ${HQ}` },
  "PUT /recipes/:id/photos/order": { to: `/recipes/${x.recipe}/photos/order`, body: { ids: [x.food] }, can: `owner ${HQ}` },
  "DELETE /recipes/:id/photos/:pid": [{ to: `/recipes/${x.recipe}/photos/${x.food}`, can: `owner ${HQ}` }, { to: `/recipes/${x.mine.recipe}/photos/${x.food}`, can: "nobody" }],
  "POST /recipe-kinds": { to: "/recipe-kinds", body: { name: "午餐" }, can: HQ },
  "PUT /recipe-kinds": { to: "/recipe-kinds", body: { ids: [x.kind] }, can: HQ },
  "DELETE /recipe-kinds/:id": { to: `/recipe-kinds/${x.kind}`, can: HQ },
  // NAS 上的小程式：只認簽名，會員送什麼都不收。
  "POST /depot/nas": { to: "/depot/nas", body: { items: [] }, can: "nobody" },
  "POST /depot/nas/gone": { to: "/depot/nas/gone", body: { ids: [] }, can: "nobody" },
  "POST /depot/nas/todo": { to: "/depot/nas/todo", body: {}, can: "nobody" },
  "PUT /depot/nas/:id/cover": { to: "/depot/nas/a1/cover", can: "nobody" },
  "POST /did": { to: "/did", body: { what: "schedule" }, can: MEMBERS },
  // ── 舊網址 /api/v2 還留著的：別的系統、瀏覽器的背景程式、信裡的連結會打進來 ──
  "v2 POST /client-errors": { to: "/client-errors", body: { message: "試" }, can: "all" },
  "v2 POST /push/renew": { to: "/push/renew", body: { old: "https://fcm.googleapis.com/fcm/send/guess", sub: x.phone2 }, can: "nobody", no: 204 },
  "v2 POST /mail/unsub": { to: "/mail/unsub", body: { t: "guess" }, can: "nobody", no: 200 },
  "v2 POST /internal/notices": { to: "/internal/notices", body: { member_id: "partner" }, can: "nobody" },
  "v2 POST /line/webhook": { to: "/line/webhook", body: { events: [{ type: "message" }] }, can: "nobody" },
});
