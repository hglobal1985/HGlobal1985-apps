import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, resolveUrl, type SharerPhoto, type SharerPhotoItem } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Icon, type IconName } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { EdmCropper } from "./edm-cropper.web";
import { CoverLibraryPicker, deleteUnusedCover, type PickedCover } from "./cover-library.web";
import { cropCompress, loadImage, loadImageUrl, originalBlob, type Rect } from "@/features/admin/image-tools";

const FILE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

/** 置中、盡量大的正方形裁切框。 */
export function squareRect(img: HTMLImageElement): Rect {
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  return { x: Math.round((img.naturalWidth - s) / 2), y: Math.round((img.naturalHeight - s) / 2), w: Math.round(s), h: Math.round(s) };
}

/**
 * 人物封面照的正方形裁切面板（杜杜龍 2026-12-04 音檔封面；2026-12-07 抽成共用：音檔教材封面與「分享者與會員綁定」的人物照用同一個）。
 * 拖曳框內移動位置、拖四個角調整大小；下面是圓形預覽。按「儲存」把裁切範圍交給 onSave（上傳由呼叫端負責）。
 */
export function PersonPhotoCropSheet({ title, img, crop, busy, onChange, onCancel, onSave }: { title: string; img: HTMLImageElement; crop: Rect; busy: boolean; onChange: (r: Rect) => void; onCancel: () => void; onSave: () => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    const t = setTimeout(() => {
      cropCompress(img, crop, 480, 0.75)
        .then((b) => !dead && setPreview(URL.createObjectURL(b)))
        .catch(() => undefined); // 預覽失敗不影響儲存
    }, 200);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [img, crop]);
  return (
    <BottomSheet onClose={() => !busy && onCancel()}>
      <AppText variant="headline">{title}</AppText>
      {/* 說明小字與「縮小框／放大框」按鈕已移除（杜杜龍 2026-12-10）：拖框內移動、拖四個角調整大小。 */}
      <View style={{ maxHeight: 420, overflow: "scroll" as never }}>
        <EdmCropper src={img.src} imgW={img.naturalWidth} imgH={img.naturalHeight} aspect={1} value={crop} onChange={onChange} noZoom />
      </View>
      <View style={styles.preview}>{preview ? <img src={preview} alt="封面預覽" style={{ width: 120, aspectRatio: "1 / 1", borderRadius: "50%" }} /> : null}</View>
      <View style={styles.buttons}>
        {/* 比照共用編輯面板 EditSheet 的按鈕列（杜杜龍 2026-12-10）：取消在左、儲存在右，各占一半寬。 */}
        <View style={{ flex: 1 }}>
          <Button variant="cancel" label="取消" fullWidth disabled={busy} onPress={onCancel} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="儲存" icon="save-outline" fullWidth loading={busy} disabled={busy} onPress={onSave} />
        </View>
      </View>
    </BottomSheet>
  );
}

type Job = { img: HTMLImageElement; crop: Rect; /** 要改哪一張正式人物照（沒有＝新增一張）。 */ id?: string; /** 這張就是已存的原始照片：儲存時只更新裁切範圍，不重傳。 */ reuse?: boolean; consumeKey?: string };

/**
 * 分享者的人物封面照（杜杜龍 2026-12-07，「分享者與會員綁定」設定頁）：上傳、從「人物封面照」挑一張、重新調整裁切、移除。
 * **同一人可以有多張**（杜杜龍 2026-12-07）：上傳／挑選＝新增一張；每張可各自重新裁切或移除；前台每次顯示隨機挑一張。
 * 存成這位分享者的正式人物照：課程頁「人物」名片、「認識他」頁、沒有自己封面的音檔教材都會用它。
 */
export function PersonPhotoEditor({ name, photo, onChanged, library = true, quiet = false }: { name: string; photo: SharerPhoto | null; onChanged: () => void; /** false＝不顯示「從人物封面照選」（分享者本人沒有封面庫權限）。 */ library?: boolean; /** true＝不顯示說明小字（「我 › 上台」，杜杜龍 2026-12-10）。 */ quiet?: boolean }) {
  const { config } = useUiConfig();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const q = `name=${encodeURIComponent(name)}`;
  const items = photo?.items ?? [];
  const start = (img: HTMLImageElement, extra?: Partial<Job>) => setJob({ img, crop: squareRect(img), ...extra });
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      start(await loadImage(file));
    } catch (err) {
      flashText((err as Error).message);
    }
  };
  const save = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const r = job.crop;
      const idq = job.id ? `&id=${encodeURIComponent(job.id)}` : "";
      const res = await api<{ id: string }>("PUT", `/admin/sharers/photo?${q}${idq}&part=original&crop=${r.x},${r.y},${r.w},${r.h}`, job.reuse ? new Blob([]) : await originalBlob(job.img));
      await api("PUT", `/admin/sharers/photo?${q}&id=${encodeURIComponent(res.id)}&part=cover`, await cropCompress(job.img, r, config.app.imageMaxSide, config.app.imageQuality / 100));
      await deleteUnusedCover(job.consumeKey);
      setJob(null);
      flashText(job.id ? "已更新人物封面照" : "已新增人物封面照");
      onChanged();
    } catch (err) {
      flashText((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (item: SharerPhotoItem, n: number) => {
    const last = items.length === 1;
    if (!(await confirmSheet({ title: `移除第 ${n} 張人物封面照？`, message: last ? `這是「${name}」唯一的人物封面照；移除後改用他最近一堂音檔的封面（沒有就用會員頭像）。` : `移除後，「${name}」還有 ${items.length - 1} 張人物封面照會輪流隨機顯示。`, confirmLabel: "移除", cancelLabel: "先不要", danger: true }))) return;
    setBusy(true);
    try {
      await api("DELETE", `/admin/sharers/photo?${q}&id=${encodeURIComponent(item.id!)}`);
      onChanged();
    } catch (err) {
      flashText((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const recrop = (item: SharerPhotoItem) =>
    void loadImageUrl(resolveUrl((item.photoUrl ?? item.url)!))
      .then((img) => (item.official && item.id && item.photoUrl ? start(img, { id: item.id, crop: item.photoCrop ?? squareRect(img), reuse: true }) : start(img, item.photoCrop ? { crop: item.photoCrop } : undefined)))
      .catch((e: Error) => flashText(e.message));
  return (
    <View style={styles.wrap}>
      {/* 「再新增一張」放在照片最上面（杜杜龍 2026-12-10）。 */}
      <View style={[styles.buttons, quiet && { flexDirection: "column", flexWrap: "nowrap" }]}>
        <Button variant="secondary" label={items.length ? "再新增一張" : "上傳照片"} icon="image-outline" fullWidth={quiet} disabled={busy} onPress={() => input.current?.click()} />
        {library ? <CoverLibraryPicker only="person" label="從人物封面照選" disabled={busy} onPick={({ img, consumeKey }: PickedCover) => start(img, { consumeKey })} /> : null}
        {photo && !items.length ? <Button variant="secondary" label="用這張調整裁切" icon="crop-outline" disabled={busy} onPress={() => recrop(photo)} /> : null}
      </View>
      {items.length ? (
        <>
          {quiet ? null : <AppText variant="caption" tone="muted">{items.length > 1 ? `共 ${items.length} 張，每次顯示時隨機挑一張。` : "可以再新增幾張，每次顯示時會隨機挑一張。"}</AppText>}
          {/* 一列三張（杜杜龍 2026-12-10）：圓形照片在上，下方兩顆小的「裁切」「移除」圖示按鈕（不顯示「第 N 張」與按鈕文字）。 */}
          <View style={styles.grid}>
            {items.map((it, i) => (
              <View key={it.id ?? i} style={styles.tile}>
                <PersonAvatar url={it.url} size={64} name={name} />
                <View style={styles.tileBtns}>
                  <IconBtn icon="crop-outline" a11y={`裁切第 ${i + 1} 張`} disabled={busy} onPress={() => recrop(it)} />
                  <IconBtn icon="trash-outline" a11y={`移除第 ${i + 1} 張`} danger disabled={busy} onPress={() => void remove(it, i + 1)} />
                </View>
              </View>
            ))}
          </View>
        </>
      ) : (
        <View style={styles.row}>
          <PersonAvatar url={photo?.url ?? null} size={72} name={name} />
          {quiet ? <View style={{ flex: 1 }} /> : <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
            {photo ? "目前用他最近一堂音檔的封面；在這裡上傳就會改用新的（可以放好幾張，每次隨機顯示一張）。" : "還沒有人物封面照（可以放好幾張，每次隨機顯示一張）。"}
          </AppText>}
        </View>
      )}
      <input ref={input} type="file" accept={FILE_ACCEPT} onChange={pick} style={{ display: "none" }} />
      {job ? <PersonPhotoCropSheet title={`${name}的人物封面照${job.id ? `（第 ${items.findIndex((x) => x.id === job.id) + 1} 張）` : "（新增）"}`} img={job.img} crop={job.crop} busy={busy} onChange={(crop) => setJob({ ...job, crop })} onCancel={() => setJob(null)} onSave={() => void save()} /> : null}
    </View>
  );
}

/** 只有圖示的方形按鈕（人物照的裁切／移除，杜杜龍 2026-12-10 移除按鈕文字）。 */
function IconBtn({ icon, a11y, onPress, disabled, danger }: { icon: IconName; a11y: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} disabled={disabled} onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }} style={({ pressed }) => [styles.iconBtn, { backgroundColor: danger ? c.dangerSoft : c.surface, borderColor: danger ? c.dangerSoft : c.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <Icon name={icon} size={17} color={danger ? c.danger : c.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  // 小按鈕（杜杜龍 2026-12-10：讓一列放得下三張照片），點擊範圍靠 hitSlop 補大。
  iconBtn: { width: 30, height: 30, borderRadius: radius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: space.md },
  tile: { width: "33.33%", alignItems: "center", gap: 6 },
  tileBtns: { flexDirection: "row", gap: 6 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  preview: { alignItems: "center" },
});

/**
 * 音檔編輯頁的「人物照」區塊（杜杜龍 2026-12-07：音檔編輯頁上傳的人物照＝「分享者與會員綁定」的人物照，是同一個功能）：
 * 直接用同一個 PersonPhotoEditor 管理這位分享者的人物照；前台每次顯示都從這些照片隨機挑一張。
 */
export function SharerPhotoPanel({ name, library = true }: { name: string; /** 分享者本人（「我 › 上台」）傳 false：沒有封面庫權限，也不顯示說明小字（杜杜龍 2026-12-10）。 */ library?: boolean }) {
  const quiet = !library;
  const n = name.trim();
  const [photo, setPhoto] = useState<SharerPhoto | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!n) return setPhoto(null);
    let dead = false;
    api<{ photo: SharerPhoto | null }>("GET", `/admin/sharer-photo?name=${encodeURIComponent(n)}`)
      .then((r) => !dead && setPhoto(r.photo ?? null))
      .catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [n, tick]);
  return (
    <View style={styles.wrap}>
      <AppText variant="callout" style={{ fontWeight: "700" }}>{n ? (quiet ? `「${n}」的人物照` : `「${n}」的人物照（前台每次隨機顯示一張）`) : "人物照"}</AppText>
      {n ? (
        <>
          {quiet ? null : <AppText variant="caption" tone="muted">和「設定 › 分享者與會員綁定」、音檔編輯頁是同一組照片：任何一處新增、裁切、移除，其他地方都會一起變；原始照片同步放進相簿「人物封面照」。</AppText>}
          <PersonPhotoEditor name={n} photo={photo} library={library} quiet={quiet} onChanged={() => setTick((x) => x + 1)} />
        </>
      ) : (
        <AppText variant="caption" tone="muted">先填分享者姓名，就可以上傳他的人物照。</AppText>
      )}
    </View>
  );
}
