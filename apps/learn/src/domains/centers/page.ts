/** 中心頁、中心清單、中心主辦的教材（重播和附件）。 */
import { type CenterCard, type CenterFacts, type CenterLessons, type CenterPage, type CenterTabKey, type ReelShow, type Unit, dayText, norm, twDay, wordsOf } from "../../shared.ts";
import type { CardPage, PageCard } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { notFound } from "../../kernel/http.ts";
import { unitById } from "../../kernel/org.ts";
import { fullName } from "../../kernel/unit-names.ts";
import { centerReel, shotsFor } from "../albums/book.ts";
import { photoOf } from "../albums/photos.ts";
import { centerPath, lessonRow } from "../catalog/index.ts";
import type { Lesson } from "../catalog/types.ts";
import { ogImage } from "../share/index.ts";
import { followOf } from "../social/follow.ts";
import { bookOf, centerCard, centersList, coursesOf, coverPics, dayOf, infoOf, isReplay, monthPic, nameOf, postersOf } from "./data.ts";
import { centerFiles } from "./files.ts";
import { canAddPhoto, canEditCenter } from "./may.ts";

export async function centerUnit(c: Ctx): Promise<Unit> {
  const u = await unitById(c, c.params.id);
  return u?.active && (u.kind === "center" || u.kind === "hq" || u.kind === "branch") ? u : notFound("這個中心");
}

export async function centerPage(c: Ctx): Promise<CenterPage> {
  const u = await centerUnit(c);
  const [book, cat, g, tabs, album, state, reach] = await Promise.all([bookOf(c), c.catalog(), c.gate(), c.settings("center_tabs"), c.settings("album"), followOf(c, c.viewer?.id ?? null, "center", u.id), c.reach()]);
  const every: ReelShow = { sec: album.photoSec, ...album.reel };
  const ownReel = book.reels[u.id] ?? {};
  const show: ReelShow = { ...every, ...ownReel };
  const reel = await centerReel(c, u, show);
  const card = centerCard(book, cat, g, u);
  const edit = canEditCenter(reach, u.id);
  const add = canAddPhoto(reach, u.id);
  const info = infoOf(book, u.id);
  const today = twDay(c.ms);
  const own = u.kind === "hq" ? [] : await centerFiles(c, u.id);
  // 附件那一頁：有東西才出現；可以放的人一直看得到（不然沒有地方按＋）。
  const files = add || own.length > 0 || g.visible(coursesOf(cat, u)).some((x) => x.lessons.some((l) => l.files.length || l.asFile));
  const shown = (k: CenterTabKey) => (u.kind === "hq" ? k === "edm" || k === "album" : k !== "files" || files);
  // 放重播＝放教材進這個中心的課：總部、會長、主編、音控、小編。
  const makes = reach.all || reach.unit === u.id || reach.editor?.unit === u.id;
  const photos = shotsFor(book.shots[u.id], c.viewer, add).map(photoOf);
  // 空的、裡面都不給他看的相簿，只有管的人看得到。
  const posters = postersOf(book, cat, g, u, today, shotsFor(book.posters[u.id], c.viewer, add));
  const albums = (book.albums[u.id] ?? []).filter((a) => edit || [...photos, ...posters].some((p) => p.album === a.id));
  return {
    ...card, unitName: fullName(u),
    tabs: [...(u.kind === "hq" ? [{ key: "way" as const, label: "交通方式" }] : []), ...tabs.list.filter((t) => !t.hidden && shown(t.key)).map((t) => ({ key: t.key, label: t.label }))],
    reel,
    show,
    ...(edit ? { reelSet: { all: every, own: ownReel, most: album.mustMax } } : {}),
    photos,
    ...(albums.length ? { albums } : {}),
    schedules: (book.months[u.id] ?? []).map(monthPic),
    posters,
    files: own,
    ...(makes && u.kind !== "hq" ? { replay: { create: reach.create } } : {}),
    // 換版的那一刻還開著舊畫面的手機要有這一格，不然會壞掉；新的畫面沒有「快要開始的活動」了（X-039）。
    ...{ soon: [], photoSec: show.sec },
    place: c.viewer ? { address: info.address, mapUrl: info.mapUrl, parking: info.parking, listId: info.listId } : null,
    ...state,
    edit,
    add,
    // 只能傳的人（小編沒勾「改別人的」）：自己傳的那幾張他可以刪
    ...(add && !edit ? { mine: [...(book.shots[u.id] ?? []), ...(book.posters[u.id] ?? [])].filter((p) => p.by_id === c.viewer!.id).map((p) => p.id) } : {}),
    ...(add ? { clip: { sec: album.videoSec, mb: album.videoMb } } : {}),
  };
}

export async function centersPage(c: Ctx): Promise<{ centers: CenterCard[] }> {
  const [book, cat, g, list] = await Promise.all([bookOf(c), c.catalog(), c.gate(), centersList(c)]);
  return { centers: list.map((u) => centerCard(book, cat, g, u)) };
}

/** 後台「中心資料」：每個中心顯示的名字、地址、停車、照片、短網址，一眼看出還缺什麼。 */
export async function centerFacts(c: Ctx): Promise<{ items: CenterFacts[] }> {
  const [book, cat, list] = await Promise.all([bookOf(c), c.catalog(), centersList(c)]);
  return {
    items: list.map((u) => {
      const info = infoOf(book, u.id);
      const pics = coverPics(book, u.id);
      const path = centerPath(cat, u.id);
      return { id: u.id, path, name: nameOf(book, u), unitName: fullName(u), address: info.address, parking: info.parking.length, photos: pics.length, pic: pics[0] ?? null, slug: path.startsWith("/center/") ? "" : path.slice(1) };
    }),
  };
}

const PAGE = 40;
/** 這個中心主辦的教材：kind=files 只列有附件的，不寫＝有影片聲音的（重播）；q=找課名、區塊、教材、分享者、日期、檔名。日期新的在前；同一天的照課程裡的順序。 */
export async function centerLessons(c: Ctx): Promise<CenterLessons> {
  const u = await centerUnit(c);
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const files = c.q("kind") === "files";
  const ask = wordsOf((c.q("q") ?? "").slice(0, 60)).map(norm);
  const hit = (l: Lesson): boolean => {
    if (!ask.length) return true;
    const on = dayOf(l);
    const text = norm([l.title, l.course.title, l.block?.title, ...l.people.map((s) => s.person.name), ...(files ? l.files.map((f) => f.name) : []), on, on.replaceAll("-", "/"), dayText(on)].join("\n"));
    return ask.every((w) => text.includes(w));
  };
  const list = g
    .visible(coursesOf(cat, u))
    .flatMap((x) => x.lessons)
    .filter((l) => (files ? l.files.length > 0 || l.asFile : isReplay(l)) && g.lesson(l).see && hit(l))
    .sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || b.course.no - a.course.no || (a.block?.pos ?? -1) - (b.block?.pos ?? -1) || a.pos - b.pos);
  const from = c.qn("after", 0, 0, 100_000);
  return { items: list.slice(from, from + PAGE).map((l) => lessonRow(g, l)), next: from + PAGE < list.length ? String(from + PAGE) : null };
}

/** 分享出去的預覽卡：中心顯示的名字、地址、第一張封面照片。 */
export async function cardOfCenter(c: Ctx, { at }: CardPage): Promise<PageCard | null> {
  if (at?.kind !== "center") return null;
  const [book, u, share] = await Promise.all([bookOf(c), unitById(c, at.id), c.settings("share")]);
  if (!u) return null;
  const cover = book.covers[u.id]?.[0];
  const address = share.showAddress ? infoOf(book, u.id).address : "";
  return { name: nameOf(book, u), description: address && [share.addressIcon, address].filter(Boolean).join(" "), image: cover ? ogImage(cover.file_key, 0) : null };
}
