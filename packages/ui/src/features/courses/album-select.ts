/**
 * 相簿／中心 EDM「長按多選」的純規則（杜杜龍 2026-12-20；畫面在 `album.tsx`，工具列＝全站共用的 `SelectToolbar`）。
 * 這個檔案不引用任何畫面套件，才能直接用 node 跑測試（`apps/homework-app/tests/select-toolbar.test.ts`）。
 */

/** 一次最多分享／下載幾張（太多手機的分享選單會失敗）。 */
export const ALBUM_SHARE_MAX = 20;
/** 綁定課程的 EDM 為什麼不能刪（和後端 `DELETE /admin/cover-media/:id` 回的 409 同一句）。 */
export const EDM_BOUND_TEXT = "這張 EDM 已經綁定課程，無法刪除，只能更換照片";

type Picked = { kind: "image" | "video"; courseId?: string | null };

/**
 * 刪除鈕為什麼不能按：選到的裡面只要有一張綁定課程的 EDM，就不能刪（按鈕保持顯示、灰色，原因用小字寫在工具列下方）。
 * 可以刪＝回 undefined。
 */
export function albumDeleteOff(picked: readonly Picked[]): string | undefined {
  const bound = picked.filter((x) => !!x.courseId).length;
  if (!bound) return undefined;
  if (picked.length === 1) return EDM_BOUND_TEXT;
  return `選到的有 ${bound} 張 EDM 已經綁定課程，無法刪除，只能更換照片；請先取消勾選${bound === picked.length ? "" : "那幾張"}`;
}

/** 分享、下載為什麼不能按（只有照片可以；一次最多 20 張）。 */
export function albumShareOff(picked: readonly Picked[], verb: "分享" | "下載"): string | undefined {
  if (picked.some((x) => x.kind === "video")) return `影片不能從這裡${verb}，請先取消勾選影片`;
  if (picked.length > ALBUM_SHARE_MAX) return `一次最多${verb} ${ALBUM_SHARE_MAX} 張`;
  return undefined;
}

/** 更換照片為什麼不能按（一次一張、只有照片）。 */
export function albumReplaceOff(picked: readonly Picked[]): string | undefined {
  if (picked.length > 1) return "一次只能更換一張照片";
  if (picked.some((x) => x.kind === "video")) return "影片不能更換，請刪除後重新上傳";
  return undefined;
}
