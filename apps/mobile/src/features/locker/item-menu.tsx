import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, isLockerAudio, lockerYoutubeId, normalizeLockerMenuOrder, type LockerItem, type ShareParts } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useUiConfig } from "@/state/ui-config";
import { radius, space } from "@/theme/tokens";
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
import { LEVEL_TITLE, LevelSheet, levelIcon, monthChoices, run } from "./locker-sheets";
import { itemHref, itemShareHref, openItemFile } from "./locker-util";
import { minSecText } from "./media-duration";

/**
 * Line儲存櫃單一檔案的「⋯」選單（杜杜龍 2026-12-16 獨立成模組：「此...選單要做成元件模組化，因為我會持續修改他」）。
 * 全站只有這一份：儲存櫃縮圖格、清單列的「⋯」都開這個面板。要改選單內容，只改下面的 rows 清單。
 */

export function ItemMenuSheet({ item, shareParts, canEdit, onClose, onOpen, onChanged, onRename, onMove }: { item: LockerItem; /** 分享文字的名稱段落（誰的儲存櫃、資料夾、檔名）。 */ shareParts?: ShareParts; canEdit: boolean; onClose: () => void; onOpen: () => void; onChanged: () => void; onRename: () => void; onMove: () => void; }) {
  const { c } = useTheme();
  const [addList, setAddList] = useState(false);
  const [pickLevel, setPickLevel] = useState(false);
  const [editing, setEditing] = useState(false);
  const { config } = useUiConfig();
  // 放到中心 EDM（杜杜龍 2026-12-12）：超級管理員可以選任何中心；中心職員／可編輯他人課程的小編只能放自己的中心；其他人看得到但灰色。
  const { member } = useSession();
  const isSuper = !!member?.titles.includes("超級管理員");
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
  const photo = item.kind === "image";
  const shut = (then: () => void) => (onClose(), afterSheetClose(then));
  const ownerOnly = canEdit ? undefined : "只有儲存櫃的主人可以使用";
  /**
   * 選單的每一顆按鈕（杜杜龍 2026-12-16「此...選單要做成元件模組化，因為我會持續修改他」）：**要改文字、圖示、什麼時候不能按，只改這個清單**。
   * 順序不寫在這裡：由超級管理員在選單右上角齒輪調整（存在畫面設定 app.lockerMenuOrder）。新增按鈕＝這裡加一筆＋後端 `LOCKER_MENU_KEYS` 加代碼。
   * **每一顆永遠都顯示**（杜杜龍 2026-12-17「不要有任何按鈕被隱藏」）：沒有權限或這種檔案不適用時給 off（原因），按鈕變灰，點了會跳出原因。
   * short＝圓形圖示與小按鈕用的短名稱；title＝放在最上面大按鈕時的完整名稱。
   */
  const defs: Record<string, MenuDef> = {
    open: { icon: yt || audio || item.kind === "video" ? "play" : item.kind === "link" ? "open-outline" : item.kind === "file" ? "download-outline" : "eye-outline", short: yt || media ? "播放" : item.kind === "link" ? "開啟" : item.kind === "file" ? "下載" : "看大圖", title: yt || item.kind === "video" ? "播放影片" : item.kind === "link" ? "開啟連結" : audio ? "播放音檔" : item.kind === "file" ? "下載檔案" : "看大圖", onPress: () => (onClose(), onOpen()) },
    // 檔案頁＝這個檔案對外分享時看到的獨立頁面（分享者名片、詳細資訊、留言板、逐字稿）。
    page: { icon: "reader-outline", short: "檔案頁", title: "開啟檔案頁", onPress: () => (onClose(), router.push(itemHref(item.id) as never)) },
    transcript: { icon: "document-text-outline", short: "逐字稿", title: "AI 逐字稿", off: media || yt ? undefined : "只有影片、音檔、YouTube 影片可以轉逐字稿", onPress: () => (onClose(), router.push(itemHref(item.id) as never)) },
    share: { icon: "share-outline", short: "分享", title: "分享這個檔案的連結", onPress: () => void shareLink(item.name, itemShareHref(item), shareParts).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined) },
    list: { icon: "list-outline", short: "最愛", title: "加入我的最愛", onPress: () => setAddList(true) },
    download: { icon: "download-outline", short: "下載", title: "下載", off: item.kind === "link" ? (yt ? "YouTube 影片不能下載" : "連結不能下載") : undefined, onPress: () => (onClose(), openItemFile(item)) },
    level: { icon: levelIcon(item.level), short: "誰看得到", title: `誰看得到：${LEVEL_TITLE(item.level)}`, off: canEdit ? undefined : "只有儲存櫃的主人可以設定誰看得到", onPress: () => setPickLevel(true) },
    rename: { icon: "create-outline", short: "改名", title: "重新命名", off: ownerOnly, onPress: () => shut(onRename) },
    move: { icon: "folder-open-outline", short: "搬移", title: "搬到資料夾", off: ownerOnly, onPress: () => shut(onMove) },
    delete: { icon: "trash-outline", short: "刪除", title: "刪除", danger: true, off: ownerOnly, onPress: () => void del() },
    edm: { icon: "megaphone-outline", short: "放到EDM", title: "放到中心 EDM", off: !photo ? "只有照片可以放到中心 EDM" : edmOk ? undefined : "中心管理者才能使用", onPress: () => (rights?.all ? setPickCenter("edm") : void toEdm(myCenter)) },
    schedule: { icon: "calendar-outline", short: "上架課表", title: "上架成中心課表", off: !photo ? "只有照片可以上架成課表" : edmOk ? undefined : "中心管理者才能使用", onPress: () => (rights?.all ? setPickCenter("schedule") : setPickMonth(myCenter)) },
  };
  const order = normalizeLockerMenuOrder(config.app.lockerMenuOrder).filter((k) => k in defs);
  if (editing) return <MenuOrderSheet order={order} names={Object.fromEntries(order.map((k) => [k, defs[k]!.short]))} icons={Object.fromEntries(order.map((k) => [k, defs[k]!.icon]))} onClose={() => setEditing(false)} />;
  const press = (d: MenuDef) => (d.off ? flashText(d.off) : d.onPress());
  const [mainKey, ...rest] = order;
  const main = defs[mainKey!]!;
  const circles = rest.slice(0, MENU_CIRCLES);
  const small = rest.slice(MENU_CIRCLES);
  const ink = (d: MenuDef) => (d.danger ? c.danger : c.accentText);
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="headline" numberOfLines={1}>{item.name}</AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {[yt ? "YouTube 影片" : item.kind === "link" ? "連結" : sizeText(item.bytes), media || yt ? minSecText(item.durationSec) : "", item.by ? `${item.by} 上傳` : "", item.source === "line" ? "從 LINE 傳入" : ""].filter(Boolean).join("・")}
          </AppText>
        </View>
        {/* 齒輪：調整按鈕順序，只有超級管理員看得到（杜杜龍 2026-12-17）。 */}
        {isSuper ? (
          <Pressable accessibilityRole="button" accessibilityLabel="調整選單按鈕的順序" hitSlop={8} onPress={() => setEditing(true)} style={[styles.gear, { backgroundColor: c.accentSoft }]}>
            <Icon name="settings-outline" size={20} color={c.accentText} />
          </Pressable>
        ) : null}
      </View>
      {item.eventDate ? <NoticeBox text={`AI 辨識：活動海報，活動日期 ${item.eventDate}`} /> : null}
      {/* 第 1 個＝大按鈕 */}
      <Pressable accessibilityRole="button" accessibilityLabel={main.title} accessibilityState={{ disabled: !!main.off }} onPress={() => press(main)} style={[styles.main, { backgroundColor: main.danger ? c.danger : c.accent, opacity: main.off ? OFF : 1 }]}>
        <Icon name={main.icon} size={20} color={c.textOnAccent} />
        <AppText numberOfLines={1} style={{ color: c.textOnAccent, fontWeight: "800", fontSize: 17 }}>{main.title}</AppText>
      </Pressable>
      {/* 第 2～6 個＝圓形圖示，強制同一列 */}
      <View style={{ flexDirection: "row" }}>
        {circles.map((k) => {
          const d = defs[k]!;
          return (
            <Pressable key={k} accessibilityRole="button" accessibilityLabel={d.title} accessibilityState={{ disabled: !!d.off }} onPress={() => press(d)} style={[styles.cell, { opacity: d.off ? OFF : 1 }]}>
              <View style={[styles.round, { backgroundColor: c.accentSoft }]}>
                <Icon name={d.icon} size={22} color={ink(d)} />
              </View>
              <AppText numberOfLines={1} style={[styles.short, { color: d.danger ? c.danger : c.text }]}>{d.short}</AppText>
            </Pressable>
          );
        })}
      </View>
      {/* 其餘＝下方小按鈕，一列三顆 */}
      <View style={[styles.smallWrap, { borderTopColor: c.border }]}>
        {small.map((k) => {
          const d = defs[k]!;
          return (
            <Pressable key={k} accessibilityRole="button" accessibilityLabel={d.title} accessibilityState={{ disabled: !!d.off }} onPress={() => press(d)} style={[styles.small, { opacity: d.off ? OFF : 1 }]}>
              <Icon name={d.icon} size={17} color={ink(d)} />
              <AppText numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, fontWeight: "700", color: ink(d) }}>{d.short}</AppText>
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}

/** 圓形圖示有幾顆（大按鈕之後的前幾個）。 */
const MENU_CIRCLES = 5;
/** 不能按的按鈕的透明度。 */
const OFF = 0.3;
type MenuDef = { icon: IconName; short: string; title: string; /** 有值＝灰色，點了跳出這句原因。 */ off?: string; danger?: boolean; onPress: () => void };

/**
 * 調整選單按鈕順序（超級管理員；杜杜龍 2026-12-17）：用上、下箭頭一格一格移（手機好按，不用拖曳）。
 * 第 1 個＝最上面的大按鈕、第 2～6 個＝圓形圖示、其餘＝下方小按鈕。按「儲存」全站所有人的選單一起改；有改沒存就離開會先問。
 */
function MenuOrderSheet({ order, names, icons, onClose }: { order: string[]; names: Record<string, string>; icons: Record<string, IconName>; onClose: () => void }) {
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const [list, setList] = useState(order);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const move = (i: number, d: -1 | 1) => setList((x) => {
    const j = i + d;
    if (j < 0 || j >= x.length) return x;
    const y = [...x];
    [y[i], y[j]] = [y[j]!, y[i]!];
    return y;
  });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, lockerMenuOrder: list } });
      reload();
      flashText("已儲存按鈕順序");
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const zone = (i: number) => (i === 0 ? "大按鈕" : i <= MENU_CIRCLES ? "圓形圖示" : "下方小按鈕");
  return (
    <EditSheet title="調整選單按鈕順序" onClose={onClose} onSave={() => void save()} dirty={list.join() !== order.join()} busy={busy} error={error}>
      <AppText variant="caption" tone="muted">第 1 個是最上面的大按鈕，第 2～{MENU_CIRCLES + 1} 個是圓形圖示，其餘是下方小按鈕。儲存後所有人的選單一起改。</AppText>
      {list.map((k, i) => (
        <View key={k}>
          {i === 0 || i === 1 || i === MENU_CIRCLES + 1 ? <AppText variant="caption" style={{ fontWeight: "800", color: c.accentText, marginTop: i ? space.sm : 0, marginBottom: 4 }}>{zone(i)}</AppText> : null}
          <View style={[styles.orderRow, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Icon name={icons[k]!} size={20} color={c.accentText} />
            <AppText numberOfLines={1} style={{ flex: 1, minWidth: 0, fontWeight: "700" }}>{names[k]}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={`把「${names[k]}」往前移`} disabled={i === 0} hitSlop={4} onPress={() => move(i, -1)} style={[styles.arrow, { backgroundColor: c.accentSoft, opacity: i === 0 ? OFF : 1 }]}>
              <Icon name="chevron-up" size={22} color={c.accentText} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`把「${names[k]}」往後移`} disabled={i === list.length - 1} hitSlop={4} onPress={() => move(i, 1)} style={[styles.arrow, { backgroundColor: c.accentSoft, opacity: i === list.length - 1 ? OFF : 1 }]}>
              <Icon name="chevron-down" size={22} color={c.accentText} />
            </Pressable>
          </View>
        </View>
      ))}
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  gear: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  main: { minHeight: 50, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: space.md },
  cell: { flex: 1, flexBasis: 0, minWidth: 0, alignItems: "center", gap: 4, paddingVertical: 4 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  short: { fontSize: 13, fontWeight: "700", maxWidth: "100%" },
  smallWrap: { flexDirection: "row", flexWrap: "wrap", borderTopWidth: 1, paddingTop: 4 },
  small: { width: "33.33%", minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 4 },
  orderRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 52, borderWidth: 1, borderRadius: radius.md, paddingLeft: space.md, paddingRight: 6, marginBottom: 6 },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
