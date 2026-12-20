import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FILE_AUD_DEFAULT, FILE_AUD_LABEL, FILE_AUD_ORDER, FM_NO_BRAND_NAME, suggestBrands, type FileAud, type FileBrand, type LockerRule } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { CustomLevelSheet } from "@/features/locker/custom-level-sheet";
import { UploadProgress } from "@/features/uploads/upload-progress";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Check, Icon, NoticeBox, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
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

/** 一排可以複選的品牌（點一下勾、再點一下取消）。 */
export function BrandChecks({ brands, value, onChange }: { brands: FileBrand[]; value: string[]; onChange: (ids: string[]) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      {brands.map((b) => {
        const on = value.includes(b.id);
        return (
          <Pressable key={b.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={b.name} onPress={() => onChange(on ? value.filter((x) => x !== b.id) : [...value, b.id])} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}>
            {on ? <Icon name="checkmark" size={16} color={c.accentText} /> : null}
            <AppText numberOfLines={1} style={{ fontWeight: on ? "800" : "500", color: on ? c.accentText : c.text }}>{b.name}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 改品牌（單一檔案＝整組換掉；多選＝加上這些品牌）。有「儲存／取消」，上一頁會攔（EditSheet）。 */
export function BrandSheet({ title, brands, initial, hint, onSave, onClose }: { title: string; brands: FileBrand[]; initial: string[]; hint?: string; onSave: (ids: string[]) => Promise<unknown>; onClose: () => void }) {
  const [ids, setIds] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = ids.length !== initial.length || ids.some((x) => !initial.includes(x));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(ids);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <AppText variant="caption" tone="muted">{hint ?? `可以複選；一個都不勾＝「${FM_NO_BRAND_NAME}」（只有管理員找得到）。`}</AppText>
      <SheetScroll>
        <BrandChecks brands={brands} value={ids} onChange={setIds} />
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
          <AppText variant="callout" tone="muted">品牌（可複選）</AppText>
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
