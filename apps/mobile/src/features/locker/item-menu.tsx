import { router } from "expo-router";
import { useState } from "react";
import { api, isLockerAudio, lockerYoutubeId, type LockerItem, type ShareParts } from "@/api/client";
import { confirmDanger, confirmSheet } from "@/features/confirm";
import { sizeText } from "@/features/format";
import { AddToListSheet } from "@/features/my-lists/add-to-list";
import { shareLink } from "@/lib/share";
import { afterSheetClose } from "@/lib/sheet-back";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { AppText, Button, Icon, type IconName, NoticeBox, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { LEVEL_TITLE, LevelSheet, levelIcon, levelInfo, monthChoices, run } from "./locker-sheets";
import { itemHref, itemShareHref, openItemFile } from "./locker-util";
import { minSecText } from "./media-duration";

/**
 * Line儲存櫃單一檔案的「⋯」選單（杜杜龍 2026-12-16 獨立成模組：「此...選單要做成元件模組化，因為我會持續修改他」）。
 * 全站只有這一份：儲存櫃縮圖格、清單列的「⋯」都開這個面板。要改選單內容，只改下面的 rows 清單。
 */
type MenuRow = { key: string; /** 什麼情況顯示（不寫＝一律顯示）。 */ show?: boolean; icon: IconName; title: string; subtitle?: string; /** 有值＝灰色不能按，並把這句原因顯示在小字。 */ off?: string; danger?: boolean; /** 右邊的箭頭（點了會再開下一層或換頁）。 */ arrow?: boolean; onPress: () => void };

export function ItemMenuSheet({ item, shareParts, canEdit, onClose, onOpen, onChanged, onRename, onMove }: { item: LockerItem; /** 分享文字的名稱段落（誰的儲存櫃、資料夾、檔名）。 */ shareParts?: ShareParts; canEdit: boolean; onClose: () => void; onOpen: () => void; onChanged: () => void; onRename: () => void; onMove: () => void; }) {
  const { c } = useTheme();
  const [addList, setAddList] = useState(false);
  const [pickLevel, setPickLevel] = useState(false);
  // 放到中心 EDM（杜杜龍 2026-12-12）：超級管理員可以選任何中心；中心職員／可編輯他人課程的小編只能放自己的中心；其他人看得到但灰色。
  const { member } = useSession();
  const rights = member?.courseRights;
  const myCenter = rights?.center ?? "";
  const edmOk = !!rights && (rights.all || (!!myCenter && (rights.manageEditors || !!rights.editor?.editOthers)));
  const [pickCenter, setPickCenter] = useState<false | "edm" | "schedule">(false);
  // 上架成中心課表（杜杜龍 2026-12-16：LINE 沒認出來時的備用做法）：選中心（超級管理員）→ 選月份 → 確認。
  const [pickMonth, setPickMonth] = useState<string | null>(null);
  const centers = useApi<string[]>(pickCenter ? "/centers" : null);
  const toSchedule = async (center: string, ym: string) => {
    onClose();
    await new Promise<void>((r) => afterSheetClose(r));
    const label = `${Number(ym.slice(0, 4))} 年 ${Number(ym.slice(5, 7))} 月`;
    if (!(await confirmSheet({ title: `上架成「${center}」${label}課表？`, message: `會把「${item.name}」放到 ${center} ${label}的課表；這個月原本有課表的話會換掉。儲存櫃裡的原檔不會動。`, confirmLabel: "上架成課表" }))) return;
    await run(() => api("POST", `/locker/items/${item.id}/to-schedule`, { center, ym }), () => undefined, `已上架成 ${center} ${label}課表`);
  };
  const toEdm = async (center: string) => {
    onClose();
    await new Promise<void>((r) => afterSheetClose(r));
    if (!(await confirmSheet({ title: `放到「${center}」的 EDM？`, message: `會把「${item.name}」複製一份到 ${center} 的 EDM${item.eventDate ? `（活動日期 ${item.eventDate}）` : ""}；儲存櫃裡的原檔不會動。`, confirmLabel: "放到中心 EDM" }))) return;
    await run(() => api("POST", `/locker/items/${item.id}/to-edm`, { center }), () => undefined, `已放到 ${center} 的 EDM`);
  };
  const lead = (n: IconName, danger = false) => <Icon name={n} size={22} color={danger ? c.danger : c.accent} />;
  if (pickLevel) return <LevelSheet name={item.name} level={item.level} onClose={onClose} onPick={(l) => void run(() => api("PUT", `/locker/items/${item.id}`, { level: l }), onChanged, `已改成「${LEVEL_TITLE(l)}」`)} />;
  if (addList) return <AddToListSheet target={{ kind: "locker", ref: item.id }} title={item.name} onClose={onClose} />;
  const del = async () => {
    onClose();
    await new Promise<void>((r) => afterSheetClose(r)); // 等選單面板的瀏覽紀錄退掉再開確認面板，否則會多退一頁（杜杜龍 2026-12-12 回報按壓縮影片跳回上一頁）
    if (!(await confirmDanger("刪除這個檔案？", `「${item.name}」會從儲存櫃永久刪除，分享出去的連結也會失效，無法復原。`, "刪除"))) return;
    await run(() => api("DELETE", `/locker/items/${item.id}`), onChanged, "已刪除");
  };
  if (pickMonth !== null)
    return (
      <BottomSheet onClose={onClose}>
        <AppText variant="headline">上架成「{pickMonth}」哪個月的課表？</AppText>
        <SheetScroll>
          {monthChoices(item.eventDate).map((m) => (
            <SheetRow key={m.ym} leading={lead("calendar-outline")} title={m.label} subtitle={m.note} chevron={false} onPress={() => void toSchedule(pickMonth, m.ym)} />
          ))}
        </SheetScroll>
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </BottomSheet>
    );
  if (pickCenter)
    return (
      <BottomSheet onClose={onClose}>
        <AppText variant="headline">{pickCenter === "edm" ? "放到哪個中心的 EDM？" : "上架到哪個中心的課表？"}</AppText>
        <SheetScroll>
          {(centers.data ?? []).map((x) => (
            <SheetRow key={x} leading={lead("business-outline")} title={x} subtitle={x === myCenter ? "我的中心" : undefined} chevron={false} onPress={() => (pickCenter === "edm" ? void toEdm(x) : (setPickCenter(false), setPickMonth(x)))} />
          ))}
          {!centers.data ? <AppText tone="muted">{centers.error ?? "讀取中心清單…"}</AppText> : null}
        </SheetScroll>
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </BottomSheet>
    );
  const yt = lockerYoutubeId(item);
  const audio = isLockerAudio(item);
  const media = item.kind === "video" || audio;
  const shut = (then: () => void) => (onClose(), afterSheetClose(then));
  /**
   * 選單的每一列（杜杜龍 2026-12-16「此...選單要做成元件模組化，因為我會持續修改他」）：
   * **要加、要拿掉、要換順序、要改文字，只改這個清單**（由上到下就是畫面上的順序）。
   * show＝什麼情況顯示（不寫＝一律顯示）；off＝灰色不能按時要顯示的原因（寫在 subtitle 的位置）；danger＝紅色；arrow＝右邊有沒有箭頭（點了會再開下一層的才有）。
   */
  const rows: MenuRow[] = [
    { key: "open", icon: yt || audio ? "play-outline" : item.kind === "link" ? "open-outline" : item.kind === "file" ? "download-outline" : item.kind === "video" ? "play-outline" : "eye-outline", title: yt || item.kind === "video" ? "播放影片" : item.kind === "link" ? "開啟連結" : audio ? "播放音檔" : item.kind === "file" ? "下載檔案" : "看大圖", onPress: () => (onClose(), onOpen()) },
    // 檔案頁＝這個檔案對外分享時看到的獨立頁面（分享者名片、詳細資訊、留言板、逐字稿）；每一種檔案都有（杜杜龍 2026-12-16）。
    { key: "page", icon: "reader-outline", title: "開啟檔案頁", subtitle: "對外分享時看到的頁面：詳細資訊、留言板", arrow: true, onPress: () => (onClose(), router.push(itemHref(item.id) as never)) },
    { key: "transcript", show: media, icon: "document-text-outline", title: "AI 逐字稿", subtitle: "把聲音轉成文字：啟用、閱讀、下載都在檔案頁", arrow: true, onPress: () => (onClose(), router.push(itemHref(item.id) as never)) },
    { key: "share", icon: "share-outline", title: "分享這個檔案的連結", subtitle: "連結永久有效，搬資料夾、改名都不會變", onPress: () => void shareLink(item.name, itemShareHref(item), shareParts).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined) },
    { key: "list", icon: "list-outline", title: "加入我的最愛", arrow: true, onPress: () => setAddList(true) },
    { key: "download", show: item.kind === "image" || media, icon: "download-outline", title: "下載", onPress: () => (onClose(), openItemFile(item)) },
    { key: "edm", show: item.kind === "image", icon: "megaphone-outline", title: "放到中心 EDM", subtitle: rights?.all ? "複製一份到指定中心的 EDM" : `複製一份到 ${myCenter} 的 EDM`, off: edmOk ? undefined : "中心管理者才能使用", arrow: true, onPress: () => (rights?.all ? setPickCenter("edm") : void toEdm(myCenter)) },
    { key: "schedule", show: item.kind === "image", icon: "calendar-outline", title: "上架成中心課表", subtitle: rights?.all ? "選中心和月份，放到中心頁的課表" : `選月份，放到 ${myCenter} 的課表`, off: edmOk ? undefined : "中心管理者才能使用", arrow: true, onPress: () => (rights?.all ? setPickCenter("schedule") : setPickMonth(myCenter)) },
    // 誰看得到（五種權限）：不能改的人看得到這一列、灰色。
    { key: "level", icon: levelIcon(item.level), title: `誰看得到：${LEVEL_TITLE(item.level)}`, subtitle: levelInfo(item.level).sub, off: canEdit ? undefined : "只有儲存櫃的主人可以設定", arrow: true, onPress: () => setPickLevel(true) },
    { key: "rename", show: canEdit, icon: "create-outline", title: "重新命名", arrow: true, onPress: () => shut(onRename) },
    { key: "move", show: canEdit, icon: "folder-open-outline", title: "搬到資料夾", arrow: true, onPress: () => shut(onMove) },
    { key: "delete", show: canEdit, icon: "trash-outline", title: "刪除", danger: true, onPress: () => void del() },
  ];
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        {item.name}
      </AppText>
      <AppText variant="caption" tone="muted">
        {[yt ? "YouTube 影片" : item.kind === "link" ? "連結" : sizeText(item.bytes), media || yt ? minSecText(item.durationSec) : "", item.by ? `${item.by} 上傳` : "", item.source === "line" ? "從 LINE 傳入" : ""].filter(Boolean).join("・")}
      </AppText>
      {item.eventDate ? <NoticeBox text={`AI 辨識：活動海報，活動日期 ${item.eventDate}`} /> : null}
      <SheetScroll>
        {rows.filter((r) => r.show !== false).map((r) => (
          <SheetRow key={r.key} leading={lead(r.icon, r.danger)} title={r.title} subtitle={r.off ?? r.subtitle} disabled={!!r.off} chevron={!!r.arrow} onPress={r.onPress} />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
