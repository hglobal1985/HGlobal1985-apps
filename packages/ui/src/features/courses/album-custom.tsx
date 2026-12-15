import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import { Pressable, TextInput } from "react-native";
import { api, type AlbumFolder } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { AppText } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { Sheet } from "./album-admin";
import { useAlbumInk } from "./album-ink";
import { NO_AUTOFILL } from "@/lib/no-autofill";

const UI_ONLY = { uiOnly: true } as object;
const UI_ONLY_TEXT = { dataSet: { uiOnly: "" } } as object;

/** 自建相簿名稱上限（和伺服器 CUSTOM_ALBUM_NAME_MAX 相同）。 */
export const CUSTOM_ALBUM_NAME_MAX = 30;

/**
 * 自建相簿的面板【共用模組】（杜杜龍 2026-12-09「新增相簿」）：新增（在目前畫面）、相簿選項（重新命名、刪除空相簿）。
 * 疊在相簿畫面上（`album-admin` 的 `Sheet`，上方返回鍵＝關閉）；名稱打到一半按關閉或返回，先問「放棄／繼續編輯」，不會靜默丟掉。
 * new.parent＝新相簿要放的位置：''＝相簿首頁、group:類別代碼、或資料夾 id（含 album:編號）。
 */
export type CustomAlbumSheetState = null | { t: "new"; parent: string; where: string } | { t: "menu"; folder: AlbumFolder; empty: boolean } | { t: "rename"; folder: AlbumFolder };

export function CustomAlbumSheet({ sheet, setSheet, onChanged, onDeleted }: { sheet: CustomAlbumSheetState; setSheet: (s: CustomAlbumSheetState) => void; onChanged: () => void; onDeleted: () => void }) {
  if (!sheet) return null;
  // 選項 → 重新命名在同一個面板裡切換（key 不變、面板不重建），瀏覽紀錄才不會對不上（見 album-admin 的 SheetBrowserBack）。
  return <Body key={sheet.t === "new" ? `new${sheet.parent}` : `album${sheet.folder.id}`} first={sheet} setSheet={setSheet} onChanged={onChanged} onDeleted={onDeleted} />;
}

function Body({ first, setSheet, onChanged, onDeleted }: { first: NonNullable<CustomAlbumSheetState>; setSheet: (s: CustomAlbumSheetState) => void; onChanged: () => void; onDeleted: () => void }) {
  const { c } = useTheme();
  const ink = useAlbumInk();
  const [sheet, setStep] = useState<NonNullable<CustomAlbumSheetState>>(first);
  const [start, setStart] = useState(sheet.t === "rename" ? sheet.folder.title : "");
  const [name, setName] = useState(start);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"discard" | "delete" | null>(null);
  const dirty = (sheet.t === "new" || sheet.t === "rename") && name.trim() !== start.trim();
  const close = () => setSheet(null);
  const tryClose = () => (dirty && !busy ? setAsk("discard") : close());
  const rowStyle = ink.themed ? { backgroundColor: ink.card, borderWidth: 1, borderColor: c.border } : { backgroundColor: ink.card };
  const row = (label: string, onPress: () => void, o: { danger?: boolean; icon?: string; disabled?: boolean } = {}) => (
    <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled: !!o.disabled }} disabled={o.disabled} onPress={onPress} style={[{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderRadius: 10, paddingHorizontal: 14, opacity: o.disabled ? 0.5 : 1 }, rowStyle]}>
      <Ionicons name={(o.icon ?? "albums-outline") as never} size={20} color={o.danger ? ink.danger : ink.text} {...UI_ONLY} />
      <AppText numberOfLines={2} {...UI_ONLY_TEXT} style={{ flex: 1, color: o.danger ? ink.danger : ink.text, fontSize: 16, fontWeight: "700" }}>{label}</AppText>
    </Pressable>
  );
  const run = async (fn: () => Promise<unknown>, msg: string, after: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      flashText(msg);
      after();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  let title = "";
  let body: ReactNode;
  if (ask === "discard") {
    title = sheet.t === "new" ? "新增相簿" : "重新命名";
    body = (
      <>
        <AppText {...UI_ONLY_TEXT} style={{ color: ink.muted, fontSize: 15 }}>剛剛輸入的相簿名稱還沒儲存，要放棄嗎？</AppText>
        {row("繼續編輯", () => setAsk(null), { icon: "create-outline" })}
        {row("放棄，不儲存", close, { danger: true, icon: "close-circle-outline" })}
      </>
    );
  } else if (sheet.t === "new" || sheet.t === "rename") {
    title = sheet.t === "new" ? "新增相簿" : "重新命名";
    const go = () => {
      const v = name.trim().replace(/\s+/g, " ");
      if (!v) return setErr("請輸入相簿名稱");
      if (sheet.t === "rename") return void run(() => api("PUT", `/admin/custom-albums/${sheet.folder.id.replace(/^album:/, "")}`, { name: v }), `已改名為「${v}」`, () => (onChanged(), close()));
      void run(() => api("POST", "/admin/custom-albums", { parent: sheet.parent, name: v }), `已新增相簿「${v}」`, () => (onChanged(), close()));
    };
    body = (
      <>
        {sheet.t === "new" ? <AppText {...UI_ONLY_TEXT} style={{ color: ink.muted, fontSize: 14 }}>{`新增在「${sheet.where}」`}</AppText> : null}
        <TextInput {...NO_AUTOFILL}
          value={name}
          onChangeText={(t) => (setName(t), setErr(""))}
          maxLength={CUSTOM_ALBUM_NAME_MAX}
          placeholder={`相簿名稱（最多 ${CUSTOM_ALBUM_NAME_MAX} 字）`}
          placeholderTextColor={ink.muted}
          accessibilityLabel="相簿名稱"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={go}
          style={{ minHeight: 52, borderRadius: 10, paddingHorizontal: 12, fontSize: 17, color: ink.text, backgroundColor: ink.field, borderWidth: 1, borderColor: ink.fieldBorder }}
        />
        {err ? <AppText {...UI_ONLY_TEXT} style={{ color: ink.danger, fontSize: 14 }}>{err}</AppText> : null}
        {row(busy ? "處理中…" : sheet.t === "new" ? "建立相簿" : "儲存", go, { icon: "checkmark-circle-outline", disabled: busy })}
      </>
    );
  } else {
    const f = sheet.folder;
    title = f.title;
    const del = () => run(() => api("DELETE", `/admin/custom-albums/${f.id.replace(/^album:/, "")}`), `已刪除相簿「${f.title}」`, () => (close(), onDeleted()));
    body =
      ask === "delete" ? (
        <>
          <AppText {...UI_ONLY_TEXT} style={{ color: ink.muted, fontSize: 15 }}>{`刪除空相簿「${f.title}」？`}</AppText>
          {err ? <AppText {...UI_ONLY_TEXT} style={{ color: ink.danger, fontSize: 14 }}>{err}</AppText> : null}
          {row("確定刪除相簿", () => void del(), { danger: true, icon: "trash-outline", disabled: busy })}
          {row("取消", () => setAsk(null), { icon: "close-outline" })}
        </>
      ) : (
        <>
          {row("重新命名", () => (setStep({ t: "rename", folder: f }), setStart(f.title), setName(f.title), setErr("")), { icon: "create-outline" })}
          {/* 只能刪空的相簿（沒有照片、也沒有下一層相簿），照片不會被一起刪掉 */}
          {row(sheet.empty ? "刪除相簿" : "刪除相簿（請先刪除裡面的照片與下一層相簿）", () => setAsk("delete"), { danger: true, icon: "trash-outline", disabled: !sheet.empty })}
        </>
      );
  }
  return <Sheet title={title} onClose={tryClose}>{body}</Sheet>;
}
