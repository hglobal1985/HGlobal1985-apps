import { router } from "expo-router";
import { sizeText } from "@/features/format";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { api, isLockerAudio, lockerYoutubeId, LOCKER_FOLDER_NAME_MAX, LOCKER_ITEM_NAME_MAX, LOCKER_LEVEL_DEFAULT, LOCKER_LEVEL_LABEL, LOCKER_LEVELS, LOCKER_NAME, type LockerFolder, type LockerInfo, type LockerItem, type LockerLevel, type ShareParts } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { confirmDanger, confirmSheet } from "@/features/confirm";
import { AddToListSheet } from "@/features/my-lists/add-to-list";
import { shareLink } from "@/lib/share";
import { useApi, useSession } from "@/state/session";
import { lockerTerms } from "./locker-terms";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Field, Icon, type IconName, NoticeBox, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { afterSheetClose } from "@/lib/sheet-back";
import { flashText } from "@/ui/flash-notice";
import { levelBonusRows, LockerForever, lockerGbText, QuotaTable, useLockerQuota } from "./locker-quota";
import { useUiConfig } from "@/state/ui-config";
import { sizeLabel } from "./size-input";
import { UrlField } from "@/ui/paste-button";
import { minSecText } from "./media-duration";
import { bytesText, itemHref, itemShareHref, lockerHref, lockerPathUrl, openItemFile } from "./locker-util";

/**
 * Line儲存櫃的各種上拉面板（杜杜龍 2026-12-11）：單一檔案的選單、命名（新增資料夾／改名／新增連結）、搬到資料夾、誰看得到。
 * 全部用共用的 BottomSheet／EditSheet（上一頁＝關閉；打到一半會先問）。
 */
const run = async (job: () => Promise<unknown>, done: () => void, okText?: string) => {
  try {
    await job();
    if (okText) flashText(okText);
    done();
  } catch (e) {
    flashText((e as Error).message);
  }
};

/** 單一檔案的選單：開啟、分享連結、加入清單、下載；有編輯權的人另外有重新命名、搬資料夾、刪除。 */
/** 使用規則的內容（第一次使用的卡片、驚嘆號面板共用）：條文跟著後台目前的門檻與容量分級。 */
export function LockerTermsText({ compact = false }: { /** 第一次使用的規則卡：標題列縮緊，五條一頁看完。 */ compact?: boolean } = {}) {
  const { c } = useTheme();
  const { minRankName, ranges } = useLockerQuota();
  const [open, setOpen] = useState<string | null>(null);
  // 只顯示標題（圖示＋標題），點一下展開條列內文，同時只展開一條（杜杜龍 2026-12-12）。
  return (
    <View style={{ gap: compact ? 4 : space.sm }}>
      {lockerTerms({ minRank: minRankName, tiers: ranges }).map((t) => {
        const on = open === t.title;
        return (
          <View key={t.title} style={{ borderWidth: 1, borderColor: on ? c.accent : c.border, borderRadius: 12, overflow: "hidden" }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => setOpen(on ? null : t.title)} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: compact ? 38 : 52, paddingHorizontal: space.md, backgroundColor: on ? c.accentSoft : c.surface }}>
              <AppText style={{ fontSize: compact ? 16 : 22 }}>{t.icon}</AppText>
              <AppText variant="callout" numberOfLines={1} style={{ flex: 1, fontWeight: "800" }}>{t.title}</AppText>
              <Icon name={on ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
            </Pressable>
            {on ? (
              <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm, gap: 6 }}>
                {t.points.map((x) => (
                  <View key={x} style={{ flexDirection: "row", gap: 8 }}>
                    <AppText style={{ color: c.accentText, fontWeight: "800" }}>•</AppText>
                    <AppText style={{ flex: 1, lineHeight: 22 }}>{x}</AppText>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
/** 驚嘆號：隨時查看使用規則。 */
export function LockerTermsSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{LOCKER_NAME}使用規則</AppText>
      <SheetScroll>
        <LockerTermsText />
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 誰看得到（杜杜龍 2026-12-16 五種權限）：放越前面越多人看得到；預設「我的團隊」。 */
/** 權限的名稱與說明（資料不完整，例如舊版快取沒有 level，一律當成預設「我的團隊」，不讓畫面壞掉；2026-12-16 修正）。 */
export const levelInfo = (l: LockerLevel | undefined | null) => LOCKER_LEVEL_LABEL[l && l in LOCKER_LEVEL_LABEL ? l : LOCKER_LEVEL_DEFAULT];
export const LEVEL_TITLE = (l: LockerLevel) => levelInfo(l).title;
export const levelIcon = (l: LockerLevel) => levelInfo(l).icon as IconName;
/** 選「誰看得到」的上拉面板（檔案、資料夾、上傳前共用）。folder＝資料夾：裡面每一層一起改。 */
export function LevelSheet({ name, level, folder, title, onPick, onClose }: { name?: string; level?: LockerLevel; folder?: boolean; /** 自訂標題（上傳前用）。 */ title?: string; onPick: (l: LockerLevel) => void; onClose: () => void }) {
  const { c } = useTheme();
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        {title ?? `「${name}」誰看得到？`}
      </AppText>
      {folder ? <AppText variant="caption" tone="muted">裡面每一層的檔案一起改</AppText> : null}
      {/* 「寰宇白金以上」是寰宇創辦人王儷凱專屬（杜杜龍 2026-12-16）：一般會員不列出；已經是白金以上的檔案才顯示，讓他看得到目前的設定。 */}
      {LOCKER_LEVELS.filter((l) => l !== "platinum" || level === "platinum").map((l) => (
        <SheetRow key={l} leading={<Icon name={levelIcon(l)} size={22} color={c.accent} />} title={`${l === level ? "✓ " : ""}${LEVEL_TITLE(l)}${l === LOCKER_LEVEL_DEFAULT ? "（預設）" : ""}`} subtitle={LOCKER_LEVEL_LABEL[l].sub} chevron={false} onPress={() => (onClose(), l !== level && onPick(l))} />
      ))}
      <Button variant="cancel" label="取消" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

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
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        {item.name}
      </AppText>
      <AppText variant="caption" tone="muted">
        {[lockerYoutubeId(item) ? "YouTube 影片" : item.kind === "link" ? "連結" : sizeText(item.bytes), item.kind === "video" || isLockerAudio(item) || lockerYoutubeId(item) ? minSecText(item.durationSec) : "", item.by ? `${item.by} 上傳` : "", item.source === "line" ? "從 LINE 傳入" : ""].filter(Boolean).join("・")}
      </AppText>
      {item.eventDate ? <NoticeBox text={`AI 辨識：活動海報，活動日期 ${item.eventDate}`} /> : null}
      <SheetScroll>
        <SheetRow leading={lead(lockerYoutubeId(item) ? "play-outline" : item.kind === "link" ? "open-outline" : isLockerAudio(item) ? "play-outline" : item.kind === "file" ? "download-outline" : "eye-outline")} title={lockerYoutubeId(item) ? "播放影片" : item.kind === "link" ? "開啟連結" : isLockerAudio(item) ? "播放音檔" : item.kind === "file" ? "下載檔案" : item.kind === "video" ? "播放影片" : "看大圖"} chevron={false} onPress={() => (onClose(), onOpen())} />
        {/* AI 逐字稿的入口（杜杜龍 2026-12-16 回報「找不到在哪裡操作」）：影片、音檔才有，點了進這個檔案的頁面，在那裡啟用、閱讀、下載。 */}
        {item.kind === "video" || isLockerAudio(item) ? <SheetRow leading={lead("document-text-outline")} title="AI 逐字稿" subtitle="把聲音轉成文字：啟用、閱讀、下載都在檔案頁" onPress={() => (onClose(), router.push(itemHref(item.id) as never))} /> : null}
        <SheetRow leading={lead("share-outline")} title="分享這個檔案的連結" subtitle="連結永久有效，搬資料夾、改名都不會變" chevron={false} onPress={() => void shareLink(item.name, itemShareHref(item), shareParts).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined)} />
        <SheetRow leading={lead("list-outline")} title="加入我的最愛" onPress={() => setAddList(true)} />
        {item.kind === "image" || item.kind === "video" || isLockerAudio(item) ? <SheetRow leading={lead("download-outline")} title="下載" chevron={false} onPress={() => (onClose(), openItemFile(item))} /> : null}
        {item.kind === "image" ? <SheetRow leading={lead("megaphone-outline")} title="放到中心 EDM" subtitle={edmOk ? (rights!.all ? "複製一份到指定中心的 EDM" : `複製一份到 ${myCenter} 的 EDM`) : "中心管理者才能使用"} disabled={!edmOk} onPress={() => (rights?.all ? setPickCenter("edm") : void toEdm(myCenter))} /> : null}
        {item.kind === "image" ? <SheetRow leading={lead("calendar-outline")} title="上架成中心課表" subtitle={edmOk ? (rights!.all ? "選中心和月份，放到中心頁的課表" : `選月份，放到 ${myCenter} 的課表`) : "中心管理者才能使用"} disabled={!edmOk} onPress={() => (rights?.all ? setPickCenter("schedule") : setPickMonth(myCenter))} /> : null}
        {/* 誰看得到（杜杜龍 2026-12-16 五種權限）：不能改的人看得到這一列、灰色。 */}
        <SheetRow leading={lead(levelIcon(item.level))} title={`誰看得到：${LEVEL_TITLE(item.level)}`} subtitle={canEdit ? levelInfo(item.level).sub : "只有儲存櫃的主人可以設定"} disabled={!canEdit} onPress={() => setPickLevel(true)} />
        {canEdit ? <SheetRow leading={lead("create-outline")} title="重新命名" onPress={() => (onClose(), afterSheetClose(onRename))} /> : null}
        {canEdit ? <SheetRow leading={lead("folder-open-outline")} title="搬到資料夾" onPress={() => (onClose(), afterSheetClose(onMove))} /> : null}
        {canEdit ? <SheetRow leading={lead("trash-outline", true)} title="刪除" chevron={false} onPress={() => void del()} /> : null}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 命名面板：新增資料夾、資料夾／檔案改名（一個欄位），或新增連結（網址＋名稱）。 */
export function NameSheet({ title, label, initial = "", max, withUrl, note, saveLabel = "儲存", onClose, onSave }: { title: string; /** 欄位上方的說明（例如 YouTube 影片的操作步驟）。 */ note?: string; label: string; initial?: string; max: number; withUrl?: boolean; saveLabel?: string; onClose: () => void; onSave: (name: string, url: string) => Promise<unknown> }) {
  const [name, setName] = useState(initial);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (withUrl ? !/^https?:\/\/\S+\.\S+/i.test(url.trim()) : !name.trim()) return void setError(withUrl ? "請貼上 http 或 https 開頭的網址" : `請輸入${label}`);
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim().slice(0, max), url.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => void save()} dirty={name.trim() !== initial.trim() || !!url.trim()} busy={busy} error={error} saveLabel={saveLabel}>
      {note ? <NoticeBox text={note} /> : null}
      {withUrl ? <UrlField value={url} onChange={setUrl} /> : null}
      <Field label={label} value={name} onChange={(v) => setName(v.slice(0, max))} placeholder={withUrl ? "不填會自動用網頁的標題" : undefined} hint={withUrl ? undefined : `最多 ${max} 個字`} />
    </EditSheet>
  );
}
export const FOLDER_MAX = LOCKER_FOLDER_NAME_MAX;
export const ITEM_MAX = LOCKER_ITEM_NAME_MAX;

/** 選一個資料夾（搬檔案用）：最上層＋全部資料夾（依層級縮排）。 */
export function MoveSheet({ owner, current, onClose, onPick }: { owner: string; current: string; onClose: () => void; onPick: (folderId: string) => void }) {
  const { c } = useTheme();
  const { data, error } = useApi<{ folders: LockerFolder[] }>(`/locker/folders?owner=${encodeURIComponent(owner)}`);
  const all = data?.folders ?? [];
  const tree: { f: LockerFolder; depth: number }[] = [];
  const walk = (pid: string, depth: number) => {
    for (const f of all.filter((x) => x.parentId === pid)) {
      tree.push({ f, depth });
      if (depth < 8) walk(f.id, depth + 1);
    }
  };
  walk("", 0);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">搬到哪個資料夾？</AppText>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      <SheetScroll>
        <SheetRow leading={<Icon name="file-tray-outline" size={22} color={c.accent} />} title={`${LOCKER_NAME}最上層`} subtitle={current === "" ? "目前在這裡" : undefined} disabled={current === ""} chevron={false} onPress={() => onPick("")} />
        {tree.map(({ f, depth }) => (
          <SheetRow key={f.id} leading={<View style={{ paddingLeft: depth * 18 }}><Icon name="folder-outline" size={22} color={c.accent} /></View>} title={f.name} subtitle={current === f.id ? "目前在這裡" : undefined} disabled={current === f.id} count={f.count} chevron={false} onPress={() => onPick(f.id)} />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 儲存櫃設定選單（主人／超級管理員）：網址名稱、分享儲存櫃。 */
export function LockerMenuSheet({ locker, path, byCode, lines, canEdit, onUnbind, onClose, onPick }: { lines?: string[]; onUnbind?: () => void; /** 可以上傳／整理（看得到已用容量）。 */ canEdit?: boolean; locker: LockerInfo; /** 這個儲存櫃的美化網址路徑（算不出來為 null）。 */ path: string | null; /** true＝網址是會員編號網址（固定，不能自訂）。 */ byCode?: boolean; onClose: () => void; onPick: (what: "url") => void }) {
  const { c } = useTheme();
  // 原本標題旁驚嘆號的「使用規則」搬進這裡（杜杜龍 2026-12-16）：預設收起，點一下在面板裡展開。
  const [rules, setRules] = useState(false);
  const manage = !!locker.can.manage;
  const share = () => void shareLink(`${locker.ownerName}的${LOCKER_NAME}`, lockerHref(locker.ownerSub, undefined, path, byCode)).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined);
  const group = (label: string) => <AppText variant="caption" tone="muted" style={{ fontWeight: "700", marginTop: space.sm }}>{label}</AppText>;
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">儲存櫃設定</AppText>
      <SheetScroll>
        {/* 最上面先強調「永遠不會過期」（杜杜龍 2026-12-16）。 */}
        <LockerForever />
        {canEdit ? <UsageRing used={locker.bytes} quota={locker.quotaBytes} /> : null}
        {/* 原本標題下灰色小字的資訊（杜杜龍 2026-12-16 移到這裡）：所屬中心、你看到的範圍。 */}
        {locker.centerLabel ? (
          <AppText variant="callout" tone="muted">
            所屬中心：{locker.centerLabel}
          </AppText>
        ) : null}
        <LockerQuotaInfo locker={locker} mine={!!canEdit} />
        {group("管理")}
        <SheetRow leading={<Icon name="link-outline" size={22} color={c.accent} />} title={byCode ? "儲存櫃網址（固定用會員編號）" : "網址名稱"} subtitle={path ? `learn.hglobal1985.com${decodeURI(lockerPathUrl(path, byCode))}` : "目前沒有可以自訂的網址"} disabled={!manage || !path || byCode} onPress={() => onPick("url")} />
        <SheetRow leading={<Icon name="share-outline" size={22} color={c.accent} />} title="分享這個儲存櫃" subtitle="每個檔案照自己的「誰看得到」顯示" chevron={false} onPress={share} />
        {lines ? <SheetRow leading={<Icon name="chatbubble-ellipses-outline" size={22} color={c.danger} />} title="解除 LINE 綁定" subtitle={`已綁定：${lines.join("、")}`} chevron={false} onPress={() => (onClose(), onUnbind?.())} /> : null}
        {group("規則")}
        <SheetRow leading={<Icon name="information-circle-outline" size={22} color={c.accent} />} title="使用規則與誰可以看" subtitle={rules ? "點一下收起" : "每個檔案自己設定誰看得到；點一下看完整規則"} chevron={false} right={<Icon name={rules ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />} onPress={() => setRules((v) => !v)} />
        {rules ? <View style={{ paddingHorizontal: space.xs, paddingBottom: space.sm }}><LockerTermsText compact /></View> : null}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/**
 * 儲存櫃設定面板的「容量規則」（杜杜龍 2026-12-16）：
 * 這個儲存櫃的容量怎麼來（獎銜容量＋年資等級獎勵）、各獎銜的容量、每個年資等級首次達到可加多少 GB。
 * 年資獎勵連續相同的等級併成一列，不會列 60 行；設定在「設定 › Line儲存櫃 › 年資容量獎勵」。
 */
function LockerQuotaInfo({ locker, mine }: { locker: LockerInfo; mine: boolean }) {
  const { config } = useUiConfig();
  const { ranges } = useLockerQuota();
  const p = locker.quotaParts;
  const head = (t: string) => <AppText variant="callout" style={{ fontWeight: "800", marginTop: space.xs }}>{t}</AppText>;
  const bonus = levelBonusRows(config.app.lockerLevelBonus ?? []);
  return (
    <View style={{ gap: space.xs }}>
      {mine && p && p.baseGb > 0 ? (
        <NoticeBox text={`這個儲存櫃的容量：獎銜 ${sizeLabel(p.baseGb)} ＋ 年資第 ${p.level} 級累計獎勵 ${sizeLabel(p.bonusGb)} ＝ ${sizeLabel(Math.round((p.baseGb + p.bonusGb) * 1024) / 1024)}`} />
      ) : null}
      {head("各獎銜的儲存櫃容量")}
      {ranges.length ? <QuotaTable rows={ranges.map((r) => ({ label: r.label, value: lockerGbText(r.gb) }))} /> : <AppText tone="muted">讀取中…</AppText>}
      {head("年資等級的雲端容量獎勵")}
      <AppText variant="caption" tone="muted">首次達到該等級就加上這些容量，一級一級累加（年資等級＝頭像右下角的數字）；不限容量的獎銜不另外加。</AppText>
      {bonus.length ? <QuotaTable rows={bonus} /> : <AppText tone="muted">目前沒有年資獎勵</AppText>}
    </View>
  );
}

/**
 * 容量圓環（杜杜龍 2026-12-12 選設計圖 C 款的圓環，放在儲存櫃設定面板最上面）：
 * 綠色圓環＝已用比例，中間大字百分比＋「已用」，右邊已用／上限。沒有上限時只顯示已用多少。
 */
function UsageRing({ used, quota }: { used: number; quota?: number | null }) {
  const { c } = useTheme();
  const pct = quota ? Math.min(100, Math.round((used / quota) * 100)) : null;
  const deg = ((pct ?? 0) / 100) * 360;
  const ring = Platform.OS === "web" ? ({ backgroundImage: `conic-gradient(${c.accent} 0 ${deg}deg, ${c.surfaceMuted} ${deg}deg 360deg)` } as object) : { borderWidth: 9, borderColor: c.accent };
  return (
    <View accessible accessibilityLabel={`已用 ${bytesText(used)}${quota ? `，上限 ${bytesText(quota)}，約 ${pct}%` : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: space.lg, paddingVertical: space.sm }}>
      <View style={[{ width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }, ring]}>
        <View style={{ width: 66, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center", backgroundColor: c.surface }}>
          <AppText style={{ fontSize: 20, lineHeight: 24, fontWeight: "800" }}>{pct === null ? "—" : `${pct}%`}</AppText>
          <AppText variant="caption" tone="muted">已用</AppText>
        </View>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="callout" style={{ fontWeight: "700" }}>已用 {bytesText(used)}</AppText>
        <AppText variant="caption" tone="muted">{quota ? `上限 ${bytesText(quota)}・還剩 ${bytesText(Math.max(0, quota - used))}` : "沒有設定容量上限"}</AppText>
      </View>
    </View>
  );
}

/** 上架課表的月份選項：AI 認出的活動月份排第一，接著本月、下個月、上個月、再下個月（台灣時間）。 */
export function monthChoices(eventDate?: string | null, now = new Date()): { ym: string; label: string; note?: string }[] {
  const tw = new Date(now.getTime() + 8 * 3600_000);
  const at = (d: number) => {
    const t = tw.getUTCFullYear() * 12 + tw.getUTCMonth() + d;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  };
  const notes: Record<string, string> = { [at(0)]: "本月", [at(1)]: "下個月", [at(-1)]: "上個月", [at(2)]: "" };
  const list = [...(eventDate && /^\d{4}-\d{2}/.test(eventDate) ? [eventDate.slice(0, 7)] : []), at(0), at(1), at(-1), at(2)];
  return [...new Set(list)].map((ym, i) => ({ ym, label: `${Number(ym.slice(0, 4))} 年 ${Number(ym.slice(5, 7))} 月`, note: i === 0 && eventDate && ym === eventDate.slice(0, 7) ? "AI 從照片讀出的月份" : notes[ym] || undefined }));
}
