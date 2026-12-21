import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api, FILE_AUD_DEFAULT, FILE_AUD_LABEL, FILE_AUD_ORDER, FM_NO_BRAND_NAME, suggestBrands, type FileAud, type FileBrand, type LockerRule } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { CustomLevelSheet } from "@/features/locker/custom-level-sheet";
import { UploadProgress } from "@/features/uploads/upload-progress";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Check, Icon, NoticeBox, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { SuggestField, SuggestList } from "@/features/admin/suggest-input";
import { isSuperAdmin } from "@/lib/roles";
import { tagsChanged } from "@/ui/tag-line";
import { useSession } from "@/state/session";
import { uploadLibraryFiles, uploadSummary, type FileUploadStep } from "./file-upload";

/** 檔案總管的面板（杜杜龍 2026-12-19）：誰看得到、選品牌、上傳前設定。 */
export type IonName = React.ComponentProps<typeof Ionicons>["name"];
export const audIcon = (a: FileAud): IonName => FILE_AUD_LABEL[a].icon as IonName;
export const audTitle = (a: FileAud): string => FILE_AUD_LABEL[a].title;

/** 誰看得到（五種）；「自訂」再開一個面板選獎銜、中心、會員（和 LINE 雲頻道同一個面板）。 */
export function AudSheet({ title, value, ruleFrom, onPick, onClose }: { title: string; value?: FileAud; /** 目前是「自訂」時去哪裡讀已存的條件（"item=編號"）。 */ ruleFrom?: string; onPick: (a: FileAud, rule?: LockerRule) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [custom, setCustom] = useState(false);
  if (custom) return <CustomLevelSheet title={`${title}：自訂`} loadFrom={value === "custom" ? ruleFrom : undefined} onClose={onClose} onSave={(rule) => onPick("custom", rule)} />;
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>{title}</AppText>
      {FILE_AUD_ORDER.map((a) => (
        <SheetRow key={a} leading={<Icon name={audIcon(a) as never} size={22} color={c.accent} />} title={`${a === value ? "✓ " : ""}${audTitle(a)}${a === FILE_AUD_DEFAULT ? "（預設）" : ""}`} subtitle={FILE_AUD_LABEL[a].sub} chevron={false} onPress={() => (a === "custom" ? setCustom(true) : (onClose(), a !== value && onPick(a)))} />
      ))}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 標籤的種類文字（杜杜龍 2026-12-20：標籤＝品牌＋分類兩大類）。 */
export const tagKind = (b: FileBrand) => (b.kind === "cat" ? "分類" : "品牌");

/**
 * 選標籤（杜杜龍 2026-12-20：標籤太多，改成手動輸入＋自動出現關聯詞，和會員資料「職稱」同一套 SuggestField／SuggestList）。
 * 標籤＝品牌＋分類（分類照課程的分類詞庫自動同步）；已選的排在上面，點 ✕ 拿掉；游標進輸入框、還沒打字時列出全部。
 * 函式名稱沿用 BrandChecks（上傳、改品牌、附件的品牌行都用它，改一次全部一起變）。
 */
export function BrandChecks({ brands: base, value, onChange, source, sourceItem }: { brands: FileBrand[]; value: string[]; onChange: (ids: string[]) => void; /** 教材來源（檔案名稱）：申請新增標籤時一起送給超級管理員看（杜杜龍 2026-12-21）。 */ source?: string; /** 教材來源的檔案編號（後端查檔名）。 */ sourceItem?: string | null }) {
  const { c } = useTheme();
  const { member } = useSession();
  const sup = isSuperAdmin(member);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  // 剛在這裡新增的標籤（還沒重新讀清單前也要能選、能顯示）。
  const [added, setAdded] = useState<FileBrand[]>([]);
  const brands = [...base, ...added.filter((a) => !base.some((b) => b.id === a.id))];
  /** 超級管理員：直接新增並選上；其他管理員：送出申請，通知超級管理員審核（杜杜龍 2026-12-21）。 */
  const create = async (kind: "brand" | "cat") => {
    const name = q.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      if (sup) {
        const t = await api<{ id: string; name: string }>("POST", "/file-tags", { kind, name });
        setAdded((x) => [...x, { id: t.id, name: t.name, kind: kind === "cat" ? "cat" : null } as FileBrand]);
        if (!value.includes(t.id)) onChange([...value, t.id]);
        flashText(`已新增${kind === "cat" ? "分類" : "品牌"}「${t.name}」`);
      } else {
        const r = await api<{ already?: boolean }>("POST", "/file-tag-requests", { kind, name, source: source ?? "", item: sourceItem ?? "" });
        flashText(r.already ? "這個標籤已經有人申請了，等超級管理員審核" : "已送出申請，超級管理員審核後會通知你");
      }
      setQ("");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const byId = new Map(brands.map((b) => [b.id, b]));
  const label = (b: FileBrand) => `${b.name}（${tagKind(b)}）`;
  const key = q.trim().toLowerCase();
  const left = brands.filter((b) => !value.includes(b.id) && (!key || b.name.toLowerCase().includes(key)));
  const list = focus || key ? left.slice(0, 50).map(label) : [];
  const pick = (text: string) => {
    const b = brands.find((x) => label(x) === text);
    if (b) onChange([...value, b.id]);
    setQ("");
  };
  return (
    <View style={{ gap: space.sm }}>
      {value.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {value.map((id) => {
            const b = byId.get(id);
            if (!b) return null;
            const cat = b.kind === "cat";
            return (
              <Pressable key={id} accessibilityRole="button" accessibilityLabel={`拿掉${tagKind(b)} ${b.name}`} onPress={() => onChange(value.filter((x) => x !== id))} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: c.accent, backgroundColor: cat ? c.surface : c.accentSoft }}>
                <Icon name={cat ? "folder-outline" : "pricetag-outline"} size={16} color={c.accentText} />
                <AppText numberOfLines={1} style={{ fontWeight: "800", color: c.accentText }}>{b.name}</AppText>
                <Icon name="close" size={16} color={c.accentText} />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <AppText variant="caption" tone="muted">還沒有標籤。</AppText>
      )}
      <SuggestField value={q} onChange={setQ} onFocusChange={setFocus} accessibilityLabel="輸入品牌或分類" placeholder="輸入品牌或分類，例如：雅姿、培訓" maxLength={40} />
      <SuggestList list={list} q={q} onPick={pick} />
      {key && !brands.some((b) => b.name.toLowerCase() === key) ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="caption" tone="muted">{left.length ? `沒有剛好叫「${q.trim()}」的標籤。` : `找不到「${q.trim()}」。`}{sup ? "要新增嗎？" : "可以申請新增，超級管理員審核後就能用。"}</AppText>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}><Button label={`${sup ? "新增" : "申請"}品牌`} onPress={() => void create("brand")} disabled={busy} fullWidth /></View>
            <View style={{ flex: 1 }}><Button label={`${sup ? "新增" : "申請"}分類`} onPress={() => void create("cat")} disabled={busy} fullWidth /></View>
          </View>
        </View>
      ) : null}
      {/* 展開看所有標籤（杜杜龍 2026-12-21）：點一下就加上。 */}
      <Pressable accessibilityRole="button" onPress={() => setAll((v) => !v)} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name={all ? "chevron-up" : "chevron-down"} size={18} color={c.accentText} />
        <AppText style={{ fontWeight: "800", color: c.accentText }}>{all ? "收起全部標籤" : `展開全部標籤（${brands.length}）`}</AppText>
      </Pressable>
      {all ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {brands.map((b) => {
            const on = value.includes(b.id);
            return (
              <Pressable key={b.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${on ? "拿掉" : "加上"}${tagKind(b)} ${b.name}`} onPress={() => onChange(on ? value.filter((x) => x !== b.id) : [...value, b.id])} style={{ minHeight: 36, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}>
                <Icon name={b.kind === "cat" ? "folder-outline" : "pricetag-outline"} size={14} color={on ? c.accentText : c.textMuted} />
                <AppText variant="caption" numberOfLines={1} style={{ fontWeight: on ? "800" : "600", color: on ? c.accentText : c.text }}>{b.name}</AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** 改品牌（單一檔案＝整組換掉；多選＝加上這些品牌）。有「儲存／取消」，上一頁會攔（EditSheet）。 */
export function BrandSheet({ title, brands, initial, hint, onSave, onClose, source, sourceItem }: { sourceItem?: string | null; title: string; brands: FileBrand[]; initial: string[]; hint?: string; /** 教材來源（申請新增標籤用）。 */ source?: string; onSave: (ids: string[]) => Promise<unknown>; onClose: () => void }) {
  const [ids, setIds] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = ids.length !== initial.length || ids.some((x) => !initial.includes(x));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(ids);
      tagsChanged();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <AppText variant="caption" tone="muted">{hint ?? `品牌、分類都可以複選；打一個字就會出現關聯詞。一個都沒有＝「${FM_NO_BRAND_NAME}」（只有管理員找得到）。`}</AppText>
      <SheetScroll>
        <BrandChecks brands={brands} value={ids} onChange={setIds} source={source} sourceItem={sourceItem} />
      </SheetScroll>
    </EditSheet>
  );
}

/**
 * 上傳前的設定：這批檔案屬於哪些品牌、誰看得到 → 開始上傳（顯示比對、上傳、核對的進度，可以取消）。
 * replace＝換新版（不問品牌與權限，沿用原本的）。
 */
export function FileUploadSheet({ files, brands, defaultBrands, replace, folder, onClose, onDone }: { files: File[]; brands: FileBrand[]; defaultBrands: string[]; replace?: { id: string; name: string }; /** 上傳到這個資料夾：誰看得到預設跟資料夾一樣。 */ folder?: { id: string; aud: FileAud; rule?: LockerRule | null }; onClose: () => void; onDone: (ids: string[]) => void }) {
  const { c } = useTheme();
  const [ids, setIds] = useState(defaultBrands);
  // 第七批：檔名裡有品牌名稱的，那個檔案自動加上那個品牌（每個檔案各看各的檔名；可以關掉）。換新版不動品牌。
  const [auto, setAuto] = useState(true);
  const [hints] = useState(() => (replace ? [] : files.map((f) => ({ file: f.name, names: suggestBrands(brands, f.name).map((x) => brands.find((b) => b.id === x)?.name ?? "").filter(Boolean) })).filter((h) => h.names.length)));
  const [aud, setAud] = useState<{ a: FileAud; rule?: LockerRule }>(folder ? { a: folder.aud, rule: folder.rule ?? undefined } : { a: FILE_AUD_DEFAULT });
  const [pickAud, setPickAud] = useState(false);
  const [step, setStep] = useState<FileUploadStep | null>(null);
  const [ctl, setCtl] = useState<AbortController | null>(null);
  const start = async () => {
    const ac = new AbortController();
    setCtl(ac);
    setStep({ label: "準備中…", pct: null });
    const r = await uploadLibraryFiles(replace ? files.slice(0, 1) : files, { brands: ids, aud: aud.a, rule: aud.rule, replace: replace?.id, folder: folder?.id, ...(auto && hints.length ? { autoBrands: brands } : {}) }, setStep, ac.signal);
    setCtl(null);
    if (ac.signal.aborted) return flashText("已取消上傳（已經傳完的部分會保留，下次選同一個檔案會接著傳）"), onClose();
    flashText(uploadSummary(r, !!replace));
    onDone(r.ids);
    onClose();
  };
  if (pickAud) return <AudSheet title="這批檔案誰看得到？" value={aud.a} onClose={() => setPickAud(false)} onPick={(a, rule) => (setAud({ a, rule }), setPickAud(false))} />;
  const total = files.reduce((n, f) => n + f.size, 0);
  const busy = !!ctl;
  return (
    <BottomSheet onClose={busy ? () => flashText("上傳中；要中斷請按「取消上傳」") : onClose}>
      <AppText variant="headline" numberOfLines={2}>{replace ? `「${replace.name}」換新版` : `上傳 ${files.length} 個檔案`}</AppText>
      <AppText variant="caption" tone="muted" numberOfLines={2}>{files.slice(0, 3).map((f) => f.name).join("、")}{files.length > 3 ? `…等` : ""}（共 {total >= 1024 ** 3 ? `${(total / 1024 ** 3).toFixed(2)} GB` : `${(total / 1024 ** 2).toFixed(1)} MB`}）</AppText>
      {replace ? (
        <NoticeBox text="編號、分享網址、留言、讚、逐字稿、品牌、誰看得到都不變；現在這一版會留在「版本紀錄」，可以隨時換回來。" />
      ) : busy ? null : (
        <>
          <AppText variant="callout" tone="muted">標籤：品牌、分類（可複選）</AppText>
          <SheetScroll>
            <BrandChecks brands={brands} value={ids} onChange={setIds} />
          </SheetScroll>
          <SheetRow leading={<Icon name={audIcon(aud.a) as never} size={22} color={c.accent} />} title={`誰看得到：${audTitle(aud.a)}`} subtitle={FILE_AUD_LABEL[aud.a].sub} onPress={() => setPickAud(true)} />
          {/* 不能用的保持顯示、灰色：檔名裡都沒有品牌名稱時這一格是灰的。 */}
          <Check label="照檔名自動加上品牌" value={auto && hints.length > 0} disabled={!hints.length} onChange={setAuto} />
          <AppText variant="caption" tone="muted" numberOfLines={3}>{hints.length ? hints.slice(0, 3).map((h) => `${h.file} → ${h.names.join("、")}`).join("；") + (hints.length > 3 ? `…等 ${hints.length} 個` : "") : "這批檔案的檔名裡沒有品牌名稱。"}</AppText>
          <AppText variant="caption" tone="muted">已經在課程檔案下載裡的檔案不會重複儲存（只會把上面勾的品牌加上去）。</AppText>
        </>
      )}
      {step ? <UploadProgress label={step.label} pct={step.pct} /> : null}
      {busy ? <Button variant="cancel" label="取消上傳" onPress={() => ctl?.abort()} fullWidth /> : (
        <View style={{ flexDirection: "row", gap: space.md }}>
          <View style={{ flex: 1 }}><Button variant="cancel" label="關閉" onPress={onClose} fullWidth /></View>
          <View style={{ flex: 1 }}><Button label={replace ? "開始換新版" : "開始上傳"} icon="cloud-upload-outline" onPress={() => void start()} fullWidth /></View>
        </View>
      )}
    </BottomSheet>
  );
}
