import { sizeText } from "@/features/format";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { api, isLockerAudio, LOCKER_FOLDER_NAME_MAX, LOCKER_ITEM_NAME_MAX, LOCKER_NAME, LOCKER_VIS, LOCKER_VIS_LABEL, type LockerFolder, type LockerInfo, type LockerItem, type LockerVisibility, type Rank } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { confirmDanger, confirmSheet } from "@/features/confirm";
import { AddToListSheet } from "@/features/my-lists/add-to-list";
import { shareLink } from "@/lib/share";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Check, Field, Icon, type IconName, NoticeBox, Select, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { afterSheetClose } from "@/lib/sheet-back";
import { flashText } from "@/ui/flash-notice";
import { bytesText, itemHref, lockerHref, lockerPathUrl, openItemFile } from "./locker-util";

/**
 * Line儲存櫃的各種上拉面板（杜杜龍 2026-12-11）：單一檔案的選單、命名（新增資料夾／改名／新增連結）、搬到資料夾、瀏覽權限、共同協作者。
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
const origin = () => (Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : "https://learn.hglobal1985.com");

/** 單一檔案的選單：開啟、分享連結、加入清單、下載；有編輯權的人另外有重新命名、搬資料夾、刪除。 */
export function ItemMenuSheet({ item, canEdit, onClose, onOpen, onChanged, onRename, onMove }: { item: LockerItem; canEdit: boolean; onClose: () => void; onOpen: () => void; onChanged: () => void; onRename: () => void; onMove: () => void; }) {
  const { c } = useTheme();
  const [addList, setAddList] = useState(false);
  // 放到中心 EDM（杜杜龍 2026-12-12）：超級管理員可以選任何中心；中心職員／可編輯他人課程的小編只能放自己的中心；其他人看得到但灰色。
  const { member } = useSession();
  const rights = member?.courseRights;
  const myCenter = rights?.center ?? "";
  const edmOk = !!rights && (rights.all || (!!myCenter && (rights.manageEditors || !!rights.editor?.editOthers)));
  const [pickCenter, setPickCenter] = useState(false);
  const centers = useApi<string[]>(pickCenter ? "/centers" : null);
  const toEdm = async (center: string) => {
    onClose();
    await new Promise<void>((r) => afterSheetClose(r));
    if (!(await confirmSheet({ title: `放到「${center}」的 EDM？`, message: `會把「${item.name}」複製一份到 ${center} 的 EDM${item.eventDate ? `（活動日期 ${item.eventDate}）` : ""}；儲存櫃裡的原檔不會動。`, confirmLabel: "放到中心 EDM" }))) return;
    await run(() => api("POST", `/locker/items/${item.id}/to-edm`, { center }), () => undefined, `已放到 ${center} 的 EDM`);
  };
  const lead = (n: IconName, danger = false) => <Icon name={n} size={22} color={danger ? c.danger : c.accent} />;
  if (addList) return <AddToListSheet target={{ kind: "locker", ref: item.id }} title={item.name} onClose={onClose} />;
  const del = async () => {
    onClose();
    await new Promise<void>((r) => afterSheetClose(r)); // 等選單面板的瀏覽紀錄退掉再開確認面板，否則會多退一頁（杜杜龍 2026-12-12 回報按壓縮影片跳回上一頁）
    if (!(await confirmDanger("刪除這個檔案？", `「${item.name}」會從儲存櫃永久刪除，分享出去的連結也會失效，無法復原。`, "刪除"))) return;
    await run(() => api("DELETE", `/locker/items/${item.id}`), onChanged, "已刪除");
  };
  if (pickCenter)
    return (
      <BottomSheet onClose={onClose}>
        <AppText variant="headline">放到哪個中心的 EDM？</AppText>
        <SheetScroll>
          {(centers.data ?? []).map((x) => (
            <SheetRow key={x} leading={lead("business-outline")} title={x} subtitle={x === myCenter ? "我的中心" : undefined} chevron={false} onPress={() => void toEdm(x)} />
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
        {[item.kind === "link" ? "連結" : sizeText(item.bytes), item.by ? `${item.by} 上傳` : "", item.source === "line" ? "從 LINE 傳入" : ""].filter(Boolean).join("・")}
      </AppText>
      {item.eventDate ? <NoticeBox text={`AI 辨識：活動海報，活動日期 ${item.eventDate}`} /> : null}
      <SheetScroll>
        <SheetRow leading={lead(item.kind === "link" ? "open-outline" : isLockerAudio(item) ? "play-outline" : item.kind === "file" ? "download-outline" : "eye-outline")} title={item.kind === "link" ? "開啟連結" : isLockerAudio(item) ? "播放音檔" : item.kind === "file" ? "下載檔案" : item.kind === "video" ? "播放影片" : "看大圖"} chevron={false} onPress={() => (onClose(), onOpen())} />
        <SheetRow leading={lead("share-outline")} title="分享這個檔案的連結" subtitle="連結永久有效，搬資料夾、改名都不會變" chevron={false} onPress={() => void shareLink(item.name, itemHref(item.id)).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined)} />
        <SheetRow leading={lead("list-outline")} title="加入我的清單" onPress={() => setAddList(true)} />
        {item.kind === "image" || item.kind === "video" || isLockerAudio(item) ? <SheetRow leading={lead("download-outline")} title="下載" chevron={false} onPress={() => (onClose(), openItemFile(item))} /> : null}
        {item.kind === "image" ? <SheetRow leading={lead("megaphone-outline")} title="放到中心 EDM" subtitle={edmOk ? (rights!.all ? "複製一份到指定中心的 EDM" : `複製一份到 ${myCenter} 的 EDM`) : "中心管理者才能使用"} disabled={!edmOk} onPress={() => (rights?.all ? setPickCenter(true) : void toEdm(myCenter))} /> : null}
        {canEdit ? <SheetRow leading={lead("create-outline")} title="重新命名" onPress={() => (onClose(), afterSheetClose(onRename))} /> : null}
        {canEdit ? <SheetRow leading={lead("folder-open-outline")} title="搬到資料夾" onPress={() => (onClose(), afterSheetClose(onMove))} /> : null}
        {canEdit ? <SheetRow leading={lead("trash-outline", true)} title="刪除" chevron={false} onPress={() => void del()} /> : null}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 命名面板：新增資料夾、資料夾／檔案改名（一個欄位），或新增連結（網址＋名稱）。 */
export function NameSheet({ title, label, initial = "", max, withUrl, saveLabel = "儲存", onClose, onSave }: { title: string; label: string; initial?: string; max: number; withUrl?: boolean; saveLabel?: string; onClose: () => void; onSave: (name: string, url: string) => Promise<unknown> }) {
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
      {withUrl ? <Field label="網址" value={url} onChange={setUrl} placeholder="https://" /> : null}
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

/** 瀏覽權限（儲存櫃的主人設定；預設完全公開）。選「指定獎銜以上」時要選獎銜。 */
export function VisibilitySheet({ locker, onClose, onSaved }: { locker: LockerInfo; onClose: () => void; onSaved: () => void }) {
  const ranks = useApi<Rank[]>("/ranks");
  const [vis, setVis] = useState<LockerVisibility>(locker.visibility);
  const [rank, setRank] = useState(locker.minRank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = vis !== locker.visibility || (vis === "rank" && rank !== locker.minRank);
  const save = async () => {
    if (vis === "rank" && !rank) return void setError("請選擇獎銜");
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/locker/settings", { owner: locker.ownerSub, visibility: vis, minRank: rank });
      flashText("已儲存瀏覽權限");
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title="誰可以看我的儲存櫃" onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <View style={{ gap: space.xs }}>
        {LOCKER_VIS.map((v) => (
          <Check key={v} label={LOCKER_VIS_LABEL[v]} value={vis === v} onChange={() => setVis(v)} />
        ))}
      </View>
      {/* 不適用時保持顯示、灰色（杜杜龍 2026-12-11）：沒選「指定獎銜以上」時獎銜選單不能用。 */}
      <View style={vis === "rank" ? undefined : { opacity: 0.4 }} pointerEvents={vis === "rank" ? "auto" : "none"}>
        <Select label="獎銜（這個獎銜以上的會員可以看）" value={rank} options={(ranks.data ?? []).filter((r) => r.code !== "none").map((r) => ({ key: r.code, label: r.name }))} onChange={setRank} placeholder="請選擇獎銜" />
        {vis === "rank" ? null : (
          <AppText variant="caption" tone="muted">
            選了「指定獎銜以上的會員可以看」才需要選獎銜。
          </AppText>
        )}
      </View>
      <NoticeBox text="不論選哪一種，你自己、共同協作者，以及白金以上的會員都看得到。「不公開，但拿到連結的人都可以看」的儲存櫃不會出現在「檔案與相簿」裡。" />
    </EditSheet>
  );
}

/** 共同協作者（任何獎銜都可以）：用邀請連結加入；主人可以移除、重設邀請連結。 */
export function MembersSheet({ locker, onClose, onChanged }: { locker: LockerInfo; onClose: () => void; onChanged: () => void }) {
  const { c } = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = (reset = false) => api<{ token: string }>("POST", "/locker/invite", { owner: locker.ownerSub, reset }).then((r) => setToken(r.token), (e: Error) => setError(e.message));
  useEffect(() => void load(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const url = token ? `${origin()}/locker-join?t=${token}` : "";
  const members = locker.members ?? [];
  const remove = async (sub: string, name: string) => {
    if (!(await confirmSheet({ title: "移除共同協作者？", message: `「${name}」之後不能再上傳或整理這個儲存櫃；他已經上傳的檔案會留著。`, confirmLabel: "移除", danger: true }))) return;
    await run(() => api("DELETE", `/locker/members/${encodeURIComponent(sub)}?owner=${encodeURIComponent(locker.ownerSub)}`), onChanged, "已移除");
  };
  const reset = async () => {
    if (!(await confirmDanger("重設邀請連結？", "舊的邀請連結會立刻失效（已經加入的人不受影響）。", "重設"))) return;
    await load(true);
    flashText("已換成新的邀請連結");
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">共同協作者（{members.length} 位）</AppText>
      <AppText variant="caption" tone="muted">
        協作者可以上傳、新增資料夾、整理與刪除檔案，也可以用 LINE 把東西傳進這個儲存櫃；不能改瀏覽權限。任何獎銜的會員都可以。
      </AppText>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      <Button label="分享邀請連結" icon="person-add-outline" disabled={!token} onPress={() => void shareLink(`邀請你一起使用「${locker.ownerName}」的${LOCKER_NAME}`, url).then((r) => (r === "copied" ? flashText("已複製邀請連結") : undefined), () => undefined)} fullWidth />
      <AppText variant="caption" tone="muted">
        把連結傳給對方，對方登入行動大學後按「加入」就完成。
      </AppText>
      <SheetScroll>
        {members.map((m) => (
          <SheetRow key={m.sub} leading={<Icon name="person-circle-outline" size={26} color={c.accent} />} title={m.name || "會員"} chevron={false} right={<Button variant="cancel" label="移除" onPress={() => void remove(m.sub, m.name || "這位會員")} />} />
        ))}
      </SheetScroll>
      {members.length ? null : (
        <AppText variant="callout" tone="muted">
          還沒有共同協作者。
        </AppText>
      )}
      <Button variant="ghost" label="重設邀請連結（讓舊連結失效）" onPress={() => void reset()} fullWidth />
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 儲存櫃設定選單（主人／超級管理員）：瀏覽權限、共同協作者、分享儲存櫃。 */
export function LockerMenuSheet({ locker, path, byCode, lines, onUnbind, onClose, onPick }: { lines?: string[]; onUnbind?: () => void; locker: LockerInfo; /** 這個儲存櫃的美化網址路徑（算不出來為 null）。 */ path: string | null; /** true＝網址是會員編號網址（固定，不能自訂）。 */ byCode?: boolean; onClose: () => void; onPick: (what: "vis" | "members" | "url") => void }) {
  const { c } = useTheme();
  const share = () => void shareLink(`${locker.ownerName}的${LOCKER_NAME}`, lockerHref(locker.ownerSub, locker.visibility === "link" ? locker.linkToken : undefined, path, byCode)).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined);
  const resetLink = async () => {
    if (!(await confirmDanger("重設儲存櫃連結？", "舊的儲存櫃連結會立刻失效，要重新分享新的連結。單一檔案的分享連結不受影響。", "重設"))) return;
    await run(() => api("PUT", "/locker/settings", { owner: locker.ownerSub, resetLink: true }), () => onPick("vis"), "已換成新的連結");
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">儲存櫃設定</AppText>
      <AppText variant="caption" tone="muted">
        已使用 {bytesText(locker.bytes)}
        {locker.quotaBytes ? `／上限 ${bytesText(locker.quotaBytes)}` : ""}
      </AppText>
      <SheetScroll>
        <SheetRow leading={<Icon name="eye-outline" size={22} color={c.accent} />} title="誰可以看" subtitle={`目前：${LOCKER_VIS_LABEL[locker.visibility]}${locker.visibility === "rank" && locker.minRankName ? `（${locker.minRankName}）` : ""}`} onPress={() => onPick("vis")} />
        <SheetRow leading={<Icon name="people-outline" size={22} color={c.accent} />} title="共同協作者" subtitle={`${locker.members?.length ?? 0} 位`} onPress={() => onPick("members")} />
        <SheetRow leading={<Icon name="share-outline" size={22} color={c.accent} />} title="分享我的儲存櫃" subtitle={locker.visibility === "private" ? "目前只有自己與協作者看得到" : undefined} chevron={false} onPress={share} />
        {lines ? <SheetRow leading={<Icon name="chatbubble-ellipses-outline" size={22} color={c.danger} />} title="解除 LINE 綁定" subtitle={`已綁定：${lines.join("、")}`} chevron={false} onPress={() => (onClose(), onUnbind?.())} /> : null}
        <SheetRow leading={<Icon name="link-outline" size={22} color={c.accent} />} title={byCode ? "儲存櫃網址（固定用會員編號）" : "網址名稱"} subtitle={path ? `learn.hglobal1985.com${decodeURI(lockerPathUrl(path, byCode))}` : "目前沒有可以自訂的網址"} disabled={!path || byCode} onPress={() => onPick("url")} />
        {/* 只有「不公開、有連結可看」才用得到；其他時候保持顯示、灰色。 */}
        <SheetRow leading={<Icon name="refresh-outline" size={22} color={c.danger} />} title="重設儲存櫃連結" subtitle={locker.visibility === "link" ? "讓舊連結失效" : "選「不公開，但拿到連結的人都可以看」才用得到"} disabled={locker.visibility !== "link"} chevron={false} onPress={() => void resetLink()} />
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
