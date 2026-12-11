import { AddMaterialFab, type AddKind } from "@/features/course-edit/add-material-fab";
import { emitLockerAction, useLockerCurrent } from "./locker-current";
import { lockerUploadSupported } from "./locker-upload";

/**
 * Line儲存櫃的右下角綠色＋（杜杜龍 2026-12-11；全站上傳一律走右下角＋）：畫面上有打開儲存櫃、而且這個人可以編輯時才出現。
 * 放在頁面最外層（「我」頁、檔案與相簿頁、儲存櫃頁）；選項＝上傳照片影片檔案、新增連結、新增資料夾，都作用在目前打開的資料夾。
 */
export function LockerAddFab() {
  const cur = useLockerCurrent();
  if (!cur?.canEdit) return null;
  const kinds: AddKind[] = [...(lockerUploadSupported ? (["lockerUpload"] as const) : []), "lockerLink", "lockerFolder"];
  return <AddMaterialFab kinds={kinds} onPick={(k) => emitLockerAction(k === "lockerUpload" ? "upload" : k === "lockerLink" ? "link" : "folder")} />;
}
