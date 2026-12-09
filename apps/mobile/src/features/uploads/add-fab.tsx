import { useState } from "react";
import type { CoverMediaKind, CoverScope } from "@/api/client";
import { AddMaterialFab, type AddKind } from "@/features/course-edit/add-material-fab";
import { CenterScheduleSheet, NewCourseSheet } from "@/features/admin-parts";
import { BroadcastComposer } from "@/features/broadcast/broadcast-composer";
import { canEditCenterArt } from "@/features/courses/center-rights";
import { useCoverMedia } from "@/features/courses/cover-media";
import { centerTitle } from "@/features/format";
import { isHqCenter } from "@/features/courses/center-list-ids";
import { AlbumUploadButton } from "@/features/uploads/album-upload";
import { canCreateCourse } from "@/lib/roles";
import { useSession } from "@/state/session";
import { AppText, Button } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { albumCurrent, bumpAlbum, requestNewAlbum, requestNewRecipe, subscribeAlbumCurrent } from "@/lib/album-memory";
import { useSyncExternalStore } from "react";

/**
 * 右下角綠色「＋」上傳／新增的共用模組（杜杜龍 2026-12-09 永久：全站上傳一律走右下角＋，不再放長條上傳按鈕）。
 * 同一個對象（中心、系列、課程、區塊相簿）不論在哪一頁打開，＋裡面的選項都一樣、都只看使用者的權限：
 * - 中心：`CenterAddFab`（中心頁與相簿頁的中心 EDM／活動相片／課表資料夾共用）＝新增教材卡、上傳EDM、活動相片、上傳課表、新增公告。
 * - 相簿頁：`AlbumAddFab` 依目前開著的資料夾決定（中心→CenterAddFab；系列／課程／區塊→新增教材卡＋上傳照片或影片；自建相簿→上傳照片或影片）；
 *   可以新增相簿的畫面（超級管理員；中心底下＝該中心能管相片的人）一律多一個「新增相簿」（杜杜龍 2026-12-09）。
 * - 上傳面板：`UploadSheet`（標題＋說明＋上傳鈕＋關閉），所有「上傳照片」選項共用。
 */

/** 上傳面板：所有＋選單的「上傳…」選項共用（張數上限用目前這個儲存區的張數算）。 */
export function UploadSheet({ title, hint, kind, ownerKey, scope, folder, photosOnly, label, onClose, onDone }: { title: string; hint?: string; kind: CoverMediaKind; ownerKey: string; scope?: CoverScope; folder?: string; photosOnly?: boolean; label?: string; onClose: () => void; onDone: () => void }) {
  const cm = useCoverMedia(kind, ownerKey);
  const count = kind === "center" ? (scope === "edm" ? cm.edm.filter((x) => !x.courseId).length : cm.cover.length) : cm.items.length;
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{title}</AppText>
      {hint ? <AppText variant="caption" tone="muted">{hint}</AppText> : null}
      <AlbumUploadButton kind={kind} scope={scope} label={label} photosOnly={photosOnly} folder={folder} ownerKey={ownerKey} count={count} onDone={() => (bumpAlbum(), onDone())} />
      {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

export type CenterChange = "course" | "edm" | "activity" | "schedule" | "announce";
/** 這個人在這個中心的＋能看到哪些選項（中心頁、相簿頁共用同一個判斷）。 */
export function useCenterAddKinds(center: string): AddKind[] {
  const { member } = useSession();
  const canArt = canEditCenterArt(member, center);
  // 寰宇總部沒有「課表」分頁（杜杜龍 2026-12-09），＋也不列「上傳課表」。
  const art: AddKind[] = isHqCenter(center) ? ["photos", "activity", "announce"] : ["photos", "activity", "schedule", "announce"];
  return [...(canCreateCourse(member) ? (["course"] as const) : []), ...(canArt ? art : [])];
}

/** 中心的右下角＋（中心頁、相簿頁的中心資料夾共用）。onChanged：上傳／新增完通知頁面重新讀取；addAlbum：相簿頁的中心資料夾多一個「新增相簿」。 */
export function CenterAddFab({ center, onChanged, addAlbum }: { center: string; onChanged?: (what: CenterChange) => void; addAlbum?: () => void }) {
  const kinds = [...useCenterAddKinds(center), ...(addAlbum ? (["album"] as const) : [])];
  const [open, setOpen] = useState<AddKind | null>(null);
  if (!kinds.length) return null;
  return (
    <>
      <AddMaterialFab kinds={kinds} onPick={(k) => (k === "album" ? addAlbum?.() : setOpen(k))} />
      <CenterAddSheets center={center} open={open} onClose={() => setOpen(null)} onChanged={onChanged} />
    </>
  );
}

/** 中心＋各選項打開的面板（中心頁、相簿頁、相簿首頁共用）。 */
function CenterAddSheets({ center, open, onClose, onChanged }: { center: string; open: AddKind | null; onClose: () => void; onChanged?: (what: CenterChange) => void }) {
  const setOpen = (_: null) => onClose();
  const done = (w: CenterChange) => onChanged?.(w);
  const name = centerTitle(center);
  return (
    <>
      {open === "course" ? <NewCourseSheet onClose={() => setOpen(null)} defaultCenter={center} /> : null}
      {open === "announce" ? <BroadcastComposer targets={[{ scope: "center", name: center, label: `${name}公告` }]} onClose={() => setOpen(null)} onDone={() => done("announce")} /> : null}
      {open === "schedule" ? <CenterScheduleSheet center={center} onClose={() => setOpen(null)} onChanged={() => done("schedule")} /> : null}
      {open === "photos" ? (
        <UploadSheet title={`上傳${name}EDM`} hint="上傳的照片與短片會放進「EDM」分頁（和封面輪播照片分開存放；本中心各課程的 EDM 也會自動集中在這裡）；封面是否一起輪播 EDM，到右上角「編輯」的「封面輪播照片」設定（預設會）。" kind="center" scope="edm" label="上傳EDM" ownerKey={center} onClose={() => setOpen(null)} onDone={() => done("edm")} />
      ) : null}
      {open === "activity" ? (
        <UploadSheet title={`上傳${name}活動相片`} hint="放進「相簿」分頁（＝中心封面照片，也會出現在封面輪播與相簿頁「中心封面照片」）。只支援照片，不支援影片。" kind="center" scope="cover" label="上傳活動相片" photosOnly ownerKey={center} onClose={() => setOpen(null)} onDone={() => done("activity")} />
      ) : null}
    </>
  );
}

const useAlbumCurrent = () => useSyncExternalStore(subscribeAlbumCurrent, albumCurrent, albumCurrent);

/** 相簿頁右下角＋：依目前開著的資料夾顯示和那個對象原本頁面一樣的選項（只在資料夾縮圖檢視時出現）。 */
export function AlbumAddFab() {
  const cur = useAlbumCurrent();
  const { member } = useSession();
  const [open, setOpen] = useState<AddKind | null>(null);
  if (!cur) return null;
  // 新增相簿（杜杜龍 2026-12-09）：這個畫面可以新增時才有；按了由相簿在目前畫面打開新增面板。
  const albumKind: AddKind[] = cur.addAlbum ? ["album"] : [];
  if (cur.kind === "center" || cur.kind === "schedule") return <CenterAddFab center={cur.kind === "schedule" ? cur.title : cur.key} onChanged={(w) => (w === "schedule" ? bumpAlbum() : undefined)} addAlbum={cur.addAlbum ? requestNewAlbum : undefined} />;
  // 相簿首頁／類別（杜杜龍 2026-12-09「這裡也要有＋」）：新增教材卡、新增相簿、新增食譜（會員）、自己中心的上傳EDM／活動相片／課表；食譜類別＝只有新增食譜。
  if (cur.kind === "home" || cur.kind === "recipe") {
    const own = member?.courseRights?.center ?? "";
    const centerKinds: AddKind[] = cur.kind === "home" && own && canEditCenterArt(member, own) ? ["photos", "activity", "schedule"] : [];
    const homeKinds: AddKind[] = [...(cur.kind === "home" && canCreateCourse(member) ? (["course"] as const) : []), ...albumKind, ...(member ? (["recipe"] as const) : []), ...centerKinds];
    if (!homeKinds.length) return null;
    return (
      <>
        <AddMaterialFab kinds={homeKinds} onPick={(k) => (k === "recipe" ? requestNewRecipe() : k === "album" ? requestNewAlbum() : setOpen(k))} />
        {open === "course" ? <NewCourseSheet onClose={() => setOpen(null)} /> : null}
        {own && open && open !== "course" ? <CenterAddSheets center={own} open={open} onClose={() => setOpen(null)} onChanged={() => bumpAlbum()} /> : null}
      </>
    );
  }
  // 自建相簿（杜杜龍 2026-12-09）：上傳照片或影片（照片存在 course 類、owner_key＝alb:編號）＋再往下一層新增相簿。
  if (cur.kind === "album") {
    const kinds: AddKind[] = [...(cur.canEdit ? (["upload"] as const) : []), ...albumKind];
    if (!kinds.length) return null;
    return (
      <>
        <AddMaterialFab kinds={kinds} onPick={(k) => (k === "album" ? requestNewAlbum() : setOpen(k))} />
        {open === "upload" ? <UploadSheet title={`上傳到「${cur.title}」`} kind="course" ownerKey={cur.key} label="上傳照片或影片" onClose={() => setOpen(null)} onDone={() => undefined} /> : null}
      </>
    );
  }
  if (cur.kind !== "series" && cur.kind !== "course" && cur.kind !== "block") return albumKind.length ? <AddMaterialFab kinds={albumKind} onPick={() => requestNewAlbum()} /> : null; // 人物封面照：只有新增相簿
  const kinds: AddKind[] = [...(canCreateCourse(member) ? (["course"] as const) : []), ...albumKind, ...(cur.canEdit ? (["upload"] as const) : [])];
  if (!kinds.length) return null;
  const kind: CoverMediaKind = cur.kind === "series" ? "series" : "course";
  return (
    <>
      <AddMaterialFab kinds={kinds} onPick={(k) => (k === "album" ? requestNewAlbum() : setOpen(k))} />
      {open === "course" ? <NewCourseSheet onClose={() => setOpen(null)} defaultSeries={cur.kind === "series" ? cur.key : undefined} /> : null}
      {open === "upload" ? <UploadSheet title={`上傳到「${cur.title}」`} kind={kind} ownerKey={cur.key} folder={cur.sub || undefined} label="上傳照片或影片" onClose={() => setOpen(null)} onDone={() => undefined} /> : null}
    </>
  );
}


