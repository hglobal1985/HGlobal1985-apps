import { useState } from "react";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { albumUrl } from "@/lib/album-open";
import { AppText, Field, NoticeBox } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 自訂「這一層」的網址名稱（杜杜龍 2026-12-11；檔案與相簿的類別、資料夾、自建相簿，以及 Line儲存櫃的會員資料夾與裡面的資料夾共用）：
 * 網址＝/album/上一層…/這一層，只改最後這一段，上一層照舊（底下各層會自動跟著新網址）。清空＝改回預設名稱。
 */
export function UrlNameSheet({ byCode, title, parentPath, current, fallback, onClose, onSave }: { /** true＝上一層是會員編號網址（不加 /finder）。 */ byCode?: boolean; title: string; /** 上一層的路徑（首頁底下＝空字串）。 */ parentPath: string; /** 目前這一層的網址名稱。 */ current: string; /** 預設名稱（清空時會用它）。 */ fallback: string; onClose: () => void; onSave: (slug: string) => Promise<unknown> }) {
  const [v, setV] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = v.trim() || fallback;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(v.trim());
      flashText("已更新網址");
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => void save()} dirty={v.trim() !== current.trim()} busy={busy} error={error}>
      <Field label="這一層的網址名稱" value={v} onChange={(x) => setV(x.slice(0, 40))} placeholder={fallback} hint="可以用中文、英文、數字與連字號（-）；清空＝改回預設名稱" />
      <AppText variant="caption" tone="muted">
        改完後這一層的網址：
      </AppText>
      <AppText variant="callout" selectable style={{ fontWeight: "700" }}>
        learn.hglobal1985.com{decodeURI(byCode ? `/${parentPath}/${shown}` : albumUrl(parentPath ? `${parentPath}/${shown}` : shown))}
      </AppText>
      <NoticeBox text="只會改這一層；上一層的網址不變，底下各層會自動跟著新的網址。改了之後，之前分享出去的舊網址會打不開（單一檔案的分享連結不受影響）。" />
    </EditSheet>
  );
}
