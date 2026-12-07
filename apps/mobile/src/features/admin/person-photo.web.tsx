import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, resolveUrl, type SharerPhoto } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useUiConfig } from "@/state/ui-config";
import { space } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { EdmCropper } from "./edm-cropper.web";
import { CoverLibraryPicker, deleteUnusedCover, type PickedCover } from "./cover-library.web";
import { cropCompress, loadImage, loadImageUrl, type Rect } from "@/features/admin/image-tools";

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
      <AppText variant="caption" tone="muted">
        拖曳框內移動位置，拖四個角調整大小。原始照片保留原始尺寸，原圖與裁切後的封面都會依「設定 › 儲存空間管理」的圖片壓縮方式處理。
      </AppText>
      <View style={{ maxHeight: 420, overflow: "scroll" as never }}>
        <EdmCropper src={img.src} imgW={img.naturalWidth} imgH={img.naturalHeight} aspect={1} value={crop} onChange={onChange} />
      </View>
      <View style={styles.preview}>{preview ? <img src={preview} alt="封面預覽" style={{ width: 120, aspectRatio: "1 / 1", borderRadius: "50%" }} /> : null}</View>
      <View style={styles.buttons}>
        <Button variant="cancel" label="取消" disabled={busy} onPress={onCancel} />
        <Button label="儲存" icon="checkmark-outline" loading={busy} disabled={busy} onPress={onSave} />
      </View>
    </BottomSheet>
  );
}

type Job = { img: HTMLImageElement; crop: Rect; /** 這張就是已存的原始照片：儲存時只更新裁切範圍，不重傳。 */ reuse?: boolean; consumeKey?: string };

/**
 * 分享者的人物封面照（杜杜龍 2026-12-07，「分享者與會員綁定」設定頁）：上傳、從「人物封面照」挑一張、重新調整裁切、移除。
 * 存成這位分享者的正式人物照：課程頁「人物」名片、「認識他」頁、沒有自己封面的音檔教材都會用它。
 */
export function PersonPhotoEditor({ name, photo, onChanged }: { name: string; photo: SharerPhoto | null; onChanged: () => void }) {
  const { config } = useUiConfig();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const q = `name=${encodeURIComponent(name)}`;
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
      await api("PUT", `/admin/sharers/photo?${q}&part=original&crop=${r.x},${r.y},${r.w},${r.h}`, job.reuse ? new Blob([]) : await (await fetch(job.img.src)).blob());
      await api("PUT", `/admin/sharers/photo?${q}&part=cover`, await cropCompress(job.img, r, config.app.imageMaxSide, config.app.imageQuality / 100));
      await deleteUnusedCover(job.consumeKey);
      setJob(null);
      flashText("已更新人物封面照");
      onChanged();
    } catch (err) {
      flashText((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirmSheet({ title: "移除人物封面照？", message: `「${name}」的人物封面照會刪除；之後改用他最近一堂音檔的封面（沒有就用會員頭像）。`, confirmLabel: "移除", cancelLabel: "先不要", danger: true }))) return;
    setBusy(true);
    try {
      await api("DELETE", `/admin/sharers/photo?${q}`);
      onChanged();
    } catch (err) {
      flashText((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const recrop = () =>
    void loadImageUrl(resolveUrl((photo?.photoUrl ?? photo?.url)!))
      .then((img) => (photo?.official && photo.photoUrl ? start(img, { crop: photo.photoCrop ?? squareRect(img), reuse: true }) : start(img, photo?.photoCrop ? { crop: photo.photoCrop } : undefined)))
      .catch((e: Error) => flashText(e.message));
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <PersonAvatar url={photo?.url ?? null} size={72} name={name} />
        <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
          {photo ? (photo.official ? "人物封面照（在這裡設定的）" : "目前用他最近一堂音檔的封面；在這裡上傳就會改用新的。") : "還沒有人物封面照。"}
        </AppText>
      </View>
      <View style={styles.buttons}>
        <Button variant="secondary" label="上傳照片" icon="image-outline" disabled={busy} onPress={() => input.current?.click()} />
        <CoverLibraryPicker only="person" label="從人物封面照選" disabled={busy} onPick={({ img, consumeKey }: PickedCover) => start(img, { consumeKey })} />
        {photo ? <Button variant="secondary" label="重新調整裁切" icon="crop-outline" disabled={busy} onPress={recrop} /> : null}
        {photo?.official ? <Button variant="ghost" label="移除" icon="trash-outline" disabled={busy} onPress={remove} /> : null}
      </View>
      <input ref={input} type="file" accept={FILE_ACCEPT} onChange={pick} style={{ display: "none" }} />
      {job ? <PersonPhotoCropSheet title={`${name}的人物封面照`} img={job.img} crop={job.crop} busy={busy} onChange={(crop) => setJob({ ...job, crop })} onCancel={() => setJob(null)} onSave={() => void save()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  preview: { alignItems: "center" },
});
