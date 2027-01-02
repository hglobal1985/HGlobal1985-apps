/**
 * 每一個讀的網址要打哪幾個（tests/see.test.ts 用）。新增讀的網址一定要在這裡補一行，不然測試會提醒。
 * each＝直接指到那一種看不到的內容（別人給了他連結）；其他的＝清單、搜尋、自己的東西（不可以自己冒出來）。
 * mark 的意思看 see-kit.ts 的 Shot；{room}＝測試世界裡主人和別人的那一間聊天室。
 */
import { type Shot, each, mark, plain, whole } from "./see-kit.ts";
import { BACKUP, HOLDER, HOLDER_CODE, INVITE, KINDS, type Kind, LOOSE, out, secret, ytOf } from "./see-world.ts";

const q = encodeURIComponent;
const HIS = `r2:locker/${HOLDER}/lkv.pdf`;
const SPEECH = q(HIS);
/** 主人的個人頁，和他私密、自訂檔案的分享網址。 */
const HIS_PATHS = [`/${HOLDER_CODE}`, ...["lk1", "lk2", "lkv"].map((x) => `/${HOLDER_CODE}/2026-${x}`)];
/** 後台一般的頁：打一次就好（給不給進由權限那一條檢查）。 */
const bare = plain("");

export const SHOTS: Record<string, Shot[]> = {
  "/boot": [
    ...plain("?path=/", "?path=/find", "?path=/good", "?path=/903", "?path=/search&search=?q=%E8%A8%98%E8%99%9F", ...HIS_PATHS.map((x) => `?path=${x}`)), ...mark({ mine: true }, plain("?path=/me")), ...mark({ mix: true }, plain("?path=/good/mix")),
    ...each((_, i) => [`?path=/903/x${i}`, `?path=/903/x${i}&search=?1`, `?path=/903/x${i}&search=?3`, `?path=/course/90${i}`]), ...mark({ person: true }, each((_, i) => [`?path=/speaker9${i}`])),
  ],
  "/at": [...plain(...HIS_PATHS.map((x) => `?path=${x}`)), ...mark({ person: true }, each((_, i) => [`?path=/903/x${i}`, `?path=/course/90${i}`, `?path=/speaker9${i}`]))],
  "/version": bare, "/skins/now": bare,
  // ── 會員 ──
  "/session/ways": bare, "/session/start": bare, "/session/callback": bare, "/session/list": bare,
  "/id/*": whole("/id/card/page?b=%7B%22id%22%3A%22holder%22%7D"),
  "/members/:id/devices": whole(`/members/${HOLDER}/devices`),
  "/invite/mine": bare, "/invite/from/:code": whole("/invite/from/TW1000007"), "/members/pairs": bare,
  "/members/am-card": bare, "/members/scan": plain("?code=TW1000007"), "/members/picks": bare, "/members/:id/picks": whole(`/members/${HOLDER}/picks`),
  // ── 看 ──
  "/reels/feed": mark({ reel: true }, [...plain("", "?tab=for", "?tab=subs", "?tab=food", "?tab=beauty", "?tab=tech"), ...each((k, i) => [`?open=${q(`/reel/903/x${i}/2`)}`, `?open=${q(`/?reel=m-${k}-s`)}`])]),
  "/reels/captions/:id": each((k) => [`/reels/captions/m-${k}-v?at=0`, `/reels/captions/m-${k}-s?at=0`]),
  "/admin/reel-films": bare,
  "/admin/reel-topics": plain("?words=a"), "/admin/reels-stats": bare, "/admin/reels-stats/never": bare,
  "/courses/:id": [...mark({ mix: true }, whole("/courses/x-mix")), ...each((k) => [`/courses/x-${k}`], true)],
  "/courses/:id/said": each((k) => [`/courses/x-${k}/said?q=${q("記號內字幕")}`], true),
  "/lessons/:id/play": [
    ...each((k) => ["v", "s", "f", "u", "a"].map((n) => `/lessons/m-${k}-${n}/play`), true), ...mark({ mix: true }, each((k) => ["v", "a"].map((n) => `/lessons/m-${k}-${n}/play?on=x-mix`), true)),
    // 自己打得開的教材，說是從還沒上架的那張卡打開的。
    ...whole("/lessons/m-team-a/play?on=x-wip"),
  ],
  "/lessons/:id/sound": each((k) => [`/lessons/m-${k}-v/sound`, `/lessons/m-${k}-a/sound`], true),
  "/lessons/:id/captions": each((k) => [`/lessons/m-${k}-v/captions`, `/lessons/m-${k}-s/captions`], true),
  "/listen": [...plain("?list=li-partner"), ...mark({ mix: true }, plain("?course=x-mix")), ...each((k) => [`?course=x-${k}`, `?ids=m-${k}-v,m-${k}-a`])],
  "/listen/more": mark({ mine: true }, bare), "/me/cc-style": bare,
  "/comments": [...mark({ mix: true }, plain("?course=x-mix")), ...each((k) => [`?course=x-${k}`, `?kind=play&id=m-${k}-v`, `?kind=course&id=x-${k}&focus=cm-m-${k}-v`])],
  "/comments/names": each((k) => [`?kind=play&id=m-${k}-v`, `?kind=course&id=x-${k}`]),
  "/likers": each((k) => [`?kind=play&id=m-${k}-v`, `?kind=comment&id=cm-m-${k}-v`]),
  "/followers": [...plain(`?kind=channel&id=${HOLDER}`), ...each((k) => [`?kind=course&id=x-${k}`])],
  // ── 後台 ──
  "/admin/today": bare, "/admin/audience": bare, "/admin/content": plain("", "?q=%E8%A8%98%E8%99%9F", "?state=draft", "?state=gone"), "/admin/content/ids": plain("", "?q=%E8%A8%98%E8%99%9F"), "/admin/log": bare,
  "/admin/people": bare, "/admin/often": bare, "/admin/pictures": bare, "/admin/switches": bare, "/admin/terms": bare, "/admin/terms/courses": plain("?kind=cat&name=%E7%A4%BA%E7%AF%84%E5%88%86%E9%A1%9E"),
  "/admin/why": each((k) => [`?course=x-${k}&who=partner`, `?course=x-${k}&lesson=m-${k}-v&who=guest`]), "/admin/why/people": plain("?q=%E7%AF%84%E4%BE%8B"), "/admin/why/items": mark({ mix: true }, plain(`?q=${q("記號外")}`, `?q=${q("https://learn.hglobal1985.com/903/x0")}`)),
  "/admin/settings/:group": whole("/admin/settings/share"), "/admin/settings/:group/log": whole("/admin/settings/share/log"),
  "/admin/stats": bare, "/admin/stats/top": plain("?kind=course", "?kind=lesson", "?kind=file", "?kind=series"), "/admin/stats/own": bare, "/learning/boards/:board": whole("/learning/boards/learn"),
  "/admin/health": bare, "/admin/cost": bare, "/admin/backups": bare, "/admin/backups/:id": whole(`/admin/backups/${BACKUP}`),
  "/admin/backups/:id/diff": whole(...[["files", "locker_files"], ["files", "locker_folders"], ["files", "line_binds"], ["files", "line_inbox"], ["notices", "notices"], ["other", "preview_pages"]].map(([part, only]) => `/admin/backups/${BACKUP}/diff?part=${part}&only=${only}&at=0`)),
  "/admin/storage": bare, "/admin/nas": bare, "/admin/after": bare, "/admin/after/old": bare, "/admin/after/old/:file": whole("/admin/after/old/1.jpg"), "/admin/versions": bare,
  // ── 編輯 ──
  "/studio/options": mark({ person: true }, bare), "/studio/people": plain(`?q=${q("記號外人")}`), "/studio/cards": plain("", `?q=${q("記號外題")}`, `?for=link&q=${q("記號外題")}`), "/studio/new": [...plain("?series=s-good"), ...each((k) => [`?copy=x-${k}`])],
  "/studio/peek": each((k) => [`?media=${q(`mux:${secret(k)}`)}&at=1`, `?media=${q(`yt:${ytOf(k)}`)}`]),
  "/studio/courses/:id/kinds": each((k) => [`/studio/courses/x-${k}/kinds`], true),
  "/studio/courses/:id": each((k) => [`/studio/courses/x-${k}`], true), "/studio/courses/:id/impact": each((k) => [`/studio/courses/x-${k}/impact`], true),
  "/studio/urls": [...plain("?series=s-good"), ...each((k) => [`?id=x-${k}`])], "/studio/courses/:id/originals": each((k) => [`/studio/courses/x-${k}/originals`], true),
  "/studio/courses/:id/versions": each((k) => [`/studio/courses/x-${k}/versions`], true), "/studio/courses/:id/versions/:ver": each((k) => [`/studio/courses/x-${k}/versions/1`], true),
  "/studio/courses/:id/helpers": each((k) => [`/studio/courses/x-${k}/helpers`], true), "/studio/courses/:id/helpers/find": each((k) => [`/studio/courses/x-${k}/helpers/find?q=${q("範例")}`], true),
  "/studio/trash": bare, "/studio/editors": bare, "/studio/editors/find": plain(`?q=${q("範例")}`), "/studio/series": bare, "/studio/series/:id/kinds": whole("/studio/series/s-good/kinds"), "/studio/series/:id": whole("/studio/series/s-good"), "/studio/brands": bare, "/studio/slugs": bare, "/studio/slugs/why": plain("?kind=series&slug=night"), "/studio/shorts": bare,
  // ── 影音、匯入 ──
  "/media/clip": plain("?k=clip/see/a.mp4"), "/admin/openers": bare, "/admin/covers": plain("", "?kind=person"), "/admin/loose": plain("", "?tab=file", "?tab=trash"), "/admin/loose/open": Object.values(LOOSE).map((x) => ({ url: `?key=${q(x)}` })), "/admin/cover-ai": bare, "/admin/cover-ai/list": plain("", `?q=${q("記號")}`, "?show=files"), "/admin/cover-rules": bare, "/admin/mux": bare, "/admin/shrink": bare,
  "/imports/picker": bare, "/imports/courses/:id": each((k) => [`/imports/courses/x-${k}`], true), "/imports/syncs": bare, "/imports/syncs/:id/found": whole("/imports/syncs/sy-1/found"), "/imports/dups": bare,
  // ── AI、逐字稿、文件 ──
  "/ai/left": plain("?use=askCourse"), "/admin/ai/uses": bare, "/admin/ai": bare, "/admin/posters": bare, "/ask/kept": bare, "/tap-board": bare, "/admin/ask/home": bare, "/admin/ask/qs": plain("", "?least=20", `?q=${q("記號")}`), "/admin/ask/qs/person/:id": whole("/admin/ask/qs/person/p1"), "/admin/ask/bank": plain("", "?f=fresh", "?f=bad", `?f=none&q=${q("記號")}`),
  "/ask/:kind/:id": mark({ open: true }, [...whole("/ask/person/p1"), ...whole("/ask/person/p1?mine=1"), ...mark({ mix: true }, whole("/ask/course/x-mix")), ...each((k) => [`/ask/lesson/m-${k}-v`, `/ask/course/x-${k}`], true), ...mark({ person: true }, each((k) => [`/ask/person/q-${k}`], true))]),
  "/cards/:id": each((k) => [`/cards/m-${k}-v`, `/cards/m-${k}-s`], true),
  "/speech/may": bare, "/admin/speech-readers": bare, "/admin/speech-readers/find": plain(`?q=${q("範例")}`),
  "/speech/lesson/:id": each((k) => [`/speech/lesson/m-${k}-v`, `/speech/lesson/m-${k}-s`], true), "/speech/lesson/:id/text.txt": each((k) => [`/speech/lesson/m-${k}-v/text.txt`], true),
  "/speech/file/:id": whole("/speech/file/lkv", "/speech/file/lka"), "/speech/file/:id/text.txt": whole("/speech/file/lkv/text.txt"), "/me/glossary": bare,
  "/admin/speech": bare, "/admin/speech/list": plain("", `?q=${q("記號私")}`, `?q=${q("主人範例")}`), "/admin/speech/groups": bare, "/admin/speech/one": [...plain(`?src=${SPEECH}`), ...each((k) => [`?src=${q(`yt:${ytOf(k)}`)}`])],
  "/admin/glossary": bare, "/admin/fixes": plain("", "?state=all"), "/admin/yt-audio": bare,
  "/admin/trims": plain("", "?state=done", "?state=keep"), "/admin/trims/:lesson/lines": each((k) => [`/admin/trims/m-${k}-v/lines?from=0&to=600`], true),
  "/docs/file/:id": whole("/docs/file/lk1", "/docs/file/lk2"), "/docs/file/:id/text.txt": whole("/docs/file/lk1/text.txt", "/docs/file/lk2/text.txt"),
  "/docs/lesson/:id/:file": each((k) => [`/docs/lesson/m-${k}-f/f-m-${k}-f`], true), "/docs/lesson/:id/:file/text.txt": each((k) => [`/docs/lesson/m-${k}-f/f-m-${k}-f/text.txt`], true), "/admin/previews": bare,
  // ── 人物、聊天、通知、LINE ──
  "/faces": plain(`?ids=${HOLDER},partner`), "/people/:id": [...whole("/people/p1", `/people/${HOLDER}`, "/people/partner"), ...mark({ person: true }, each((k) => [`/people/q-${k}`], true))], "/people/:id/photos/:photo/pic": mark({ person: true }, each((k) => [`/people/q-${k}/photos/pf-${k}/pic`], true)), "/people/:id/photos": mark({ person: true }, each((k) => [`/people/q-${k}/photos`], true)), "/admin/speakers": bare,
  "/chat": plain("", "?tab=all", "?tab=center", "?as=sec", "?as=c-u1", `?q=${q("記號")}`), "/chat/live": bare, "/chat/hidden": bare, "/chat/search": plain(`?q=${q("記號私聊")}`, `?q=${q("記號私聊")}&msgs=1`), "/chat/link": [...plain("?u=http://10.0.0.1/x", ...HIS_PATHS.map((x) => `?u=${q(`https://learn.test${x}`)}`)), ...each((_, i) => [`?u=${q(`https://learn.test/903/x${i}`)}`, `?u=${q(`https://learn.test/903/x${i}?1`)}`])], "/chat/line": bare, "/chat/code": bare, "/chat/friends": plain(`?id=${HOLDER}`),
  "/chat/broadcast": plain("", "?sender=hq", "?sender=c-u1"), "/chat/broadcast/access": bare, "/chat/broadcast/options": plain("", "?sender=hq", "?sender=c-u1"), "/chat/broadcast/:id/readers": whole("/chat/broadcast/1/readers"),
  "/chat/:id": whole("/chat/{room}", "/chat/{room}?open"), "/chat/:id/find": whole(`/chat/{room}/find?q=${q("記號私聊")}`), "/chat/:id/date": whole("/chat/{room}/date?from=2026-01-01"), "/admin/chat": bare,
  "/notices": plain("", "?helper=comment", "?helper=task", "?helper=line"), "/notices/pulse": bare, "/notices/settings": bare, "/notices/log": bare, "/notices/homework": bare, "/todos": bare, "/push/key": bare, "/push/devices": bare, "/homework/total": bare,
  "/admin/notices": bare, "/admin/notices/weekly": bare, "/admin/watches": bare, "/admin/schedule-remind": bare, "/line/bind": plain("?c=none"), "/line/mine": bare, "/admin/line": bare, "/admin/line/binds": bare,
  // ── 雲端檔案、檔案下載 ──
  "/locker/me": bare, "/locker/of/:member": whole(`/locker/of/${HOLDER}`, `/locker/of/${HOLDER}?folder=fo-private`), "/locker/files/:id": whole("/locker/files/lk1", "/locker/files/lk2", "/locker/files/lkv"),
  "/locker/files/:id/captions": whole("/locker/files/lkv/captions", "/locker/files/lka/captions"), "/locker/files/:id/facts": whole("/locker/files/lk1/facts"), "/locker/files/:id/grab": whole("/locker/files/lk1/grab"), "/locker/wait/:id": whole("/locker/wait/lk1"),
  "/locker/search": plain(`?q=${q("記號私")}`, `?q=${q("記號私")}&scope=all`, `?q=${q("記號私")}&owner=${HOLDER}`), "/locker/rule": plain("", "?folder=fo-private", "?file=lk2"), "/locker/options": bare, "/locker/people": plain(`?q=${q("範例")}`), "/locker/bin": bare, "/locker/tidy": plain("", `?owner=${HOLDER}`),
  "/channel": bare, "/channel/of/:member": whole(`/channel/of/${HOLDER}`), "/admin/locker": bare, "/admin/locker/stats": bare, "/admin/locker/exceptions": bare, "/admin/channel": bare,
  "/depot": plain("", `?q=${q("記號")}`), "/depot/files": plain("", `?q=${q("記號")}`, `?q=${q("記號內文件")}`), "/depot/files/:id": [...whole("/depot/files/lk1"), ...each((k) => [`/depot/files/f-m-${k}-f`], true)], "/depot/tags": bare, "/admin/depot": bare, "/admin/depot/log": bare, "/admin/depot/tags": bare, "/admin/depot/asks": bare,
  // ── 首頁、我、找課 ──
  "/home": mark({ mine: true, reel: true }, bare), "/me": mark({ mine: true }, bare), "/me/history": mark({ mine: true }, plain("", "?tab=done")), "/me/likes": mark({ mine: true }, bare), "/me/stage": bare,
  "/admin/tasks/options": bare, "/admin/tasks/targets": plain("?kind=course&q=%E8%A8%98%E8%99%9F"),
  "/find": bare, "/find/gift": bare, "/find/in": [...plain("?kind=series&id=s-good", "?kind=series&id=s-night", "?kind=brand&id=b-food", "?kind=center&id=u3", ...["edm", "schedule", "cover", "series", "course", "block", "person"].map((k) => `?kind=album&id=${k}`), ...[1, 2, 3, 4, 5, 6].map((n) => `?kind=tag&id=${n}`)), ...each((k) => [`?kind=course&id=x-${k}`])],
  "/find/picks": bare, "/find/pick": plain(`?kind=cat&value=${q("示範分類")}`, "?kind=topic&value=x", "?kind=series&value=s-good"), "/find/people": bare,
  "/search": plain(...["記號外", "記號外題", "記號內", "2026-12-05", "主人範例"].flatMap((x) => [`?q=${q(x)}`, `?q=${q(x)}&zones=1`]), ...["draft", "gone", "team", "hid", "link"].map((k) => `?q=${q(out("人", k as "draft"))}`)),
  "/search/more": plain(...["lesson", "course", "person", "series", "center", "photo", "file"].map((k) => `?q=${q("記號外")}&kind=${k}`), `?q=${q("示範")}&kind=center`, ...["mine", "courses", "amway", "brands", "albums", "files"].map((k) => `?q=${q("記號外")}&zone=${k}`), `?q=${q("記號外")}&zone=courses&kind=lesson`),
  "/search/deep": plain(`?q=${q("記號外")}`, `?q=${q("記號外")}&all=1`, `?q=${q("記號內字幕")}`, `?q=${q("記號內文件")}`), "/search/photos": plain(`?q=${q("記號外海報")}`),
  "/series/:id": whole("/series/s-good", "/series/s-night"), "/brands/:id": whole("/brands/b-food"), "/admin/cards": bare, "/admin/cards/tiles": plain(`?q=${q("記號")}`), "/admin/search-words": bare, "/admin/search-log": bare,
  "/centers": bare, "/centers/:id": whole("/centers/u3"), "/centers/:id/lessons": whole("/centers/u3/lessons", "/centers/u3/lessons?kind=files"), "/parking-lists": bare, "/admin/centers": bare, "/admin/schedules": bare,
  // ── 報名、清單、相簿、其他 ──
  "/courses/:id/join": each((k) => [`/courses/x-${k}/join`], true), "/orders": bare, "/orders/review": mark({ asked: true }, plain("", "?state=done")), "/orders/review.csv": mark({ asked: true }, bare),
  "/courses/:id/roster": mark({ asked: true }, each((k) => [`/courses/x-${k}/roster`], true)), "/courses/:id/roster.csv": mark({ asked: true }, each((k) => [`/courses/x-${k}/roster.csv`], true)),
  "/helper-invites/:token": [{ url: `/helper-invites/${INVITE}`, all: true, k: "pay" }], "/admin/review-rules/people": plain(`?q=${q("範例")}`), "/admin/review-rules": bare, "/admin/reg-stats": bare,
  "/lists": bare, "/lists/marks": bare, "/lists/:id": whole("/lists/li-partner"), "/lists/:id/stats": whole("/lists/li-partner/stats"), "/list-backdrops": bare,
  "/albums": bare, "/albums/at": plain("?path=course", "?path=series", "?path=block", "?path=person", "?path=series/s-good"), "/albums/search": plain(`?q=${q("記號")}`, `?q=${q("記號外海報字")}`), "/photos/:id": [], "/blocks/:id/photos": each((k) => [`/blocks/k-${k}/photos`], true),
  "/recipes": bare, "/recipes/:id": whole("/recipes/re-on", "/recipes/re-draft"), "/badges": bare, "/rank": bare, "/admin/badges": bare, "/admin/badge-targets": plain(`?q=${q("記號")}`),
  "/admin/words": bare, "/admin/words/lessons": bare, "/admin/words/lessons/:id": each((k) => [`/admin/words/lessons/m-${k}-v`], true),
};
SHOTS["/photos/:id"] = each((k) => [`/photos/ph-${k}`, `/photos/c-x-${k}-edm`], true);
// 中心設了「限會員」的那一張：圖和短片都要先看身分。
SHOTS["/photos/:id/pic"] = whole("/photos/ph-shut/pic");
SHOTS["/photos/:id/clip"] = whole("/photos/ph-shut/clip");

/** 不是「讀」的網址，但會把內容回給他的動作（打開附件、問 AI、貼網址、放進清單…）：一樣要過「誰看得到」。{who}＝他自己的編號；typed＝影片編號是他自己貼的，不算漏。 */
export type Act = { s: Shot; body: Record<string, unknown>; put?: true; typed?: true };
const act = (list: Shot[], body: Record<string, unknown>, put?: true): Act[] => list.map((s) => ({ s, body, ...(put ? { put } : {}) }));
const by = (f: (k: Kind) => [url: string, body: Record<string, unknown>], put?: true): Act[] => KINDS.flatMap((k) => act([{ url: f(k)[0], k }], f(k)[1], put));
const QUESTION = "重點是什麼？";
export const ACTS: Act[] = [
  ...by((k) => [`/materials/f-m-${k}-f/open`, {}]), ...by((k) => [`/materials/f-m-${k}-f/open`, { play: true }]), ...by((k) => [`/depot/files/f-m-${k}-f/open`, {}]), ...act(whole("/depot/files/lk1/open", "/depot/files/f-lk1/open"), {}),
  ...by((k) => [`/ask/lesson/m-${k}-v`, { question: QUESTION }]), ...by((k) => [`/ask/course/x-${k}`, { question: QUESTION }]), ...act(mark({ mix: true, said: true }, whole("/ask/course/x-mix")), { question: QUESTION }),
  ...KINDS.flatMap((k) => act([{ url: `/ask/person/q-${k}`, k, person: true, said: true }], { question: QUESTION })), ...by((k) => [`/cards/m-${k}-v`, {}]),
  ...by((k) => ["/comments", { kind: "play", id: `m-${k}-v`, body: "@記 謝謝" }]), ...by((k) => ["/comments", { kind: "course", id: `x-${k}`, body: "謝謝" }]), ...by((k) => ["/like", { kind: "play", id: `m-${k}-v` }]), ...by((k) => ["/follow", { kind: "course", id: `x-${k}` }]),
  ...by((k) => ["/lists/li-{who}/items", { kind: "course", id: `x-${k}`, put: false }], true), ...by((k) => ["/lists/li-{who}/items", { kind: "course", id: `x-${k}`, put: true }], true), ...act(mark({ mine: true }, whole("/lists/li-partner/copy")), {}), ...act(whole("/members/picks"), { lists: ["li-{who}"], courses: KINDS.map((k) => `x-${k}`) }),
  ...[...by((k) => ["/studio/probe", { url: `https://youtu.be/${ytOf(k)}` }]), ...act(whole("/imports/read"), { url: "https://www.youtube.com/playlist?list=PLdemoDemoDemo01" })].map((x): Act => ({ ...x, typed: true })), ...act(mark({ mix: true }, whole("/imports/read")), { url: "https://files.example.com/", course: "x-mix" }),
  ...by((k) => [`/courses/x-${k}/open`, {}]), ...by((k) => [`/lessons/m-${k}-v/played`, {}]), ...by((k) => ["/orders", { course: `x-${k}` }]),
  ...act(whole("/locker/files/lk1/grab", "/locker/files/lk1/publish", "/speech/file/lkv/start"), {}), ...act(whole("/locker/restore", "/locker/delete"), { ids: ["lk1"] }), ...act(whole("/locker/move"), { ids: ["lk1"], folder: "" }), ...act(whole("/locker/level"), { ids: ["lk1"], level: "public" }),
];

/** 整頁打開（分享出去的預覽卡、伺服器先畫好的第一屏）。 */
export const PAGES: Shot[] = [
  ...plain("/find", "/good", "/903", ...HIS_PATHS), ...mark({ reel: true }, plain("/")), ...mark({ mix: true }, plain("/good/mix")), ...mark({ person: true }, each((_, i) => [`/speaker9${i}`])),
  ...each((_, i) => [`/903/x${i}`, `/903/x${i}?1`, `/903/x${i}?3`, `/course/90${i}`]), ...mark({ reel: true }, each((k, i) => [`/reel/903/x${i}/2`, `/?reel=m-${k}-s`])),
];
/** 檔案的出口（舊網址，手機和分享出去的連結都在用）：鑰匙猜對了也一樣，沒有簽名、沒有一次性的票就拿不到。 */
export const KEYS = [`file/see/${secret("pay")}.pdf`, `audio/see/${secret("pay")}.mp3`, `locker/${HOLDER}/lk1.pdf`, ...Object.values(LOOSE), "yt-audio/see.m4a"];
export const RAW: string[] = [
  ...KEYS.flatMap((x) => ["/media/pub?k=", "/media/album?k=", "/media/file?k=", "/media/audio?e=9999999999&s=bad&k=", "/locker/raw?k=", "/locker/raw?e=9999999999&s=bad&k=", "/media/dl?t=", "/gj/"].map((at) => `/api/v2${at}${q(x)}`)),
  ...KEYS.map((x) => `/api/v3/media/clip?k=${q(x)}`), "/api/v2/media/dl?t=dt-never-ticket",
];
