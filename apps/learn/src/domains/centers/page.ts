/** 中心頁、中心清單、中心主辦的教材（重播和附件）。 */
import { type CenterCard, type CenterFacts, type CenterLessons, type CenterPage, type CenterTabKey, type Unit, isListed, twDay } from "../../shared.ts";
import type { CardPage, PageCard } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { notFound } from "../../kernel/http.ts";
import { unitById } from "../../kernel/org.ts";
import { fullName } from "../../kernel/unit-names.ts";
import { photoOf } from "../albums/photos.ts";
import type { Reach } from "../catalog/access.ts";
import { centerPath, courseCard, lessonRow } from "../catalog/index.ts";
import { ogImage } from "../share/index.ts";
import { followOf } from "../social/follow.ts";
import { bookOf, centerCard, centersList, coursesOf, coverPics, dayOf, infoOf, isReplay, monthPic, nameOf, postersOf } from "./data.ts";
import { centerFiles } from "./files.ts";

/** 傳照片、上架活動海報：能改中心頁的人，加上這個中心的每一位小編（杜杜龍 2026-12-28：小編預設就能傳）。 */
export const canAddPhoto = (r: Reach, unit: string): boolean => canEditCenter(r, unit) || r.editor?.unit === unit;
/** 可以換課表、海報、封面、地址、刪照片：總部全部；會長、主編、音控管自己中心；小編要有「改別人的」。 */
export const canEditCenter = (r: Reach, unit: string): boolean => r.all || r.unit === unit || (r.editor?.unit === unit && r.editor.editOthers);
export async function centerUnit(c: Ctx): Promise<Unit> {
  const u = await unitById(c, c.params.id);
  return u?.active && (u.kind === "center" || u.kind === "hq") ? u : notFound("這個中心");
}

export async function centerPage(c: Ctx): Promise<CenterPage> {
  const u = await centerUnit(c);
  const [book, cat, g, tabs, album, state, reach] = await Promise.all([bookOf(c), c.catalog(), c.gate(), c.settings("center_tabs"), c.settings("album"), followOf(c, c.viewer?.id ?? null, "center", u.id), c.reach()]);
  const card = centerCard(book, cat, g, u);
  const edit = canEditCenter(reach, u.id);
  const add = canAddPhoto(reach, u.id);
  const info = infoOf(book, u.id);
  const today = twDay(c.ms);
  const own = u.kind === "hq" ? [] : await centerFiles(c, u.id);
  // 附件那一頁：有東西才出現；可以放的人一直看得到（不然沒有地方按＋）。
  const files = add || own.length > 0 || g.visible(coursesOf(cat, u)).some((x) => x.lessons.some((l) => l.files.length));
  const show = (k: CenterTabKey) => (u.kind === "hq" ? k === "edm" || k === "album" : k !== "files" || files);
  // 放重播＝放教材進這個中心的課：總部、會長、主編、音控、小編。
  const makes = reach.all || reach.unit === u.id || reach.editor?.unit === u.id;
  return {
    ...card, unitName: fullName(u),
    tabs: [...(u.kind === "hq" ? [{ key: "way" as const, label: "交通方式" }] : []), ...tabs.list.filter((t) => !t.hidden && show(t.key)).map((t) => ({ key: t.key, label: t.label }))],
    photoSec: album.photoSec,
    photos: (book.covers[u.id] ?? []).map(photoOf),
    schedules: (book.months[u.id] ?? []).map(monthPic),
    posters: postersOf(book, cat, g, u, today),
    files: own,
    ...(makes && u.kind !== "hq" ? { replay: { create: reach.create } } : {}),
    soon: g
      .visible(coursesOf(cat, u).filter((x) => x.kind === "course" && isListed(x) && (x.ends ?? x.starts ?? "9") >= today))
      .sort((a, b) => (a.starts ?? "9").localeCompare(b.starts ?? "9") || a.no - b.no)
      .slice(0, 20)
      .map((x) => courseCard(c, g, x)),
    place: c.viewer ? { address: info.address, mapUrl: info.mapUrl, parking: info.parking, listId: info.listId } : null,
    ...state,
    edit,
    add,
    // 只能傳的人（小編沒勾「改別人的」）：自己傳的那幾張他可以刪
    ...(add && !edit ? { mine: [...(book.covers[u.id] ?? []), ...(book.posters[u.id] ?? [])].filter((p) => p.by_id === c.viewer!.id).map((p) => p.id) } : {}),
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
/** 這個中心主辦的教材：kind=files 只列有附件的，不寫＝有影片聲音的（重播）。日期新的在前；同一天的照課程裡的順序。 */
export async function centerLessons(c: Ctx): Promise<CenterLessons> {
  const u = await centerUnit(c);
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const files = c.q("kind") === "files";
  const list = g
    .visible(coursesOf(cat, u))
    .flatMap((x) => x.lessons)
    .filter((l) => (files ? l.files.length > 0 : isReplay(l)) && g.lesson(l).see)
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
