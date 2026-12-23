import { router } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { api, resolveUrl, FILE_TYPE_LABEL, FM_KEEP_VERSIONS, LINK_TYPES, type FileBrand, type FileHome, type LockerItemPage } from "@/api/client";
import { dateOnly, openExternal } from "@/features/locker/locker-util";
import { ParaSheet } from "@/features/locker/transcript-card";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Icon, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { AudSheet, BrandSheet, FileUploadSheet, audTitle } from "./file-sheets";
import { FileLogSheet } from "./file-log";
import { filesHref, sizeOf } from "./file-util";

/**
 * 檔案總管的檔案在「檔案頁」（和 Line雲端頻道同一頁，locker-item-page.tsx）多出來的部分（杜杜龍 2026-12-19）：
 * - 名片卡的位置改成「品牌＋訂閱」：訂閱的是**品牌**（這個品牌有新素材就通知我），不是訂閱某個人。
 * - 「資訊」分頁多：品牌、版本、頁數、備註、來源，還有「哪裡在用」（杜杜龍定案：不另外開分頁，併在資訊裡）。
 * - 管理員的設定選單：誰看得到、品牌、重新命名、備註、來源、換新版、版本紀錄、刪除（丟進回收桶）。
 */
type Lib = NonNullable<LockerItemPage["library"]>;

/**
 * 可訂閱的標籤（品牌＋分類）：放在「資訊」分頁的「標籤」那一列（杜杜龍 2026-12-21「集中放到資訊頁面裡面，不要這麼大，排版要一致且美觀」）。
 * 小膠囊（高 32、字和資訊內容同大小）：點名稱＝到那個標籤的檔案清單；右邊小鈴鐺＝訂閱／取消（實心＝已訂閱）。
 */
export function LibraryTagChips({ lib, itemId, onChanged }: { lib: Lib; itemId: string; onChanged: () => void }) {
  const { c } = useTheme();
  const { member } = useSession();
  const toggle = async (b: Lib["brands"][number]) => {
    if (!member) return openTab({ pathname: "/me", params: { next: `/f/${itemId}` } });
    await api<{ subscribed: boolean }>("POST", `/files/brands/${encodeURIComponent(b.id)}/subscribe`).then((r) => (flashText(r.subscribed ? `已訂閱「${b.name}」，有新素材會通知你` : `已取消訂閱「${b.name}」`), onChanged()), (e: Error) => flashText(e.message));
  };
  if (!lib.brands.length) return <AppText tone="muted" style={{ flex: 1 }}>未分類</AppText>;
  return (
    <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {lib.brands.map((b) => (
        <View key={b.id} style={{ flexDirection: "row", alignItems: "center", height: 32, borderRadius: radius.pill, borderWidth: 1, borderColor: b.subscribed ? c.accent : c.border, backgroundColor: b.subscribed ? c.accentSoft : c.surface, overflow: "hidden" }}>
          <Pressable accessibilityRole="link" accessibilityLabel={`看${b.name}的全部檔案`} onPress={() => router.push(filesHref(b.id) as never)} style={{ height: 32, paddingLeft: 12, paddingRight: 6, justifyContent: "center" }}>
            <AppText numberOfLines={1} style={{ fontWeight: "700", color: b.subscribed ? c.accentText : c.text }}>{b.name}</AppText>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={b.subscribed ? `已訂閱${b.name}，點一下取消` : `訂閱${b.name}`} hitSlop={6} onPress={() => void toggle(b)} style={{ height: 32, paddingLeft: 6, paddingRight: 10, justifyContent: "center", borderLeftWidth: 1, borderLeftColor: b.subscribed ? c.accent : c.border }}>
            <Icon name={b.subscribed ? "notifications" : "notifications-outline"} size={16} color={c.accent} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/** 上台者（杜杜龍 2026-12-21「上台者的資訊也要集中放在資訊頁裡面」）：和標籤同樣大小的小膠囊（頭像＋名字＋職稱），點了到人物頁。 */
export function LibrarySharerChips({ lib }: { lib: Lib }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {(lib.sharers ?? []).map((p) => (
        <Pressable key={p.name} accessibilityRole="link" accessibilityLabel={`看${p.name}的人物頁`} onPress={() => router.push({ pathname: "/people", params: { name: p.name } } as never)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingLeft: 3, paddingRight: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 })}>
          {p.face ? <Image source={{ uri: resolveUrl(p.face) }} style={{ width: 26, height: 26, borderRadius: 13 }} /> : <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}><AppText variant="caption" style={{ fontWeight: "800", color: c.accentText }}>{p.name.slice(0, 1)}</AppText></View>}
          <AppText numberOfLines={1} style={{ fontWeight: "700" }}>{p.name}</AppText>
          {p.title ? <AppText variant="caption" tone="muted" numberOfLines={1}>{p.title}</AppText> : null}
        </Pressable>
      ))}
    </View>
  );
}

export type LibSheet = "aud" | "brand" | "note" | "source" | "versions" | "replace" | "log" | "ftype";
/** 連結的類型怎麼來的（管理員看）。 */
const TYPE_BY: Record<NonNullable<Lib["typeBy"]>, string> = { auto: "系統判斷", pending: "系統判斷中…", manual: "手動指定" };
const typeText = (lib: Lib, link: boolean) => `${FILE_TYPE_LABEL[lib.ftype]}${link ? `（連結${lib.typeBy ? `・${TYPE_BY[lib.typeBy]}` : ""}）` : ""}`;
/** 「資訊」分頁的列（[欄位, 內容, 編輯時按了做什麼]）。 */
export function libraryInfoRows(data: LockerItemPage, lib: Lib, open: (s: LibSheet) => void): [string, string, (() => void)?][] {
  const it = data.item;
  const can = lib.can.manage;
  return [
    ...(can ? ([["權限", audTitle(lib.aud), () => open("aud")]] as [string, string, () => void][]) : []),
    ["標籤", lib.brands.map((b) => b.name).join("、") || "未分類", can ? () => open("brand") : undefined],
    ...(lib.sharers?.length ? ([["上台者", lib.sharers.map((p) => p.name).join("、")]] as [string, string][]) : []),
    ...(lib.folder ? ([["資料夾", lib.folder.path, () => router.push(`/files?folder=${lib.folder!.id}` as never)]] as [string, string, () => void][]) : []),
    ["類型", typeText(lib, it.kind === "link"), can && it.kind === "link" ? () => open("ftype") : undefined],
    ...(it.kind === "link" ? [] : ([["大小", sizeOf(it.bytes) || "—"]] as [string, string][])),
    ...(lib.pages ? ([["頁數", `${lib.pages} 頁`]] as [string, string][]) : []),
    ...(it.kind === "link" ? [] : ([["版本", `第 ${lib.ver} 版${can && lib.versions.length ? `（可換回前 ${lib.versions.length} 版）` : ""}`, can ? () => open("versions") : undefined]] as [string, string, (() => void)?][])),
    ["日期", dateOnly(it.createdAt)],
    ...(lib.note || can ? ([["備註", lib.note || "—", can ? () => open("note") : undefined]] as [string, string, (() => void)?][]) : []),
    ...(lib.source || can ? ([["來源", lib.source || "—", can ? () => open("source") : undefined]] as [string, string, (() => void)?][]) : []),
    // 以下只有管理員看得到（第五批）：觀看與下載次數。（到期日功能杜杜龍 2026-12-19 移除）
    ...(can && lib.stats ? ([["觀看", `${lib.stats.views} 次（近 30 天 ${lib.stats.views30} 次）`], ...(it.kind === "link" ? [] : [["下載", `${lib.stats.downloads} 次（近 30 天 ${lib.stats.downloads30} 次）`]])] as [string, string][]) : []),
  ];
}

/** 哪裡在用（放在「資訊」分頁最下面）：哪些課程的教材／附件用到這個檔案，點了到那門課。 */
export function LibraryUses({ lib }: { lib: Lib }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="headline">哪裡在用</AppText>
      {lib.uses.length ? (
        lib.uses.map((u) => (
          <Pressable key={`${u.kind}-${u.refId}`} accessibilityRole="link" accessibilityLabel={`${u.title} ${u.where}`} disabled={!u.href} onPress={() => u.href && router.push(u.href as never)} style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, opacity: pressed ? 0.6 : 1 })}>
            <Icon name="school-outline" size={20} color={u.href ? c.accent : c.textMuted} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText numberOfLines={1} style={{ fontWeight: "600" }}>{u.title}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>{u.where}</AppText>
            </View>
            {u.href ? <Icon name="chevron-forward" size={18} color={c.textMuted} /> : null}
          </Pressable>
        ))
      ) : (
        <AppText tone="muted">目前沒有課程用到這個檔案。</AppText>
      )}
    </View>
  );
}

/** 檔案總管檔案的各種面板（誰看得到、品牌、備註、來源、版本紀錄、換新版）。 */
export function LibrarySheets({ data, lib, sheet, files, onClose, reload }: { data: LockerItemPage; lib: Lib; sheet: LibSheet | null; /** 換新版選好的檔案。 */ files: File[] | null; onClose: () => void; reload: () => void }) {
  const { c } = useTheme();
  const it = data.item;
  const home = useApi<FileHome>(sheet === "brand" ? "/files/home" : null);
  const [busy, setBusy] = useState(false);
  const put = (body: object, done: string) => api("PUT", `/locker/items/${it.id}`, body).then(() => (flashText(done), reload()), (e: Error) => flashText(e.message));
  if (sheet === "aud") return <AudSheet title={`「${it.name}」誰看得到？`} value={lib.aud} ruleFrom={`item=${it.id}`} onClose={onClose} onPick={(a, rule) => (onClose(), void put({ aud: a, rule }, `已改成「${audTitle(a)}」`))} />;
  if (sheet === "brand") {
    const brands: FileBrand[] = home.data?.brands ?? lib.brands.map((b) => ({ id: b.id, name: b.name, logoUrl: null, bgColor: null, bgColorDark: null, count: 0 }));
    return <BrandSheet key={home.data ? "ready" : "wait"} title="這個檔案貼哪些標籤？" sourceItem={it.id} brands={brands} initial={lib.brands.map((b) => b.id)} onClose={onClose} onSave={async (ids) => (await api("PUT", `/locker/items/${it.id}`, { brands: ids }), flashText("已更新標籤"), reload())} />;
  }
  if (sheet === "note") return <ParaSheet title="備註" label="備註" hint="給找檔案的人看的說明（搜尋也找得到）。" done="已更新備註" initial={lib.note} onClose={onClose} onSave={async (v) => (await api("PUT", `/locker/items/${it.id}`, { note: v }), reload())} />;
  if (sheet === "source") return <ParaSheet title="來源" label="來源" hint="這個素材是哪裡來的（例如：安麗公司 2026 新品發表）。" done="已更新來源" initial={lib.source} onClose={onClose} onSave={async (v) => (await api("PUT", `/locker/items/${it.id}`, { source: v }), reload())} />;
  if (sheet === "replace" && files) return <FileUploadSheet files={files} brands={[]} defaultBrands={[]} replace={{ id: it.id, name: it.name }} onClose={onClose} onDone={reload} />;
  // 連結的類型手動改（杜杜龍 2026-12-19）：點了就生效；改過系統就不再自動改，選「交給系統自動判斷」可以還回去。
  if (sheet === "ftype")
    return (
      <BottomSheet onClose={onClose}>
        <AppText variant="headline">這個連結屬於哪一類？</AppText>
        <AppText variant="caption" tone="muted">系統會先看連結的內容自動分類；分錯了在這裡改，改過之後系統就不再自動改。</AppText>
        <SheetScroll>
          {LINK_TYPES.map((t) => (
            <SheetRow key={t} title={FILE_TYPE_LABEL[t]} right={lib.typeBy === "manual" && lib.ftype === t ? <Icon name="checkmark" size={22} color={c.accent} /> : undefined} chevron={false} onPress={() => (onClose(), void put({ ftype: t }, `已改成「${FILE_TYPE_LABEL[t]}」`))} />
          ))}
          <SheetRow leading={<Icon name="sparkles-outline" size={22} color={c.accent} />} title="交給系統自動判斷" subtitle="社群貼文看是不是影片、Canva 用雲端瀏覽器看內容" right={lib.typeBy !== "manual" ? <Icon name="checkmark" size={22} color={c.accent} /> : undefined} chevron={false} onPress={() => (onClose(), void put({ ftype: "auto" }, "已交給系統自動判斷"))} />
        </SheetScroll>
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </BottomSheet>
    );
  if (sheet === "log") return <FileLogSheet itemId={it.id} name={it.name} rows={lib.log ?? []} onClose={onClose} />;
  if (sheet === "versions")
    return (
      <BottomSheet onClose={onClose}>
        <AppText variant="headline">版本紀錄</AppText>
        <AppText variant="caption" tone="muted">現在是第 {lib.ver} 版。換新版時，舊的會留在這裡（最多留 {FM_KEEP_VERSIONS} 版）；按「換回這一版」就會變回那時候的內容，現在這一版也會留著。</AppText>
        <SheetScroll>
          {lib.versions.length ? (
            lib.versions.map((v) => (
              <View key={v.id} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 60, borderBottomWidth: 1, borderBottomColor: c.border }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText numberOfLines={1} style={{ fontWeight: "700" }}>第 {v.ver} 版 · {sizeOf(v.bytes)}</AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>{dateOnly(v.uploadedAt)} {v.byName} 上傳</AppText>
                </View>
                {v.url ? <Pressable accessibilityRole="button" accessibilityLabel={`下載第 ${v.ver} 版`} hitSlop={8} onPress={() => openExternal(v.url!)} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><Icon name="download-outline" size={22} color={c.accent} /></Pressable> : null}
                <Button variant="secondary" label="換回這一版" disabled={busy} onPress={() => (setBusy(true), void api("POST", `/files/items/${it.id}/versions/${v.id}/restore`).then(() => (flashText(`已換回第 ${v.ver} 版的內容`), onClose(), reload()), (e: Error) => (flashText(e.message), setBusy(false))))} />
              </View>
            ))
          ) : (
            <AppText tone="muted" style={{ paddingVertical: space.md }}>這個檔案還沒有換過版本。</AppText>
          )}
        </SheetScroll>
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </BottomSheet>
    );
  return null;
}

/** 設定選單裡檔案總管專用的幾列（放在共用的「重新命名」「AI 逐字稿」之間）。 */
export function LibraryMenuRows({ lib, isLink, canUpload, open, onReplace }: { lib: Lib; isLink: boolean; canUpload: boolean; open: (s: LibSheet) => void; onReplace: () => void }) {
  const { c } = useTheme();
  const lead = (n: Parameters<typeof Icon>[0]["name"], on = true) => <Icon name={n} size={22} color={on ? c.accent : c.textMuted} />;
  return (
    <>
      <SheetRow leading={lead("pricetags-outline")} title="品牌" subtitle={lib.brands.map((b) => b.name).join("、") || "未分類"} onPress={() => open("brand")} />
      {/* 不能用的保持顯示、灰色：檔案的類型跟著副檔名。 */}
      <SheetRow leading={lead("albums-outline", isLink)} title="類型" subtitle={isLink ? typeText(lib, true) : `${FILE_TYPE_LABEL[lib.ftype]}（檔案的類型跟著副檔名，不能改）`} disabled={!isLink} onPress={() => open("ftype")} />
      <SheetRow leading={lead("chatbox-ellipses-outline")} title="備註" subtitle={lib.note || undefined} onPress={() => open("note")} />
      {/* 不能用的保持顯示、灰色：連結沒有版本。 */}
      <SheetRow leading={lead("cloud-upload-outline", !isLink && canUpload)} title="換新版" subtitle={isLink ? "連結請用「更換連結」" : canUpload ? "分享網址、留言、品牌都不變；舊版會留著" : "請用網頁版換新版"} disabled={isLink || !canUpload} onPress={onReplace} />
      <SheetRow leading={lead("time-outline", !isLink)} title="版本紀錄" subtitle={isLink ? "連結沒有版本" : `現在是第 ${lib.ver} 版`} disabled={isLink} onPress={() => open("versions")} />
      <SheetRow leading={lead("list-outline")} title="操作紀錄" subtitle="誰在什麼時候改了什麼" onPress={() => open("log")} />
    </>
  );
}

