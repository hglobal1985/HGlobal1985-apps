import * as DocumentPicker from "expo-document-picker";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, apiUpload, classifyLink, parseHttpsUrl, type Attachment, type FileHome, type FileOfExtra, type Lesson } from "@/api/client";
import { TYPE_INFO } from "@/features/link-types";
import { FILE_NO_VIDEO, FILE_TOO_BIG } from "@/features/uploads/file-rules";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";
import { BrandIcon } from "@/ui/brand-icon";
import { IconButton } from "@/ui/icon-button";
import { PasteButton } from "@/ui/paste-button";
import { classifyFile } from "../../../../launch/src/files";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { FilePickerSheet } from "@/features/files/file-picker";
import { BrandSheet } from "@/features/files/file-sheets";
import { flashText } from "@/ui/flash-notice";

/**
 * 【教材附件模組】（杜杜龍 2026-12-10）：編輯教材面板的「附件」欄，操作比照「新增上台者」——每個附件一張卡片（右上角刪除），
 * 下方「＋新增附件（目前 N 個）」。附件可以是上傳的檔案或任何網址，跟這個教材綁定（資料表 lesson_extras）；
 * 前台「列表」在教材最後一行文字下方顯示附件類型的小圖示（點了下載或開新視窗），也同步出現在「附件」分類。
 * 面板按「儲存」時才真的新增／改名／刪除（`commitExtras`）；按取消什麼都不會變。
 */
export type ExtraDraft = {
  key: string;
  /** 已存在的附件；沒有＝新增中。 */
  id?: string;
  /** 新增中的網址（上傳檔案的放 file）。 */
  url: string;
  file?: { blob: Blob; name: string; size: number };
  /** 附件名稱：新增時選填（空白＝網址自動抓標題、檔案用檔名）。 */
  name: string;
  baseName?: string;
  type?: Attachment["type"];
  kind?: Attachment["kind"];
};

export const EXTRA_MAX = 20;
let seq = 0;
const newKey = () => `n${Date.now().toString(36)}${(seq++).toString(36)}`;

export const extrasOf = (lesson?: Lesson): ExtraDraft[] => (lesson?.extras ?? []).map((x) => ({ key: x.id, id: x.id, url: "", name: x.name, baseName: x.name, type: x.type, kind: x.kind }));

/** 新增中的附件有沒有內容（空白卡片儲存時略過）。 */
const filled = (x: ExtraDraft) => !!x.file || !!x.url.trim();

export function extrasDirty(list: ExtraDraft[], lesson?: Lesson): boolean {
  const base = lesson?.extras ?? [];
  const ids = list.filter((x) => x.id).map((x) => x.id);
  if (ids.length !== base.length) return true;
  return list.some((x) => (x.id ? x.name.trim() !== (x.baseName ?? "") : filled(x)));
}

/** 儲存前檢查：網址格式不對就擋下並說是第幾個附件。 */
export function extrasError(list: ExtraDraft[]): string | null {
  const i = list.findIndex((x) => !x.id && !x.file && x.url.trim() && !parseHttpsUrl(x.url.trim()));
  return i >= 0 ? `附件 ${i + 1} 的網址要以 https:// 開頭` : null;
}

/** 按「儲存」後依序送出：刪除拿掉的、改名、新增網址、上傳檔案（lessonId＝新增教材時剛建立的那個）。 */
export async function commitExtras(lessonId: string, list: ExtraDraft[], lesson?: Lesson): Promise<void> {
  const keep = new Set(list.filter((x) => x.id).map((x) => x.id));
  for (const x of lesson?.extras ?? []) if (!keep.has(x.id)) await api("DELETE", `/admin/lesson-extras/${x.id}`);
  for (const x of list) {
    const name = x.name.trim();
    if (x.id) {
      if (name && name !== x.baseName) await api("PATCH", `/admin/lesson-extras/${x.id}`, { name });
      continue;
    }
    if (x.file) {
      const r = await apiUpload<{ id: string }>("POST", `/admin/lessons/${lessonId}/extras-file?name=${encodeURIComponent(x.file.name)}`, x.file.blob, () => undefined);
      if (name && name !== x.file.name) await api("PATCH", `/admin/lesson-extras/${r.id}`, { name });
      continue;
    }
    const u = parseHttpsUrl(x.url.trim());
    if (u) await api("POST", `/admin/lessons/${lessonId}/extras`, { url: u.toString(), name });
  }
}

/** 面板裡的「附件」欄：卡片清單＋新增按鈕。 */
export function ExtrasEditor({ value, onChange }: { value: ExtraDraft[]; onChange: (v: ExtraDraft[]) => void }) {
  const set = (i: number, p: Partial<ExtraDraft>) => onChange(value.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <View style={{ gap: space.md }}>
      <AppText variant="caption" tone="muted">
        附件跟這個教材綁定：前台「列表」會在這個教材下方顯示附件類型的小圖示，點了直接下載（檔案）或開新視窗（網址），也會同步出現在「附件」分類。
      </AppText>
      {value.map((x, i) => (
        <ExtraBox key={x.key} n={i + 1} value={x} onChange={(p) => set(i, p)} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
      ))}
      <Button variant="secondary" icon="add" label={`新增附件（目前 ${value.length} 個）`} disabled={value.length >= EXTRA_MAX} onPress={() => onChange([...value, { key: newKey(), url: "", name: "" }])} fullWidth />
      {value.length >= EXTRA_MAX ? (
        <AppText variant="caption" tone="muted">
          每個教材最多 {EXTRA_MAX} 個附件。
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * 附件卡片的「品牌」那一行（杜杜龍 2026-12-19「附件卡片加品牌那行」）：這個附件收在課程檔案下載的哪個檔案、分到哪些品牌；
 * 點了直接在這裡跳出品牌勾選面板改（杜杜龍 2026-12-20：原本跳去檔案頁，被編輯面板蓋住、還要關掉才看得到，太麻煩）。
 * 只有能管理課程檔案下載的人看得到（其他人不顯示）；還沒收進去的灰色說明。
 */
export function BrandLine({ id, of = "extra" }: { id: string; /** extra＝附件；attachment＝教材本身的檔案（杜杜龍 2026-12-20） */ of?: "extra" | "attachment" }) {
  const { c } = useTheme();
  const [info, setInfo] = useState<FileOfExtra | null>(null);
  const [open, setOpen] = useState(false);
  const [home, setHome] = useState<FileHome | null>(null);
  useEffect(() => {
    let live = true;
    api<FileOfExtra>("GET", `/files/of-${of}/${id}`).then((r) => live && setInfo(r)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, of]);
  useEffect(() => {
    if (open && !home) api<FileHome>("GET", "/files/home").then(setHome, (e: Error) => (flashText(e.message), setOpen(false)));
  }, [open, home]);
  if (!info) return null;
  if (!info.itemId)
    return (
      <AppText variant="caption" tone="muted">
        標籤：這個{of === "extra" ? "附件" : "檔案"}還沒收進「課程檔案下載」，暫時不能貼標籤
      </AppText>
    );
  const itemId = info.itemId;
  const text = info.brands.length ? `標籤：${info.brands.join("、")}（點了修改）` : "標籤：還沒有品牌或分類（點了設定）";
  const save = async (ids: string[]) => {
    await api("PUT", `/locker/items/${itemId}`, { brands: ids });
    const names = new Map((home?.brands ?? []).map((b) => [b.id, b.name]));
    setInfo({ itemId, brandIds: ids, brands: ids.map((x) => names.get(x) ?? "").filter(Boolean) });
    flashText("已更新標籤");
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={() => setOpen(true)} style={{ minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: space.xs }}>
        <Icon name="pricetag-outline" size={20} color={info.brands.length ? c.accent : c.textMuted} />
        <AppText variant="callout" style={{ flex: 1, color: c.accent, fontWeight: "600" }} numberOfLines={2}>
          {text}
        </AppText>
      </Pressable>
      {open && home ? <BrandSheet title="這個檔案貼哪些標籤？" sourceItem={info.itemId} brands={home.brands} initial={info.brandIds ?? []} onClose={() => setOpen(false)} onSave={save} /> : null}
    </>
  );
}

function TypeLine({ t, text }: { t?: Attachment["type"]; text: string }) {
  const info = t ? TYPE_INFO[t] : null;
  const { c } = useTheme();
  return (
    <View style={styles.typeRow}>
      {t && info ? <BrandIcon type={t} fallback={info.icon as never} size={28} official /> : <Icon name="attach-outline" size={28} color={c.textMuted} />}
      <AppText variant="body" style={{ flex: 1 }} numberOfLines={2}>
        {text}
      </AppText>
    </View>
  );
}

/** 一個附件的卡片：已存在的＝類型＋可改名稱；新增中的＝貼網址或選檔案，名稱選填。 */
function ExtraBox({ n, value, onChange, onRemove }: { n: number; value: ExtraDraft; onChange: (p: Partial<ExtraDraft>) => void; onRemove: () => void }) {
  const { c } = useTheme();
  const { config } = useUiConfig();
  const maxMb = config.app.fileMaxMb;
  const [err, setErr] = useState<string | null>(null);
  const [library, setLibrary] = useState(false);
  const input = [styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }];
  const parsed = value.url.trim() ? parseHttpsUrl(value.url.trim()) : null;
  const linkType = parsed ? classifyLink(parsed) : undefined;
  // 貼上／輸入網址後（停 0.6 秒）立刻讀網頁標題，直接填進「名稱」（杜杜龍 2026-12-13）；自己改過名稱就不蓋掉。
  const [titleState, setTitleState] = useState<"idle" | "loading" | "none">("idle");
  const lastAuto = useRef("");
  const nameRef = useRef(value.name);
  nameRef.current = value.name;
  const href = !value.id && parsed ? parsed.toString() : "";
  useEffect(() => {
    if (!href) return setTitleState("idle");
    let alive = true;
    setTitleState("loading");
    const t = setTimeout(() => {
      api<{ title: string | null; defaultTitle: string }>("GET", `/admin/link-title?url=${encodeURIComponent(href)}`)
        .then((r) => {
          if (!alive) return;
          const name = (r.title ?? r.defaultTitle ?? "").trim().slice(0, 80);
          const cur = nameRef.current;
          if (name && (!cur.trim() || cur === lastAuto.current)) {
            lastAuto.current = name;
            onChange({ name });
          }
          setTitleState(r.title ? "idle" : "none");
        })
        .catch(() => alive && setTitleState("none"));
    }, 600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [href]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async () => {
    setErr(null);
    const r = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
    const a = r.canceled ? null : r.assets?.[0];
    if (!a) return;
    const k = classifyFile(a.name);
    if (k === "video") return setErr(FILE_NO_VIDEO);
    if (!k) return setErr("這種檔案格式不支援。可上傳圖片、PDF、Word、PowerPoint、Excel、文字檔；其他格式請上傳到雲端空間後貼網址");
    try {
      const blob: Blob = a.file ?? (await (await fetch(a.uri)).blob());
      if (blob.size > maxMb * 1024 * 1024) return setErr(FILE_TOO_BIG(maxMb));
      onChange({ file: { blob, name: a.name, size: blob.size }, type: k.type, url: "" });
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <View style={[styles.box, { borderColor: c.accent, backgroundColor: c.surfaceMuted }]}>
      <View style={styles.head}>
        <AppText variant="callout" style={{ flex: 1, fontWeight: "700" }}>
          {`附件 ${n}`}
        </AppText>
        <IconButton icon="trash-outline" label={`刪除附件 ${n}`} onPress={onRemove} danger />
      </View>
      {value.id ? (
        <>
          <BrandLine id={value.id} />
          <TypeLine t={value.type} text={`${value.type ? TYPE_INFO[value.type].label : "附件"}・${value.kind === "file" ? "點了下載" : "點了開新視窗"}`} />
        </>
      ) : value.file ? (
        <>
          <TypeLine t={value.type} text={`${value.file.name}（${(value.file.size / 1024 ** 2).toFixed(1)} MB）`} />
          <View style={{ alignSelf: "flex-start" }}>
            <Button variant="secondary" icon="swap-horizontal-outline" label="換一個檔案" onPress={() => void pick()} />
          </View>
        </>
      ) : (
        <>
          <View style={{ gap: space.xs }}>
            <AppText variant="callout" tone="muted">
              網址
            </AppText>
            <View style={styles.urlRow}>
              <TextInput {...NO_AUTOFILL} value={value.url} onChangeText={(v) => onChange({ url: v })} placeholder="https://…" placeholderTextColor={c.textMuted} autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel={`附件 ${n} 網址`} style={[...input, { flex: 1, minWidth: 0 }]} />
              <PasteButton label={`貼上附件 ${n} 網址`} onPaste={(t) => (setErr(null), onChange({ url: t }))} />
            </View>
            {value.url.trim() && !parsed ? (
              <AppText variant="caption" tone="danger">
                網址要以 https:// 開頭
              </AppText>
            ) : parsed ? (
              <TypeLine t={linkType} text={`${linkType ? TYPE_INFO[linkType].label : "網頁"}・點了開新視窗`} />
            ) : null}
          </View>
          {value.url.trim() ? null : (
            <>
              <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
                或
              </AppText>
              {/* 從檔案總管挑（杜杜龍 2026-12-19）：不再存一份，附件＝那個檔案的連結。 */}
              <Button variant="secondary" icon="folder-open-outline" label="從「課程檔案下載」挑選" onPress={() => setLibrary(true)} fullWidth />
              <Button variant="secondary" icon="cloud-upload-outline" label="選擇檔案上傳" onPress={() => void pick()} fullWidth />
              <AppText variant="caption" tone="muted">
                圖片、PDF、Word、PowerPoint、Excel、文字檔（不能是影片，單檔最大 {maxMb}MB）；前台點了直接下載。
              </AppText>
            </>
          )}
        </>
      )}
      {library ? <FilePickerSheet onClose={() => setLibrary(false)} onPick={(f) => (setErr(null), onChange({ url: f.url, name: f.name }))} /> : null}
      {err ? (
        <AppText variant="caption" tone="danger">
          {err}
        </AppText>
      ) : null}
      <View style={{ gap: space.xs }}>
        <AppText variant="callout" tone="muted">
          {value.id ? "名稱" : "名稱（選填）"}
        </AppText>
        <TextInput {...NO_AUTOFILL}
          value={value.name}
          onChangeText={(v) => onChange({ name: v })}
          placeholder={value.id ? "附件名稱" : value.file ? "空白＝用檔名" : "貼上網址後自動填入網頁標題"}
          placeholderTextColor={c.textMuted}
          accessibilityLabel={`附件 ${n} 名稱`}
          maxLength={80}
          style={[...input, { minWidth: 0 }]}
        />
        {titleState === "loading" ? (
          <AppText variant="caption" tone="muted">
            正在讀取網頁標題…
          </AppText>
        ) : titleState === "none" && !value.name.trim() ? (
          <AppText variant="caption" tone="muted">
            讀不到這個網頁的標題，請自己填名稱（空白會用網址）。
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, borderRadius: radius.lg, padding: space.md, gap: space.md },
  head: { flexDirection: "row", alignItems: "center" },
  typeRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
  urlRow: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});
